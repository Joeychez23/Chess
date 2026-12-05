/*
 *  puzzleRules.test.js  --  chess frontend tests
 *	The puzzle page's rules (gameplay/puzzle/rules.js): UCI moves, the player's side and a guest's progress in localStorage
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fromUci, playerColor, readProgress, addProgress, PROGRESS_KEY, MAX_DONE } = require("../../src/js/gameplay/puzzle/rules.js");

const EMPTY = { solved: 0, failed: 0, done: [] };

/** A localStorage stand-in */
function storage(start = {}) {
	const data = { ...start };
	return { data, getItem(key) { return data[key] ?? null; }, setItem(key, value) { data[key] = String(value); } };
}

test("a UCI move becomes from, to and its promotion only when it has one", () => {
	assert.deepEqual(fromUci("e7e8q"), { from: "e7", to: "e8", promotion: "q" });
	assert.deepEqual(fromUci("a2e6"), { from: "a2", to: "e6" });
	assert.equal(Object.hasOwn(fromUci("a2e6"), "promotion"), false);
});

test("the player is the side not to move in the puzzle's FEN", () => {
	assert.equal(playerColor("q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17"), "w");
	assert.equal(playerColor("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), "b");
});

test("missing, unreadable or wrongly shaped progress reads as none", () => {
	assert.deepEqual(readProgress(storage()), EMPTY);
	assert.deepEqual(readProgress(storage({ [PROGRESS_KEY]: "{" })), EMPTY);
	assert.deepEqual(readProgress(storage({ [PROGRESS_KEY]: '{"done":"x"}' })), EMPTY);
	assert.deepEqual(readProgress(storage({ [PROGRESS_KEY]: "null" })), EMPTY);
	assert.deepEqual(readProgress({ getItem() { throw new Error("blocked"); } }), EMPTY);
	assert.deepEqual(readProgress(storage({ [PROGRESS_KEY]: '{"solved":2,"failed":1,"done":["a","b","c"]}' })), { solved: 2, failed: 1, done: ["a", "b", "c"] });
});

test("a puzzle is counted once", () => {
	const store = storage();
	assert.deepEqual(addProgress(store, "abcd", true), { solved: 1, failed: 0, done: ["abcd"] });
	assert.deepEqual(addProgress(store, "abcd", false), { solved: 1, failed: 0, done: ["abcd"] });
	assert.deepEqual(addProgress(store, "efgh", false), { solved: 1, failed: 1, done: ["abcd", "efgh"] });
	assert.deepEqual(readProgress(store), { solved: 1, failed: 1, done: ["abcd", "efgh"] });
});

test("only the newest 200 ids are kept", () => {
	const store = storage();
	for (let i = 0; i < MAX_DONE + 1; i++) { addProgress(store, `p${i}`, true); }
	const progress = readProgress(store);
	assert.equal(MAX_DONE, 200);
	assert.equal(progress.done.length, 200);
	assert.equal(progress.done[0], "p1", "the oldest is dropped");
	assert.equal(progress.done.at(-1), "p200");
	assert.equal(progress.solved, 201, "the counts keep every result");
});

test("a storage that can't be written still returns the progress", () => {
	const store = { getItem() { return null; }, setItem() { throw new Error("full"); } };
	assert.deepEqual(addProgress(store, "abcd", true), { solved: 1, failed: 0, done: ["abcd"] });
});

test("counts that aren't whole and ids that aren't strings are not kept", () => {
	const holding = (value) => ({ getItem() { return JSON.stringify(value); } });
	assert.deepEqual(readProgress(holding({ solved: -1, failed: 0, done: [] })), { solved: 0, failed: 0, done: [] });
	assert.deepEqual(readProgress(holding({ solved: 1.5, failed: 0, done: [] })), { solved: 0, failed: 0, done: [] });
	assert.deepEqual(readProgress(holding({ solved: 2, failed: 1, done: ["a1b2c", 7, null, { x: 1 }] })), { solved: 2, failed: 1, done: ["a1b2c"] });
});
