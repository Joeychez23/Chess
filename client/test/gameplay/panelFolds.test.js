/*
 *  panelFolds.test.js  --  chess frontend tests
 *	The side panel's folds (gameplay/movelist/folds.js rememberOpen): a <details> opens as it was left, saves "open" or "closed"
 *	on each toggle, and still opens & closes with storage blocked (private mode). The moves (movelist/index.js) keep theirs too
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { memoryStorage, blockedStorage } = require("../helpers/browserStubs.js");
const { runFunctions, readSrc } = require("../helpers/source.js");
const { rememberOpen } = require("../../src/js/gameplay/movelist/folds.js");

/** A stand-in <details>: toggle() flips open & fires its toggle listeners */
function details() {
	const listeners = [];
	const el = { open: false, addEventListener: (type, fn) => { if (type == "toggle") { listeners.push(fn); } } };
	el.toggle = (open) => { el.open = open; listeners.forEach((fn) => fn()); };
	return el;
}

test("a fold saved open opens, one with nothing saved stays closed", () => {
	const saved = details();
	rememberOpen(saved, "FOLD_EXPLORER", memoryStorage({ FOLD_EXPLORER: "open" }));
	assert.equal(saved.open, true);
	const fresh = details();
	rememberOpen(fresh, "FOLD_EXPLORER", memoryStorage());
	assert.equal(fresh.open, false);
});

test("a fold saved closed stays closed", () => {
	const el = details();
	rememberOpen(el, "FOLD_LOAD", memoryStorage({ FOLD_LOAD: "closed" }));
	assert.equal(el.open, false);
});

test("each toggle saves open or closed under the fold's key", () => {
	const el = details();
	const store = memoryStorage();
	rememberOpen(el, "FOLD_LOAD", store);
	el.toggle(true);
	assert.equal(store.items.FOLD_LOAD, "open");
	el.toggle(false);
	assert.equal(store.items.FOLD_LOAD, "closed");
});

test("blocked storage throws nothing and the fold still opens and closes", () => {
	const el = details();
	const blocked = blockedStorage();
	assert.doesNotThrow(() => rememberOpen(el, "FOLD_EXPLORER", blocked));
	assert.equal(el.open, false);
	assert.doesNotThrow(() => el.toggle(true));
	assert.equal(el.open, true);
	assert.doesNotThrow(() => el.toggle(false));
	assert.equal(el.open, false);
});

test("with no storage given and localStorage unreachable nothing throws", () => {
	const el = details();
	assert.doesNotThrow(() => rememberOpen(el, "FOLD_EXPLORER")); // node has no localStorage, like a browser that blocks it
	assert.doesNotThrow(() => el.toggle(true));
	assert.equal(el.open, true);
});

/** movelist/index.js's saved collapse on a board: a tool (/analysis, /puzzles) or a game */
const moves = (freeBoard, localStorage) => runFunctions(readSrc("js/gameplay/movelist/index.js"), ["savedCollapsed", "saveCollapsed"],
	{ game: { freeBoard }, localStorage, setCollapsed() {}, COLLAPSED_KEY: "MOVE_LIST", TOOL_COLLAPSED_KEY: "FOLD_MOVES" });

test("the moves start closed on /analysis & /puzzles and open in a game, and each keeps its own choice", () => {
	const store = memoryStorage();
	const tool = moves(true, store), play = moves(false, store);
	assert.deepEqual([tool.savedCollapsed(), play.savedCollapsed()], [true, false]);
	tool.saveCollapsed(false);
	play.saveCollapsed(true);
	assert.deepEqual([tool.savedCollapsed(), play.savedCollapsed()], [false, true]);
	tool.saveCollapsed(true);
	assert.equal(tool.savedCollapsed(), true);
});

test("with storage blocked the moves still start closed on /analysis & /puzzles, open in a game", () => {
	assert.deepEqual([moves(true, blockedStorage()).savedCollapsed(), moves(false, blockedStorage()).savedCollapsed()], [true, false]);
});
