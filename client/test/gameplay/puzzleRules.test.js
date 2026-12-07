/*
 *  puzzleRules.test.js  --  chess frontend tests
 *	The puzzle page's rules (gameplay/puzzle/rules.js): UCI moves and the player's side
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../../src/js/gameplay/puzzle/rules.js");
const { fromUci, playerColor } = rules;

test("a UCI move becomes from, to and its promotion only when it has one", () => {
	assert.deepEqual(fromUci("e7e8q"), { from: "e7", to: "e8", promotion: "q" });
	assert.deepEqual(fromUci("a2e6"), { from: "a2", to: "e6" });
	assert.equal(Object.hasOwn(fromUci("a2e6"), "promotion"), false);
});

test("the player is the side not to move in the puzzle's FEN", () => {
	assert.equal(playerColor("q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17"), "w");
	assert.equal(playerColor("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), "b");
});

test("a guest's progress is gone: nothing is kept in localStorage", () => {
	for (const name of ["readProgress", "addProgress", "PROGRESS_KEY", "MAX_DONE"]) { assert.equal(rules[name], undefined, name); }
});
