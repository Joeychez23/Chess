/*
 *  reviewQueue.test.js  --  chess server tests
 *	Game Review Queue (#149)
 *  ask & the one worker over a fake analyze (a gate the test releases, counting calls in flight), a fake save and a fake clock
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { MAX_WAITING, FAIL_WAIT_MS, DONE_KEEP_MS, IDLE_MS, PACE_MS, THROTTLE_TRIES, THROTTLE_WAIT_MS, createReviewQueue } = require("../../utils/reviewQueue.js");

const FENS = ["fen0", "fen1", "fen2"];
const PLAYED = [{ color: "w", from: "e2", to: "e4" }, { color: "b", from: "e7", to: "e5" }];
const ANALYSIS = { from: "e2", to: "e4", eval: 20, mate: null, winChance: 52 };

/**
 * @description A queue over fakes
 * @param  {[object]} options [hold: analyze waits for release(); fails: fen -> throws left; throttles: fen -> 429s left (retryAfterMs: theirs);
 * fromEngine: a position counts as the engine's until it is answered, as ai.js's cache has it, so it is paced; saveAnswer: fn returning save's promise]
 * @return {[object]} the queue & what the fakes saw
 */
function setup({ hold = false, fails = {}, throttles = {}, retryAfterMs, fromEngine = false, saveAnswer } = {}) {
	const sleeps = []; // EVERY WAIT THE QUEUE ASKED FOR, IN ms
	const throttlesLeft = { ...throttles };
	const failures = []; // WHAT onFail WAS CALLED WITH
	const clock = { t: 0 };
	const gates = [];
	const counts = { inFlight: 0, maxInFlight: 0, calls: 0 };
	const throwsLeft = { ...fails };
	const saved = [];
	const answered = new Set(); // THE FENS analyze ANSWERED: THE CACHE HAS THEM FROM THEN ON, SO cached MUST BE READ BEFORE THE ANALYSIS
	const queue = createReviewQueue({
		cached: (fen) => !fromEngine || answered.has(fen),
		analyze: async (fen) => {
			counts.calls++;
			counts.inFlight++;
			counts.maxInFlight = Math.max(counts.maxInFlight, counts.inFlight);
			if (hold) { await new Promise((resolve) => gates.push(resolve)); }
			counts.inFlight--;
			if (throttlesLeft[fen] > 0) {
				throttlesLeft[fen]--;
				throw Object.assign(new Error("Engine answered 429"), { engineStatus: 429 }, retryAfterMs === undefined ? {} : { retryAfterMs });
			}
			if (throwsLeft[fen] > 0) {
				throwsLeft[fen]--;
				throw new Error("engine down");
			}
			answered.add(fen);
			return ANALYSIS;
		},
		save: (gameId, review) => {
			saved.push({ gameId, review });
			return saveAnswer ? saveAnswer(gameId) : Promise.resolve({ status: 200 });
		},
		now: () => clock.t,
		sleep: async (ms) => { sleeps.push(ms); },
		onFail: (err) => failures.push(err.message),
	});
	const release = () => gates.splice(0).forEach((resolve) => resolve());
	// RELEASES EVERY GATE UNTIL THE WORKER STOPS, SO NO TEST LEAVES A PENDING CALL
	const finish = async () => {
		await flush();
		while (gates.length) { release(); await flush(); }
	};
	const job = (gameId, playerId) => ({ gameId, playerId, fens: FENS, played: PLAYED });
	return { clock, queue, counts, saved, failures, sleeps, release, finish, job };
}

// LETS THE WORKER RUN EVERY STEP IT CAN WITHOUT A GATE
async function flush() {
	for (let i = 0; i < 20; i++) { await new Promise(setImmediate); }
}

test("a job runs position by position and ends done with the review saved once", async () => {
	const { queue, saved, counts, job } = setup();
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "queued", done: 0, total: 3, waiting: 0 });
	await flush();
	assert.equal(counts.calls, 3);
	assert.equal(saved.length, 1);
	assert.equal(saved[0].gameId, "g1");
	assert.equal(saved[0].review.labels.length, 2);
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "done", review: saved[0].review });
	assert.equal(queue.size(), 0);
});

test("only one analyze call is in flight across two jobs", async () => {
	const { queue, counts, saved, release, job } = setup({ hold: true });
	queue.ask(job("g1", "p1"));
	assert.deepEqual(queue.ask(job("g2", "p2")), { state: "queued", done: 0, total: 3, waiting: 1 });
	assert.equal(queue.size(), 2);
	for (let i = 0; i < 6; i++) {
		await flush();
		assert.equal(counts.inFlight, 1);
		if (i == 1) { assert.deepEqual(queue.ask(job("g1", "p1")), { state: "queued", done: 1, total: 3, waiting: 0 }); }
		release();
	}
	await flush();
	assert.equal(counts.maxInFlight, 1);
	assert.equal(counts.calls, 6);
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g1", "g2"]);
});

test("the same game asked by the other player gets the same job's progress", async () => {
	const { queue, finish, job } = setup({ hold: true });
	const first = queue.ask(job("g1", "p1"));
	assert.deepEqual(queue.ask(job("g1", "p2")), first);
	assert.equal(queue.size(), 1);
	await finish();
	assert.equal(queue.ask(job("g1", "p2")).state, "done");
});

test("a second game from the same player is busy; the 21st waiting job is full", async () => {
	const { queue, release, finish, job } = setup({ hold: true });
	queue.ask(job("g0", "p0")); // RUNNING
	assert.deepEqual(queue.ask(job("other", "p0")), { state: "busy" });
	for (let i = 1; i <= MAX_WAITING; i++) {
		assert.equal(queue.ask(job(`g${i}`, `p${i}`)).waiting, i);
	}
	assert.deepEqual(queue.ask(job("late", "late")), { state: "full" });
	assert.equal(queue.size(), MAX_WAITING + 1);
	// A PLAYER IS FREE AGAIN ONCE THEIR JOB ENDS
	for (let i = 0; i < 3; i++) { await flush(); release(); }
	await flush();
	assert.equal(queue.ask(job("other", "p0")).state, "queued");
	await finish();
	assert.equal(queue.size(), 0);
});

test("a position that fails twice fails the job: nothing saved, failed for 60 s, then queued again", async () => {
	const { queue, clock, saved, counts, failures, job } = setup({ fails: { fen1: 2 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(counts.calls, 3); // fen0, fen1, fen1 AGAIN; fen2 NEVER
	assert.equal(saved.length, 0);
	assert.deepEqual(failures, ["engine down"]); // ONCE, FOR THE RETRY
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
	assert.equal(queue.size(), 0);
	clock.t += FAIL_WAIT_MS - 1;
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
	clock.t += 1;
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "queued", done: 0, total: 3, waiting: 0 });
	await flush();
	assert.equal(saved.length, 1);
});

test("a position that fails once is retried and the job still finishes", async () => {
	const { queue, saved, counts, failures, job } = setup({ fails: { fen1: 1 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(counts.calls, 4);
	assert.deepEqual(failures, []); // A BLIP THE RETRY RECOVERED RAISES NO ALARM
	assert.equal(saved.length, 1);
	assert.equal(queue.ask(job("g1", "p1")).state, "done");
});

test("a failed save fails the job and the next job still runs", async () => {
	const answers = { g1: () => Promise.reject(new Error("table down")), g2: () => Promise.resolve({ status: 500 }) };
	const { queue, saved, failures, job } = setup({ saveAnswer: (gameId) => (answers[gameId] ? answers[gameId]() : Promise.resolve()) });
	queue.ask(job("g1", "p1"));
	queue.ask(job("g2", "p2"));
	queue.ask(job("g3", "p3"));
	await flush();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g1", "g2", "g3"]);
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
	assert.deepEqual(queue.ask(job("g2", "p2")), { state: "failed" });
	assert.equal(queue.ask(job("g3", "p3")).state, "done"); // AN undefined ANSWER IS SAVED
	assert.deepEqual(failures, []); // NOT THE ENGINE'S FAULT
});

test("done is forgotten after 60 s", async () => {
	const { queue, clock, job } = setup();
	queue.ask(job("g1", "p1"));
	await flush();
	clock.t += DONE_KEEP_MS - 1;
	assert.equal(queue.ask(job("g1", "p1")).state, "done");
	clock.t += 1;
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "queued", done: 0, total: 3, waiting: 0 });
	await flush();
});

test("a waiting job nobody asks about for IDLE_MS leaves the queue; asked again it queues at the back", async () => {
	const { queue, clock, counts, saved, release, finish, job } = setup({ hold: true });
	queue.ask(job("g1", "p1")); // RUNNING, ITS PAGE KEEPS ASKING
	queue.ask(job("g2", "p2")); // WAITING, ITS PAGE LEFT
	queue.ask(job("g3", "p3"));
	clock.t += IDLE_MS - 1;
	queue.ask(job("g1", "p1"));
	queue.ask(job("g3", "p3"));
	assert.equal(queue.size(), 3);
	clock.t += 1;
	assert.equal(queue.ask(job("g3", "p3")).waiting, 1); // g2 IS GONE
	assert.equal(queue.size(), 2);
	assert.deepEqual(queue.ask(job("g2", "p2")), { state: "queued", done: 0, total: 3, waiting: 2 });
	for (let i = 0; i < 9; i++) { await flush(); release(); queue.ask(job("g1", "p1")); queue.ask(job("g2", "p2")); queue.ask(job("g3", "p3")); }
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g1", "g3", "g2"]);
	assert.equal(counts.calls, 9);
});

test("a running job nobody asks about stops before its next position: not saved, not failed, and the next job runs", async () => {
	const { queue, clock, counts, saved, release, finish, job } = setup({ hold: true });
	queue.ask(job("g1", "p1"));
	queue.ask(job("g2", "p2"));
	await flush();
	clock.t += IDLE_MS;
	queue.ask(job("g2", "p2")); // ONLY g2'S PAGE IS STILL OPEN
	release(); // g1'S FIRST POSITION LANDS, THEN IT STOPS
	await flush();
	assert.equal(counts.calls, 2); // g1'S fen0, THEN g2'S fen0
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g2"]);
	assert.equal(queue.ask(job("g1", "p1")).state, "queued"); // NOT failed: ASKED AGAIN, IT STARTS OVER
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g2", "g1"]);
});

test("forget drops a deleted player's waiting job and stops their running one; others are untouched", async () => {
	const { queue, counts, saved, release, finish, job } = setup({ hold: true });
	queue.ask(job("g1", "p1"));
	queue.ask(job("g2", "p2"));
	queue.ask(job("g3", "p3"));
	await flush();
	queue.forget("p2");
	assert.equal(queue.size(), 2);
	assert.equal(queue.ask(job("g3", "p3")).waiting, 1);
	queue.forget("p1");
	assert.equal(queue.ask(job("other", "p1")).state, "queued"); // THE FORGOTTEN JOB HOLDS NOTHING
	release();
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g3", "other"]);
	assert.equal(counts.calls, 1 + 3 + 3);
	queue.forget("nobody"); // NO JOB: NOTHING HAPPENS
});

test("an engine 429 is waited out, longer each time, & the review finishes with no alarm", async () => {
	const { queue, saved, failures, sleeps, counts, job } = setup({ throttles: { fen1: 3 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.deepEqual(sleeps, [THROTTLE_WAIT_MS, 2 * THROTTLE_WAIT_MS, 3 * THROTTLE_WAIT_MS]);
	assert.equal(counts.calls, 6); // fen0, fen1 FOUR TIMES, fen2
	assert.equal(saved.length, 1);
	assert.deepEqual(failures, []);
});

test("a 429's Retry-After is the wait", async () => {
	const { queue, saved, sleeps, job } = setup({ throttles: { fen0: 2 }, retryAfterMs: 7000 });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.deepEqual(sleeps, [7000, 7000]);
	assert.equal(saved.length, 1);
});

test("an engine that keeps answering 429 fails the review after the retry's waits too, with one alarm", async () => {
	const { queue, saved, failures, sleeps, job } = setup({ throttles: { fen1: 100 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(sleeps.length, 2 * THROTTLE_TRIES); // THE FIRST TRY'S WAITS, THEN THE RETRY'S
	assert.deepEqual(failures, ["Engine answered 429"]);
	assert.equal(saved.length, 0);
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
});

test("any other engine failure is retried at once, with no wait", async () => {
	const { queue, saved, sleeps, job } = setup({ fails: { fen1: 1 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.deepEqual(sleeps, []);
	assert.equal(saved.length, 1);
});

test("positions the engine answered are spaced PACE_MS apart, cached ones & the last aren't", async () => {
	const slow = setup({ fromEngine: true });
	slow.queue.ask(slow.job("g1", "p1"));
	await flush();
	assert.deepEqual(slow.sleeps, [PACE_MS, PACE_MS]); // AFTER fen0 & fen1, NOT AFTER THE LAST
	const cached = setup();
	cached.queue.ask(cached.job("g1", "p1"));
	await flush();
	assert.deepEqual(cached.sleeps, []);
});

