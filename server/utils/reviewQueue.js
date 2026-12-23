/*
 *  reviewQueue.js  --  chess server
 *	Game Review Queue (#149)
 *  In-memory review jobs with one worker, so reviews use at most one engine call at a time. The worker starts on ask
 *  and stops when nothing is waiting; finished & failed games are remembered for a while, pruned on ask. A job nobody has
 *  asked about for IDLE_MS (the page left) or whose player deleted their account is dropped, so it holds no one up
 *
 */

const { buildReview } = require("./review.js");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const MAX_WAITING = 20; // JOBS WAITING BEHIND THE RUNNING ONE
const FAIL_WAIT_MS = 60000; // ms A FAILED GAME ANSWERS failed BEFORE IT CAN QUEUE AGAIN
const DONE_KEEP_MS = 60000; // ms A SAVED REVIEW IS KEPT HERE
const IDLE_MS = 150000; // ms WITHOUT AN ASK BEFORE A JOB IS DROPPED: THE PAGE ASKS EVERY 2 s, BUT A HIDDEN TAB'S TIMERS CAN WAIT A MINUTE (CHROME)
// THE ENGINE API'S GATEWAY ANSWERS 429 PAST ITS RATE LIMIT (ABOUT 38 CALLS BACK TO BACK, #721): THE QUEUE SPACES ITS CALLS & WAITS A 429 OUT
const PACE_MS = 150; // ms BETWEEN TWO POSITIONS THE ENGINE ANSWERED (A CACHED ONE ISN'T SPACED), SO A REVIEW LEAVES ROOM FOR AI MOVES
const THROTTLE_TRIES = 5; // 429s WAITED OUT FOR ONE POSITION BEFORE IT COUNTS AS A FAILURE
const THROTTLE_WAIT_MS = 2000; // ms A 429 WITHOUT A Retry-After IS WAITED OUT, TIMES THE TRY

/* ---------------------------------------------------------------- */
// Queue
/* ---------------------------------------------------------------- */

/**
 * @description A new empty review queue
 * @param  {[function]} analyze [fen -> Promise<analysis>]
 * @param  {[function]} cached [fen -> whether its analysis is cached (ai.js hasAnalysis), so it is not paced]
 * @param  {[function]} save [(gameId, review) -> Promise, rejects or answers a non-200 { status } when not saved]
 * @param  {[function]} now [ms clock, a fake in tests]
 * @param  {[function]} onFail [err -> called when a position's retry fails too, so the job fails. Not on a first failure the retry recovers]
 * @param  {[function]} sleep [ms -> Promise, the waits between positions & after a 429, a fake in tests]
 * @return {[object]} [{ ask, forget, size }]
 */
function createReviewQueue({ analyze, cached = () => false, save, now = Date.now, onFail = () => { }, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
	const waiting = []; // { gameId, playerId, fens, played, analyses, askedAt, dropped }
	let running = null;
	const failed = new Map(); // gameId -> until
	const done = new Map(); // gameId -> { review, until }. A POLL WHOSE GAME READ CAME BEFORE THE SAVE BUT ASKS AFTER THE JOB ENDED GETS THE REVIEW, NOT A SECOND QUEUEING

	const findJob = (key, value) => [running, ...waiting].find((job) => job && !job.dropped && job[key] === value);
	const unwanted = (job) => job.dropped || now() - job.askedAt >= IDLE_MS;

	function progress(job) {
		const ahead = job === running ? 0 : waiting.indexOf(job) + (running ? 1 : 0);
		return { state: "queued", done: job.analyses.length, total: job.fens.length, waiting: ahead };
	}

	// ONE POSITION: A 429 (err.engineStatus, ai.js engineError) IS WAITED OUT (Retry-After, OR THROTTLE_WAIT_MS TIMES THE WAIT) UP TO THROTTLE_TRIES.
	// ANY OTHER FAILURE, OR A 429 PAST THOSE WAITS, GETS ONE MORE ROUND WITH WAITS OF ITS OWN; THE SECOND ROUND'S FAILURE CALLS onFail & THROWS
	async function analyzeWithRetry(fen) {
		for (let round = 1, waits = 0; ;) {
			try {
				return await analyze(fen);
			} catch (err) {
				if (err?.engineStatus === 429 && waits < THROTTLE_TRIES) {
					waits++;
					await sleep(err.retryAfterMs ?? THROTTLE_WAIT_MS * waits);
					continue;
				}
				if (round === 2) {
					onFail(err);
					throw err;
				}
				round = 2;
				waits = 0;
			}
		}
	}

	// A POSITION'S RETRIES ARE analyzeWithRetry'S; ITS FAILURE OR A FAILED SAVE THROWS. null: DROPPED (unwanted) BEFORE ITS NEXT POSITION
	async function runJob(job) {
		for (let i = job.analyses.length; i < job.fens.length; i++) {
			if (unwanted(job)) { return null; }
			const fromEngine = !cached(job.fens[i]);
			job.analyses.push(await analyzeWithRetry(job.fens[i]));
			if (fromEngine && i < job.fens.length - 1) { await sleep(PACE_MS); }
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
				if (review) { done.set(running.gameId, { review, until: now() + DONE_KEEP_MS }); } // A DROPPED ONE IS NEITHER DONE NOR FAILED: ASKED AGAIN, IT QUEUES AGAIN
			} catch {
				failed.set(running.gameId, now() + FAIL_WAIT_MS);
			}
		}
		running = null;
	}

	function prune() {
		const t = now();
		for (let i = waiting.length - 1; i >= 0; i--) { if (unwanted(waiting[i])) { waiting.splice(i, 1); } } // THE RUNNING ONE STOPS ITSELF (runJob)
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
		if (existing) {
			existing.askedAt = now(); // EITHER PLAYER'S PAGE KEEPS IT
			return progress(existing);
		}
		if (findJob("playerId", playerId)) { return { state: "busy" }; }
		if (waiting.length >= MAX_WAITING) { return { state: "full" }; }
		const job = { gameId, playerId, fens, played, analyses: [], askedAt: now(), dropped: false };
		waiting.push(job);
		if (!running) { work(); } // NEVER REJECTS: runJob'S ERRORS ARE CAUGHT IN work
		return progress(job);
	}

	/**
	 * @description Drops a player's job (their account was deleted): a waiting one leaves the queue, a running one stops before its next position
	 * @param  {[string]} playerId [the player who asked]
	 */
	function forget(playerId) {
		const job = findJob("playerId", playerId);
		if (!job) { return; }
		job.dropped = true;
		if (job !== running) { waiting.splice(waiting.indexOf(job), 1); }
	}

	return { ask, forget, size: () => waiting.length + (running ? 1 : 0) };
}

module.exports = { MAX_WAITING, FAIL_WAIT_MS, DONE_KEEP_MS, IDLE_MS, PACE_MS, THROTTLE_TRIES, THROTTLE_WAIT_MS, createReviewQueue };
