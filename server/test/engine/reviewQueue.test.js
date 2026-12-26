/*
 *  reviewQueue.test.js  --  chess server tests
 *	Game Review Queue (#149)
 *  ask & the one worker over a fake analyze (a gate the test releases, counting calls in flight), a fake save and a fake clock
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { MAX_WAITING, FAIL_WAIT_MS, DONE_KEEP_MS, IDLE_MS, LEFT_MS, PACE_MS, RETRY_WAITS_MS, THROTTLE_TRIES, THROTTLE_WAIT_MS, createReviewQueue } = require("../../utils/reviewQueue.js");

const FENS = ["fen0", "fen1", "fen2"];
const PLAYED = [{ color: "w", from: "e2", to: "e4" }, { color: "b", from: "e7", to: "e5" }];
const ANALYSIS = { from: "e2", to: "e4", eval: 20, mate: null, winChance: 52 };

/**
 * @description A queue over fakes
 * @param  {[object]} options [hold: analyze waits for release(); fails: fen -> throws left; throttles: fen -> 429s left (retryAfterMs: theirs);
 * fromEngine: a position counts as the engine's until it is answered, as ai.js's cache has it, so it is paced; saveAnswer: fn returning save's promise;
 * onSleep: called with each wait's ms while the queue waits]
 * @return {[object]} the queue & what the fakes saw
 */
function setup({ hold = false, fails = {}, throttles = {}, retryAfterMs, fromEngine = false, saveAnswer, onSleep = () => { } } = {}) {
	const sleeps = []; // EVERY WAIT THE QUEUE ASKED FOR, IN ms
	const throttlesLeft = { ...throttles };
	const failures = []; // WHAT onFail WAS CALLED WITH
	const saveFailures = []; // WHAT onSaveFail WAS CALLED WITH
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
		sleep: async (ms) => { sleeps.push(ms); onSleep(ms); },
		onFail: (err) => failures.push(err.message),
		onSaveFail: (gameId, err) => saveFailures.push(`${gameId}: ${err.message}`),
	});
	const release = () => gates.splice(0).forEach((resolve) => resolve());
	// RELEASES EVERY GATE UNTIL THE WORKER STOPS, SO NO TEST LEAVES A PENDING CALL
	const finish = async () => {
		await flush();
		while (gates.length) { release(); await flush(); }
	};
	const job = (gameId, playerId) => ({ gameId, playerId, fens: FENS, played: PLAYED });
	return { clock, queue, counts, saved, failures, saveFailures, sleeps, release, finish, job };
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

test("a player's other job nobody asked about for LEFT_MS is dropped for the new game", async () => {
	const { queue, clock, saved, finish, job } = setup({ hold: true });
	queue.ask(job("g1", "p1")); // RUNNING
	queue.ask(job("g2", "p2")); // WAITING
	clock.t += LEFT_MS - 1;
	assert.deepEqual(queue.ask(job("new1", "p1")), { state: "busy" });
	assert.deepEqual(queue.ask(job("new2", "p2")), { state: "busy" });
	clock.t += 1;
	assert.deepEqual(queue.ask(job("new2", "p2")), { state: "queued", done: 0, total: 3, waiting: 1 }); // g2 LEFT THE QUEUE
	assert.deepEqual(queue.ask(job("new1", "p1")), { state: "queued", done: 0, total: 3, waiting: 2 });
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["new2", "new1"]); // g1 STOPPED BEFORE ITS NEXT POSITION
});

test("a new game the full queue refuses leaves the player's other job in place", async () => {
	const { queue, clock, saved, finish, job } = setup({ hold: true });
	queue.ask(job("g0", "p0")); // RUNNING
	for (let i = 1; i <= MAX_WAITING; i++) { queue.ask(job(`g${i}`, `p${i}`)); }
	clock.t += LEFT_MS;
	assert.deepEqual(queue.ask(job("new0", "p0")), { state: "full" }); // THE RUNNING JOB GIVES NO PLACE BACK
	assert.equal(queue.ask(job("new1", "p1")).state, "queued"); // g1'S PLACE
	await finish();
	assert.equal(saved[0].gameId, "g0");
});

test("a job left during its last try doesn't mark its game failed", async () => {
	const { queue, release, finish, job } = setup({ hold: true, fails: { fen0: 4 } });
	queue.ask(job("g1", "p1"));
	for (let i = 0; i < 3; i++) { await flush(); release(); }
	await flush(); // THE FOURTH TRY IS ASKED
	queue.forget("p1");
	await finish();
	assert.equal(queue.ask(job("g1", "p1")).state, "queued");
	await finish();
});

test("a job the opponent still follows is not dropped for the first player's new game", async () => {
	const { queue, clock, saved, finish, job } = setup({ hold: true });
	queue.ask(job("g1", "p1"));
	clock.t += LEFT_MS;
	queue.ask(job("g1", "p2")); // THE OPPONENT'S PAGE
	assert.deepEqual(queue.ask(job("new", "p1")), { state: "busy" });
	await finish();
	assert.deepEqual(saved.map(({ gameId }) => gameId), ["g1"]);
});

test("a position that fails every try fails the job: nothing saved, failed for 10 s, then queued again", async () => {
	const { queue, clock, saved, counts, failures, sleeps, job } = setup({ fails: { fen1: 4 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(counts.calls, 5); // fen0, fen1 FOUR TIMES; fen2 NEVER
	assert.deepEqual(sleeps, [1000, 4000, 10000]);
	assert.equal(FAIL_WAIT_MS, 10000);
	assert.equal(saved.length, 0);
	assert.deepEqual(failures, ["engine down"]); // ONCE, FOR THE LAST TRY
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
	assert.equal(queue.size(), 0);
	clock.t += FAIL_WAIT_MS - 1;
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
	clock.t += 1;
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "queued", done: 0, total: 3, waiting: 0 });
	await flush();
	assert.equal(saved.length, 1);
});

test("a position that fails until its last try is retried after 1, 4 & 10 s and the job still finishes", async () => {
	const { queue, saved, counts, failures, sleeps, job } = setup({ fails: { fen1: 3 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(counts.calls, 6);
	assert.deepEqual(sleeps, [1000, 4000, 10000]);
	assert.deepEqual(failures, []); // A BLIP THE RETRY RECOVERED RAISES NO ALARM
	assert.equal(saved.length, 1);
	assert.equal(queue.ask(job("g1", "p1")).state, "done");
});

test("a save that throws or answers a non-200 is tried again after the same waits, with no second analysis", async () => {
	const answers = [() => Promise.reject(new Error("table down")), () => Promise.resolve({ status: 503 }), () => Promise.resolve({ status: 200 })];
	const { queue, saved, counts, sleeps, saveFailures, job } = setup({ saveAnswer: () => answers.shift()() });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(saved.length, 3);
	assert.deepEqual(saved[2], saved[0]);
	assert.equal(counts.calls, 3);
	assert.deepEqual(sleeps, [1000, 4000]);
	assert.deepEqual(saveFailures, []);
	assert.equal(queue.ask(job("g1", "p1")).state, "done");
});

test("a job dropped during a wait stops when the wait ends: no more tries, nothing saved, no alarm", async () => {
	for (const options of [{ fails: { fen1: 4 } }, { throttles: { fen1: 100 } }, { saveAnswer: () => Promise.reject(new Error("table down")) }]) {
		const fakes = setup({ ...options, onSleep: () => fakes.queue.forget("p1") });
		fakes.queue.ask(fakes.job("g1", "p1"));
		await flush();
		assert.equal(fakes.sleeps.length, 1);
		assert.equal(fakes.counts.calls, options.saveAnswer ? 3 : 2);
		assert.equal(fakes.saved.length, options.saveAnswer ? 1 : 0);
		assert.deepEqual([...fakes.failures, ...fakes.saveFailures], []);
		assert.equal(fakes.queue.size(), 0);
		assert.equal(fakes.queue.ask(fakes.job("g1", "p1")).state, "queued"); // NOT failed
		await flush();
	}
});

test("a save that keeps failing fails the job, is reported once with its game, and the next job still runs", async () => {
	const answers = { g1: () => Promise.reject(new Error("table down")), g2: () => Promise.resolve({ status: 500 }) };
	const { queue, saved, failures, saveFailures, job } = setup({ saveAnswer: (gameId) => (answers[gameId] ? answers[gameId]() : Promise.resolve()) });
	queue.ask(job("g1", "p1"));
	queue.ask(job("g2", "p2"));
	queue.ask(job("g3", "p3"));
	await flush();
	assert.deepEqual(saved.map(({ gameId }) => gameId), [...Array(4).fill("g1"), ...Array(4).fill("g2"), "g3"]);
	assert.deepEqual(saveFailures, ["g1: table down", "g2: review not saved: 500"]);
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

test("an engine that keeps answering 429 fails the review after every try's own waits, with one alarm", async () => {
	const { queue, saved, failures, sleeps, job } = setup({ throttles: { fen1: 100 } });
	queue.ask(job("g1", "p1"));
	await flush();
	assert.equal(sleeps.length, (RETRY_WAITS_MS.length + 1) * THROTTLE_TRIES + RETRY_WAITS_MS.length); // EACH TRY'S 429 WAITS, & THE WAITS BETWEEN THE TRIES
	assert.deepEqual(failures, ["Engine answered 429"]);
	assert.equal(saved.length, 0);
	assert.deepEqual(queue.ask(job("g1", "p1")), { state: "failed" });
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

