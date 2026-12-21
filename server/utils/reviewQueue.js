/*
 *  reviewQueue.js  --  chess server
 *	Game Review Queue (#149)
 *  In-memory review jobs with one worker, so reviews use at most one engine call at a time. The worker starts on ask
 *  and stops when nothing is waiting; finished & failed games are remembered for a while, pruned on ask
 *
 */

const { buildReview } = require("./review.js");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const MAX_WAITING = 20; // JOBS WAITING BEHIND THE RUNNING ONE
const FAIL_WAIT_MS = 60000; // ms A FAILED GAME ANSWERS failed BEFORE IT CAN QUEUE AGAIN
const DONE_KEEP_MS = 60000; // ms A SAVED REVIEW IS KEPT HERE

/* ---------------------------------------------------------------- */
// Queue
/* ---------------------------------------------------------------- */

/**
 * @description A new empty review queue
 * @param  {[function]} analyze [fen -> Promise<analysis>]
 * @param  {[function]} save [(gameId, review) -> Promise, rejects or answers a non-200 { status } when not saved]
 * @param  {[function]} now [ms clock, a fake in tests]
 * @param  {[function]} onFail [err -> called when a position's retry fails too, so the job fails. Not on a first failure the retry recovers]
 * @return {[object]} [{ ask, size }]
 */
function createReviewQueue({ analyze, save, now = Date.now, onFail = () => { } }) {
	const waiting = []; // { gameId, playerId, fens, played, analyses }
	let running = null;
	const failed = new Map(); // gameId -> until
	const done = new Map(); // gameId -> { review, until }

	const findJob = (key, value) => [running, ...waiting].find((job) => job && job[key] === value);

	function progress(job) {
		const ahead = job === running ? 0 : waiting.indexOf(job) + (running ? 1 : 0);
		return { state: "queued", done: job.analyses.length, total: job.fens.length, waiting: ahead };
	}

	// AN ENGINE THROW IS RETRIED ONCE; A SECOND THROW OR A FAILED SAVE THROWS
	async function runJob(job) {
		for (let i = job.analyses.length; i < job.fens.length; i++) {
			let analysis;
			try {
				analysis = await analyze(job.fens[i]);
			} catch {
				try {
					analysis = await analyze(job.fens[i]);
				} catch (err) {
					onFail(err);
					throw err;
				}
			}
			job.analyses.push(analysis);
		}
		const review = buildReview(job.analyses, job.played);
		const answer = await save(job.gameId, review);
		if (answer && answer.status !== 200) { throw new Error(`review not saved: ${answer.status}`); }
		return review;
	}

	async function work() {
		while (waiting.length) {
			running = waiting.shift();
			try {
				const review = await runJob(running);
				done.set(running.gameId, { review, until: now() + DONE_KEEP_MS });
			} catch {
				failed.set(running.gameId, now() + FAIL_WAIT_MS);
			}
		}
		running = null;
	}

	function prune() {
		const t = now();
		failed.forEach((until, gameId) => { if (until <= t) { failed.delete(gameId); } });
		done.forEach(({ until }, gameId) => { if (until <= t) { done.delete(gameId); } });
	}

	/**
	 * @description A game's review state, queueing the game when it is new
	 * @param  {[object]} request [{ gameId, playerId, fens, played }]
	 * @return {[object]} [{ state: "done", review } | { state: "queued", done, total, waiting } | { state: "failed" | "full" | "busy" }]
	 */
	function ask({ gameId, playerId, fens, played }) {
		prune();
		if (done.has(gameId)) { return { state: "done", review: done.get(gameId).review }; }
		if (failed.has(gameId)) { return { state: "failed" }; }
		const existing = findJob("gameId", gameId);
		if (existing) { return progress(existing); }
		if (findJob("playerId", playerId)) { return { state: "busy" }; }
		if (waiting.length >= MAX_WAITING) { return { state: "full" }; }
		const job = { gameId, playerId, fens, played, analyses: [] };
		waiting.push(job);
		if (!running) { work(); } // NEVER REJECTS: runJob'S ERRORS ARE CAUGHT IN work
		return progress(job);
	}

	return { ask, size: () => waiting.length + (running ? 1 : 0) };
}

module.exports = { MAX_WAITING, FAIL_WAIT_MS, DONE_KEEP_MS, createReviewQueue };
