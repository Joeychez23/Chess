/*
 *  clockRules.test.js  --  data service tests
 *	Time controls & the chess clock (utils/games.js readTimeControl, clockAfterMove, flagAt, overdue) (#85)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readTimeControl, newStartParams, startParams, clockAfterMove, flagAt, overdue, abortAt, LAG_CAP_MS, LAG_BUDGET_MS, LAG_REFILL_MS } = require("../../utils/games.js");

const WHITE_TO_MOVE = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BLACK_TO_MOVE = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

/** A game item in DynamoDB shape */
function item({ board = WHITE_TO_MOVE, white_ms, black_ms, turn_started_at, start_params = { color: "w" }, state = "OPEN", move_deadline } = {}) {
	const data = { game_id: { S: "g1" }, state: { S: state }, game_board: { S: board }, start_params: { S: JSON.stringify(start_params) } };
	if (white_ms !== undefined) { data.white_ms = { N: String(white_ms) }; }
	if (black_ms !== undefined) { data.black_ms = { N: String(black_ms) }; }
	if (turn_started_at !== undefined) { data.turn_started_at = { N: String(turn_started_at) }; }
	if (move_deadline !== undefined) { data.move_deadline = { N: String(move_deadline) }; }
	return data;
}

const timed = item({ white_ms: 180000, black_ms: 180000, turn_started_at: 10000, start_params: { color: "w", takebacks: 0, time_control: { initial: 180, increment: 2 } } });
const timed0 = item({ white_ms: 180000, black_ms: 180000, turn_started_at: 10000, start_params: { color: "w", takebacks: 0, time_control: { initial: 180, increment: 0 } } });
const low = item({ white_ms: 1000, black_ms: 60000, turn_started_at: 10000, start_params: { color: "w", takebacks: 0, time_control: { initial: 60, increment: 0 } } });

test("readTimeControl only takes a preset", () => {
	assert.deepEqual(readTimeControl({ initial: 180, increment: 2 }), { initial: 180, increment: 2 });
	for (const bad of [undefined, null, "3+2", { initial: 180 }, { initial: 181, increment: 2 }, { initial: "180", increment: 2 }, { initial: 180, increment: 2, extra: 1 }]) { assert.equal(readTimeControl(bad), null); }
});

test("a time control turns takebacks off and drops days per move", () => {
	assert.deepEqual(newStartParams("w", false, 3, 3, 1, { initial: 300, increment: 0 }), { color: "w", takebacks: 0, time_control: { initial: 300, increment: 0 } });
	assert.deepEqual(newStartParams("w", false, 3, 3, 1, { initial: 7, increment: 0 }), { color: "w", days_per_move: 3 });
});

test("startParams keeps a saved time control", () => {
	assert.deepEqual(startParams(timed).time_control, { initial: 180, increment: 2 });
	assert.equal(startParams(timed).takebacks, 0);
});

test("the first move starts the clock and costs nothing", () => {
	assert.deepEqual(clockAfterMove(item({ white_ms: 60000, black_ms: 60000 }), 1000), { white_ms: 60000, black_ms: 60000, turn_started_at: 1000, lag: 0 });
});

test("a move takes its time off the mover and adds the increment", () => {
	assert.deepEqual(clockAfterMove(timed, 14500), { white_ms: 180000 - 4500 + 2000, black_ms: 180000, turn_started_at: 14500, white_lag_ms: LAG_BUDGET_MS, lag: 0 });
	const blackMoves = item({ board: BLACK_TO_MOVE, white_ms: 180000, black_ms: 180000, turn_started_at: 10000, start_params: { color: "w", time_control: { initial: 180, increment: 2 } } });
	assert.deepEqual(clockAfterMove(blackMoves, 14500), { white_ms: 180000, black_ms: 180000 - 4500 + 2000, turn_started_at: 14500, black_lag_ms: LAG_BUDGET_MS, lag: 0 });
});

test("lag is given back up to the cap, never past the time the turn started with", () => {
	assert.equal(clockAfterMove(timed0, 14500, 300).white_ms, 180000 - 4200);
	assert.equal(clockAfterMove(timed0, 14500, 9000).white_ms, 180000 - 4000);
	assert.equal(clockAfterMove(timed0, 10100, 500).white_ms, 180000);
	assert.equal(clockAfterMove(timed0, 14500, -50).white_ms, 180000 - 4500);
});

test("a lag that is not a finite number counts as 0 and the clocks stay finite integers", () => {
	for (const bad of [NaN, "abc", {}, undefined, null, "300"]) {
		const clock = clockAfterMove(timed0, 14500, bad);
		assert.equal(clock.white_ms, 180000 - 4500, `lag ${String(bad)}`);
		assert.ok(Number.isInteger(clock.white_ms) && Number.isInteger(clock.black_ms) && Number.isInteger(clock.turn_started_at));
	}
	assert.equal(clockAfterMove(timed0, 14500, Infinity).white_ms, 180000 - 4500);
	assert.ok(Number.isInteger(clockAfterMove(timed0, 14500, 300.6).white_ms));
});

test("a clock skewed behind the turn's start gives the mover only the increment", () => {
	assert.equal(clockAfterMove(timed, 9000, 0).white_ms, 180000 + 2000);
});

test("a move after the flag is flagged unless lag covers it", () => {
	assert.deepEqual(clockAfterMove(low, 11300, 100), { flagged: true, lag: 100 });
	assert.equal(clockAfterMove(low, 11300, 400).white_ms, 100);
});

test("a player at the lag cap every move runs the budget down to the refill", () => {
	let game = { ...timed0 };
	const given = [];
	for (let turn = 0; turn < 6; turn++) {
		const clock = clockAfterMove(game, 14500, LAG_CAP_MS);
		given.push(clock.lag);
		game = { ...timed0, white_lag_ms: { N: String(clock.white_lag_ms) } };
	}
	assert.deepEqual(given, [500, 500, 200, 100, 100, 100]); // 1000 TO START, 100 BACK A MOVE
	assert.equal(given[3], LAG_REFILL_MS);
});

test("a round trip under the refill is given back in full every move and the budget never passes its start", () => {
	const clock = clockAfterMove({ ...timed0, white_lag_ms: { N: String(LAG_BUDGET_MS) } }, 14500, 80);
	assert.equal(clock.lag, 80);
	assert.equal(clock.white_ms, 180000 - 4500 + 80);
	assert.equal(clock.white_lag_ms, LAG_BUDGET_MS);
});

test("an empty lag budget gives nothing back, so a late move flags", () => {
	const spent = { ...low, white_lag_ms: { N: "0" } };
	assert.deepEqual(clockAfterMove(spent, 11300, 400), { flagged: true, lag: 0 });
	assert.equal(clockAfterMove({ ...timed0, white_lag_ms: { N: "0" } }, 14500, 400).white_lag_ms, LAG_REFILL_MS);
});

test("each side has its own lag budget", () => {
	const blackMoves = item({ board: BLACK_TO_MOVE, white_ms: 180000, black_ms: 180000, turn_started_at: 10000, start_params: { color: "w", time_control: { initial: 180, increment: 0 } } });
	const clock = clockAfterMove({ ...blackMoves, white_lag_ms: { N: "0" } }, 14500, 300);
	assert.equal(clock.lag, 300);
	assert.equal(clock.black_lag_ms, LAG_BUDGET_MS - 300 + LAG_REFILL_MS);
	assert.equal(clock.white_lag_ms, undefined);
});

test("flagAt is the side to move's time, null before the clock starts or after the end", () => {
	assert.equal(flagAt(item({ white_ms: 5000, black_ms: 7000, turn_started_at: 10000 })), 15000);
	assert.equal(flagAt(item({ board: BLACK_TO_MOVE, white_ms: 5000, black_ms: 7000, turn_started_at: 10000 })), 17000);
	assert.equal(flagAt(item({ white_ms: 5000, black_ms: 7000 })), null);
	assert.equal(flagAt(item({ white_ms: 5000, black_ms: 7000, turn_started_at: 10000, state: "CLOSED" })), null);
	assert.equal(flagAt(item({ white_ms: 5000, black_ms: 7000, turn_started_at: 10000, state: "PENDING" })), null);
});

test("flagAt and overdue skip an item without the side to move's clock", () => {
	assert.equal(flagAt(item({ black_ms: 7000, turn_started_at: 10000 })), null);
	assert.equal(flagAt(item({ board: BLACK_TO_MOVE, white_ms: 5000, turn_started_at: 10000 })), null);
	assert.equal(overdue(item({ turn_started_at: 10000 })), false);
});

test("overdue waits LAG_CAP_MS past the flag", (t) => {
	const game = item({ white_ms: 5000, black_ms: 7000, turn_started_at: 10000 });
	t.mock.method(Date, "now", () => 15000 + LAG_CAP_MS - 1);
	assert.equal(overdue(game), false);
	Date.now.mock.mockImplementation(() => 15000 + LAG_CAP_MS);
	assert.equal(overdue(game), true);
});

test("an untimed game and a daily game are untouched", () => {
	assert.equal(clockAfterMove(item(), 1000), null);
	assert.equal(flagAt(item()), null);
	const now = Math.floor(Date.now() / 1000);
	assert.equal(overdue(item({ start_params: { color: "w", days_per_move: 1 }, move_deadline: now - 10 })), true);
	assert.equal(overdue(item({ start_params: { color: "w", days_per_move: 1 }, move_deadline: now + 3600 })), false);
});

test("abortAt is null for a pending game, a closed game and a game without abort_at", () => {
	const at = (data) => abortAt({ ...item(data), abort_at: { N: "50000" } });
	assert.equal(at(), 50000);
	assert.equal(at({ state: "PENDING" }), null);
	assert.equal(at({ state: "CLOSED" }), null);
	assert.equal(abortAt(item()), null);
});

test("overdue is true one ms past abort_at", (t) => {
	const game = { ...item({ white_ms: 60000, black_ms: 60000 }), abort_at: { N: "50000" } };
	t.mock.method(Date, "now", () => 49999);
	assert.equal(overdue(game), false);
	Date.now.mock.mockImplementation(() => 50001);
	assert.equal(overdue(game), true);
});
