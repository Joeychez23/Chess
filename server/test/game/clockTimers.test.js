/*
 *  clockTimers.test.js  --  chess server tests
 *	Clock Timers (#126)
 *  A timed game nobody is moving in is closed on time by a server timer, LAG_CAP_MS past the flag
 *
 */

require("../helpers/env.js");
const { test, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { settle } = require("../helpers/testKit.js");
const { armClock, timers } = require("../../utils/clockTimers.js");
const socket = require("../../socket.js");

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const timed = (extra = {}) => ({ game_id: "g1", state: "OPEN", game_board: START_FEN, white_ms: 60000, black_ms: 60000, turn_started_at: 1000, clock_now: 1000, ...extra });


/**
 * @description Fake deps that record their calls & answer from a list
 * @param  {[array]} answers [what each flagGame call answers, in order]
 */
function fakeDeps(answers = []) {
	const calls = { flag: [] };
	return {
		calls,
		flagGame: async (gameId) => { calls.flag.push(gameId); const answer = answers.shift(); if (answer instanceof Error) { throw answer; } return answer; },
	};
}

beforeEach(() => { mock.timers.enable({ apis: ["setTimeout"] }); });
afterEach(() => { for (const entry of timers.values()) { clearTimeout(entry.timer); } timers.clear(); mock.timers.reset(); mock.restoreAll(); });

test("arms one timer for the flag plus the lag cap", async () => {
	const deps = fakeDeps([{ status: 200, game_data: timed({ state: "CLOSED" }), timed_out: true }]);
	armClock(timed(), deps);
	assert.equal(timers.size, 1);
	mock.timers.tick(60_549);
	await settle();
	assert.equal(deps.calls.flag.length, 0);
	mock.timers.tick(1);
	await settle();
	assert.deepEqual(deps.calls.flag, ["g1"]);
});

test("a timed-out answer tells both players through the data client, and the timer is gone", async () => {
	const closed = timed({ state: "CLOSED" });
	const told = mock.method(socket, "tellTimeout", () => {});
	mock.method(globalThis, "fetch", async () => ({ status: 200, json: async () => ({ status: 200, game_data: closed, timed_out: true }) })); // THE REAL flagGame, ITS ANSWER STUBBED
	armClock(timed());
	mock.timers.tick(60_550);
	await settle();
	assert.deepEqual(told.mock.calls.map((called) => called.arguments), [[closed]]);
	assert.equal(timers.has("g1"), false);
});

test("a move that landed first re-arms from the new game", async () => {
	// BLACK TO MOVE, ITS TURN STARTED AT 30_000 WITH 60 s LEFT
	const moved = timed({ game_board: START_FEN.replace(" w ", " b "), turn_started_at: 30_000, clock_now: 61_550 });
	// THE SECOND ANSWER'S ITEM COULD ARM A TIMER: timed_out ALONE STOPS THE RE-ARM
	const deps = fakeDeps([{ status: 200, game_data: moved }, { status: 200, game_data: timed({ turn_started_at: 90_000, clock_now: 90_000 }), timed_out: true }]);
	armClock(timed(), deps);
	mock.timers.tick(60_550);
	await settle();
	assert.equal(timers.size, 1);
	mock.timers.tick(90_000 - 61_550 + 550 - 1);
	await settle();
	assert.equal(deps.calls.flag.length, 1);
	mock.timers.tick(1);
	await settle();
	assert.equal(deps.calls.flag.length, 2);
	assert.equal(timers.size, 0);
});

test("arming again replaces the old timer", async () => {
	const deps = fakeDeps([{ status: 200, game_data: timed({ state: "CLOSED" }), timed_out: true }]);
	armClock(timed(), deps);
	armClock(timed(), deps);
	assert.equal(timers.size, 1);
	mock.timers.tick(200_000);
	await settle();
	assert.equal(deps.calls.flag.length, 1);
});

test("a stale read from before the armed turn keeps the newer timer", async () => {
	const deps = fakeDeps([{ status: 200, game_data: timed({ state: "CLOSED" }), timed_out: true }]);
	// BLACK TO MOVE WITH 10 s LEFT, ITS TURN STARTED AT 30_000: FLAGS 10_550 ms OUT
	armClock(timed({ game_board: START_FEN.replace(" w ", " b "), black_ms: 10_000, turn_started_at: 30_000, clock_now: 30_000 }), deps);
	armClock(timed({ clock_now: 30_000 }), deps); // THE ITEM FROM BEFORE THAT MOVE: WHITE'S TURN, 31_550 ms OUT
	mock.timers.tick(10_549);
	await settle();
	assert.equal(deps.calls.flag.length, 0);
	mock.timers.tick(1);
	await settle();
	assert.deepEqual(deps.calls.flag, ["g1"]);
});

test("an untimed game, a clock that hasn't started and a closed game arm nothing and clear what was armed", async () => {
	const deps = fakeDeps();
	const untimed = timed();
	delete untimed.white_ms;
	delete untimed.black_ms;
	const notStarted = timed();
	delete notStarted.turn_started_at;
	const noClockNow = timed();
	delete noClockNow.clock_now;
	for (const game of [untimed, notStarted, timed({ state: "CLOSED" }), timed({ state: "PENDING" }), noClockNow]) {
		armClock(timed(), deps);
		assert.equal(timers.size, 1);
		armClock(game, deps);
		assert.equal(timers.size, 0);
	}
	mock.timers.tick(200_000);
	await settle();
	assert.equal(deps.calls.flag.length, 0);
});

test("a data service that is down is logged, not thrown", async () => {
	const logged = mock.method(console, "log", () => {});
	const down = new Error("data service down");
	down.name = "DataServiceDown";
	const deps = fakeDeps([down]);
	armClock(timed(), deps);
	mock.timers.tick(60_550);
	await settle();
	assert.equal(deps.calls.flag.length, 1);
	assert.equal(timers.size, 0);
	assert.equal(logged.mock.callCount(), 1);
});

test("a game that comes back still open past its flag waits a second before asking again", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	timers.clear();
	let asked = 0;
	const late = { game_id: "g9", state: "OPEN", game_board: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", white_ms: 1000, black_ms: 1000, turn_started_at: 1000, clock_now: 9000 };
	armClock(late, { flagGame: async () => { asked++; return { status: 200, game_data: late }; } }, 1000);
	t.mock.timers.tick(999);
	assert.equal(asked, 0);
	t.mock.timers.tick(1);
	assert.equal(asked, 1);
});

test("something that isn't a game, or a clock that isn't a number, arms nothing", () => {
	timers.clear();
	armClock(null);
	armClock({ game_id: "g1" });
	armClock({ game_id: "g1", state: "OPEN", game_board: "8/8/8/8/8/8/8/8 w - - 0 1", white_ms: "x", black_ms: 1, turn_started_at: 1, clock_now: 1 });
	assert.equal(timers.size, 0);
});

test("an online game's abort gets a timer with no lag window", async () => {
	const deps = fakeDeps([{ status: 200, game_data: timed({ state: "CLOSED" }), timed_out: true }]);
	const { turn_started_at, ...unmoved } = timed({ abort_at: 31000 }); // NO MOVE YET: THE CLOCK ISN'T RUNNING
	armClock(unmoved, deps);
	assert.equal(timers.size, 1);
	mock.timers.tick(30_049);
	await settle();
	assert.equal(deps.calls.flag.length, 0);
	mock.timers.tick(1);
	await settle();
	assert.deepEqual(deps.calls.flag, ["g1"]);
	assert.equal(timers.size, 0);
});

test("the abort wins over a later flag", async () => {
	const deps = fakeDeps([{ status: 200, game_data: timed({ state: "CLOSED" }), timed_out: true }]);
	armClock(timed({ abort_at: 31000 }), deps); // BLACK'S FIRST MOVE: THE FLAG IS 60 s OUT, THE ABORT 30 s
	mock.timers.tick(30_050);
	await settle();
	assert.deepEqual(deps.calls.flag, ["g1"]);
});
