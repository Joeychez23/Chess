/*
 *  reviewQueue.js  --  chess server
 *	Game Review Queue (#149)
 *  In-memory review jobs with one worker, so reviews use at most one engine call at a time. The worker starts on ask
 *  and stops when nothing is waiting; finished & failed games are remembered for a while, pruned on ask. A job nobody has
 *  asked about for IDLE_MS (the page left), whose player deleted their account or left it for another game (LEFT_MS) is dropped, so it holds no one up
 *
 */

const { buildReview } = require("./review.js");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const MAX_WAITING = 20; // JOBS WAITING BEHIND THE RUNNING ONE
const FAIL_WAIT_MS = 10000; // ms A FAILED GAME ANSWERS failed BEFORE IT CAN QUEUE AGAIN
const DONE_KEEP_MS = 60000; // ms A SAVED REVIEW IS KEPT HERE
const IDLE_MS = 150000; // ms WITHOUT AN ASK BEFORE A JOB IS DROPPED: THE PAGE ASKS EVERY 2 s, BUT A HIDDEN TAB'S TIMERS CAN WAIT A MINUTE (CHROME)
const LEFT_MS = 10000; // ms WITHOUT AN ASK BEFORE A PLAYER'S JOB GIVES WAY TO ANOTHER GAME OF THEIRS
const RETRY_WAITS_MS = [1000, 4000, 10000]; // ms BETWEEN THE TRIES OF A FAILED POSITION OR SAVE: THE ENGINE IS BACK ABOUT 5 s AFTER A CRASH (systemd RestartSec)
// THE ENGINE API'S GATEWAY ANSWERS 429 PAST ITS RATE LIMIT (ABOUT 38 CALLS BACK TO BACK, #721): THE QUEUE SPACES ITS CALLS & WAITS A 429 OUT
const PACE_MS = 150; // ms BETWEEN TWO POSITIONS THE ENGINE ANSWERED (A CACHED ONE ISN'T SPACED), SO A REVIEW LEAVES ROOM FOR AI MOVES
const THROTTLE_TRIES = 5; // 429s WAITED OUT IN ONE TRY AT A POSITION BEFORE IT COUNTS AS A FAILURE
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
 * @param  {[function]} onFail [err -> called once when a position's last try fails, so the job fails. Not on a failure a later try recovers]
 * @param  {[function]} onSaveFail [(gameId, err) -> the same for the save]
 * @param  {[function]} sleep [ms -> Promise, the waits between positions, between tries & after a 429, a fake in tests]
 * @return {[object]} [{ ask, forget, size }]
 */
function createReviewQueue({ analyze, cached = () => false, save, now = Date.now, onFail = () => { }, onSaveFail = () => { }, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) {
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

	// UP TO FOUR TRIES, RETRY_WAITS_MS APART, SO AN ENGINE OR DATA SERVICE RESTART IS OUTLASTED. THE LAST ONE'S FAILURE CALLS onOut & THROWS.
	// null: THE JOB WAS DROPPED (unwanted) DURING A WAIT
	async function withRetries(job, run, onOut) {
		for (let failures = 0; ; failures++) {
			try {
				return await run();
			} catch (err) {
				if (failures === RETRY_WAITS_MS.length) {
					onOut(err);
					throw err;
				}
				await sleep(RETRY_WAITS_MS[failures]);
				if (unwanted(job)) { return null; }
			}
		}
	}

	// ONE TRY AT A POSITION: A 429 (err.engineStatus, ai.js engineError) IS WAITED OUT (Retry-After, OR THROTTLE_WAIT_MS TIMES THE WAIT) UP TO THROTTLE_TRIES,
	// PAST THEM IT THROWS LIKE ANY OTHER FAILURE. null: DROPPED DURING A WAIT
	async function analyzeThrottled(job, fen) {
		for (let waits = 1; ; waits++) {
			try {
				return await analyze(fen);
			} catch (err) {
				if (err?.engineStatus !== 429 || waits > THROTTLE_TRIES) { throw err; }
				await sleep(err.retryAfterMs ?? THROTTLE_WAIT_MS * waits);
				if (unwanted(job)) { return null; }
			}
		}
	}

	async function saveOnce(gameId, review) {
		const answer = await save(gameId, review);
		if (answer && answer.status !== 200) { throw new Error(`review not saved: ${answer.status}`); }
		return true;
	}

	// A POSITION OR A SAVE THAT FAILS EVERY TRY THROWS. null: DROPPED (unwanted) BEFORE ITS NEXT POSITION OR DURING A WAIT
	async function runJob(job) {
		for (let i = job.analyses.length; i < job.fens.length; i++) {
			if (unwanted(job)) { return null; }
			const fromEngine = !cached(job.fens[i]);
			const analysis = await withRetries(job, () => analyzeThrottled(job, job.fens[i]), onFail);
			if (!analysis) { return null; }
			job.analyses.push(analysis);
			if (fromEngine && i < job.fens.length - 1) { await sleep(PACE_MS); }
		}
		const review = buildReview(job.analyses, job.played);
		const saved = await withRetries(job, () => saveOnce(job.gameId, review), (err) => onSaveFail(job.gameId, err)); // SAVING AGAIN IS SAFE: THE DATA SERVICE KEEPS ONE REVIEW PER GAME
		return saved && review;
	}

	async function work() {
		while (waiting.length) {
			running = waiting.shift();
			try {
				const review = await runJob(running);
				if (review) { done.set(running.gameId, { review, until: now() + DONE_KEEP_MS }); } // A DROPPED ONE IS NEITHER DONE NOR FAILED: ASKED AGAIN, IT QUEUES AGAIN
			} catch {
				if (!running.dropped) { failed.set(running.gameId, now() + FAIL_WAIT_MS); }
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
	 * @description A game's review state, queueing the game when it is new. busy: the player's other game is still being followed,
	 * this one isn't queued until that ends or is left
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
		const other = findJob("playerId", playerId);
		if (other && now() - other.askedAt < LEFT_MS) { return { state: "busy" }; }
		const freed = other && other !== running ? 1 : 0; // THE PLACE THEIR LEFT JOB GIVES BACK
		if (waiting.length - freed >= MAX_WAITING) { return { state: "full" }; } // BEFORE forget: REFUSED, THEY KEEP THE JOB THEY HAD
		forget(playerId); // THEIR OTHER JOB, IF ANY, WAS LEFT
		const job = { gameId, playerId, fens, played, analyses: [], askedAt: now(), dropped: false };
		waiting.push(job);
		if (!running) { work(); } // NEVER REJECTS: runJob'S ERRORS ARE CAUGHT IN work
		return progress(job);
	}

	/**
	 * @description Drops a player's job (their account was deleted, or they left it for another game): a waiting one leaves the queue, a running one stops before
	 * its next position or at the end of its wait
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

module.exports = { MAX_WAITING, FAIL_WAIT_MS, DONE_KEEP_MS, IDLE_MS, LEFT_MS, PACE_MS, RETRY_WAITS_MS, THROTTLE_TRIES, THROTTLE_WAIT_MS, createReviewQueue };
