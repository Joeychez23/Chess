/*
 *  clockRules.test.js  --  chess client tests
 *	The chess clocks' text, the running side & low time (gameplay/clock/rules.js)
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { clockText, liveClocks, isLow, stoppedClock } = require("../../src/js/gameplay/clock/rules.js");

test("clockText formats minutes, hours and tenths", () => {
	assert.equal(clockText(300000), "5:00");
	assert.equal(clockText(299001), "5:00");
	assert.equal(clockText(65000), "1:05");
	assert.equal(clockText(3900000), "1:05:00");
	assert.equal(clockText(11000), "0:11");
	assert.equal(clockText(10001), "0:11");
	assert.equal(clockText(10000), "0:10.0");
	assert.equal(clockText(9940), "0:10.0");
	assert.equal(clockText(9900), "0:09.9");
	assert.equal(clockText(1), "0:00.1");
	assert.equal(clockText(0), "0:00.0");
	assert.equal(clockText(-250), "0:00.0");
});
test("liveClocks only runs the side to move", () => {
	assert.deepEqual(liveClocks({ white_ms: 60000, black_ms: 50000, running: "b" }, 1500), { w: 60000, b: 48500 });
	assert.deepEqual(liveClocks({ white_ms: 60000, black_ms: 50000, running: null }, 1500), { w: 60000, b: 50000 });
});
test("a tab that slept for a minute lands on zero, not below", () => {
	assert.deepEqual(liveClocks({ white_ms: 8000, black_ms: 50000, running: "w" }, 60000), { w: 0, b: 50000 });
});
test("low time starts under ten seconds", () => { assert.equal(isLow(10000), false); assert.equal(isLow(9999), true); });
test("clockText shows 0:00.0 for a time that isn't a number", () => {
	for (const bad of [NaN, undefined, null, Infinity, -Infinity]) { assert.equal(clockText(bad), "0:00.0"); }
});
test("a stopped clock keeps both times where they are and runs neither", () => {
	assert.deepEqual(stoppedClock({ white_ms: 60000, black_ms: 50000, running: "b" }, 1500), { white_ms: 60000, black_ms: 48500, running: null });
	assert.deepEqual(stoppedClock({ white_ms: 60000, black_ms: 50000, running: null }, 1500), { white_ms: 60000, black_ms: 50000, running: null });
});

/* ---- the clocks' name captions & the first-move warning (gameplay/clock/index.js, run on stubs) ---- */
const clockSource = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/clock/index.js"), "utf8");
const fnSource = (name) => new RegExp(`(?:export )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`).exec(clockSource)[0].replace(/^export /, "");
function clockNames(game) {
	const clockTopName = {};
	const clockBottomName = {};
	const api = new Function("game", "clockTopName", "clockBottomName", `let clockNames = { top: "", bottom: "" }; ${fnSource("setClockNames")} ${fnSource("drawNames")} return { setClockNames, drawNames };`)(game, clockTopName, clockBottomName);
	return { ...api, clockTopName, clockBottomName };
}

test("setClockNames fills both captions, the opponent's on top", () => {
	const game = { playerColor: "b", viewColor: "b" };
	const c = clockNames(game);
	c.setClockNames({ top: "Bob 1480?", bottom: "You 1520?" });
	assert.equal(c.clockTopName.textContent, "Bob 1480?");
	assert.equal(c.clockBottomName.textContent, "You 1520?");
	game.viewColor = "w"; // FLIP BOARD
	c.drawNames();
	assert.equal(c.clockTopName.textContent, "You 1520?", "each name stays with its own clock");
	assert.equal(c.clockBottomName.textContent, "Bob 1480?");
});

test("a watch page flipped to black keeps each name with its own clock", () => {
	const game = { watching: true, playerColor: null, viewColor: "w" };
	const c = clockNames(game);
	c.setClockNames({ top: "Black 1400", bottom: "White 1500" });
	assert.equal(c.clockBottomName.textContent, "White 1500");
	game.viewColor = "b";
	c.drawNames();
	assert.equal(c.clockTopName.textContent, "White 1500");
	assert.equal(c.clockBottomName.textContent, "Black 1400");
	c.setClockNames({ top: "", bottom: "" });
	assert.equal(c.clockTopName.textContent, "");
});

test("the first-move warning shows on the player's turn of an online game and clears otherwise", () => {
	const calls = [];
	const run = (game, response) => new Function("game", "showStatus", "clearStatus", "t", "response", `${fnSource("syncFirstMove")} syncFirstMove(response);`)(game, (k, text) => calls.push(["show", k, text]), (k) => calls.push(["clear", k]), (s) => s, response);
	const board = (turn) => `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR ${turn} KQkq - 0 1`;
	run({ playerColor: "w" }, { abort_ms: 30000, player_color: "w", game_board: board("w") });
	assert.deepEqual(calls.pop(), ["show", "abort", "Make your first move within 30 seconds or the game is aborted."]);
	run({ playerColor: "b" }, { abort_ms: 30000, player_color: "b", game_board: board("w") });
	assert.deepEqual(calls.pop(), ["clear", "abort"], "the opponent's turn");
	run({ playerColor: "w" }, { abort_ms: null, player_color: "w", game_board: board("w") });
	assert.deepEqual(calls.pop(), ["clear", "abort"], "no abort pending");
	run({ watching: true, playerColor: "w" }, { abort_ms: 30000, player_color: "w", game_board: board("w") });
	assert.deepEqual(calls.pop(), ["clear", "abort"], "never on a spectator's page");
	run({}, { clock: { white_ms: 1, black_ms: 1, running: null } });
	assert.deepEqual(calls.pop(), ["clear", "abort"], "the clocks stopping at the end clear it");
});

test("the first-move warning reads the player's side from the game state, a move or offer response has no player_color", () => {
	const calls = [];
	const run = (game, response) => new Function("game", "showStatus", "clearStatus", "t", "response", `${fnSource("syncFirstMove")} syncFirstMove(response);`)(game, (k) => calls.push(k), (k) => calls.push("clear"), (s) => s, response);
	const board = (turn) => `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR ${turn} KQkq - 0 1`;
	run({ playerColor: "w" }, { abort_ms: 30000, game_board: board("w") });
	assert.equal(calls.pop(), "abort", "still owed on the player's turn");
	run({ playerColor: "b" }, { abort_ms: 30000, game_board: board("w") });
	assert.equal(calls.pop(), "clear", "the opponent's turn");
});
