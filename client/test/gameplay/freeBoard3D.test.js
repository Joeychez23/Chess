/*
 *  freeBoard3D.test.js  --  chess frontend tests
 *	The free boards (/puzzles & /analysis) on the 3D board: the pages start on the player's saved view, the menu keeps the view's
 *	items on a free board (gameplay/index.js), & the 3D frame (renderer/renderer.draw.js drawBoard) slides a back step & marks the
 *	engine's best move. The 3D board is a recorder; the board (chess.js) & the mark rules are the real ones
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { frame } = require("../helpers/drawBoardFrame.js");

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

test("a free board keeps the view's menu items (Switch view, Reset view) and still hides the game's", () => {
	const block = readSrc("js/gameplay/index.js").match(/\tif \(game\.freeBoard\) \{[^\n]*\n\t\tfor \(const id of \[([^\]]*)\]\)/);
	assert.ok(block, "the free board's hide list");
	const hidden = block[1].split(",").map((id) => id.trim().replace(/"/g, ""));
	assert.deepEqual(hidden, ["optHint", "optTakeback", "optDraw", "optRestart", "optReplay", "optPgn", "optWatchLink"]);
});

test("the puzzles and analysis pages start on the player's saved view, not pinned to 2D", () => {
	for (const file of ["js/pages/puzzles/index.js", "js/pages/analysis/index.js"]) {
		const call = readSrc(file).match(/await renderCanvas\(\{[\s\S]*?\}\);/);
		assert.ok(call, `${file}: the renderCanvas call`);
		assert.doesNotMatch(call[0], /VIEW:/, `${file}: no VIEW, so renderCanvas falls back to loadView()`);
	}
});

test("a back step slides back in 3D on a free board and on a replay, and is set at once elsewhere", () => {
	assert.ok(frame({ shown: AFTER_E4, changes: { freeBoard: true } }).animateUndo, "a free board");
	assert.ok(frame({ shown: AFTER_E4, changes: { readOnly: true } }).animateUndo, "a replay");
	const game = frame({ shown: AFTER_E4 });
	assert.equal(game.animateUndo, undefined, "a game");
	assert.ok(game.syncFromBoard);
	assert.equal(frame({ shown: AFTER_E4, changes: { freeBoard: true, reduceMotion: true } }).animateUndo, undefined, "reduced motion: set at once");
});

test("the engine's best move shows as the hint marks in 3D, and a hint wins over it", () => {
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: ["g1", "f3"] } }).highlight.hint, ["g1", "f3"]);
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: ["g1", "f3"], hint: ["e2", "e4"] } }).highlight.hint, ["e2", "e4"]);
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: null } }).highlight.hint, []);
});

test("the engine's best move marks only a free board: a replay or a game with an engine arrow set shows no hint marks", () => {
	assert.deepEqual(frame({ changes: { readOnly: true, engineArrow: ["g1", "f3"] } }).highlight.hint, []);
	assert.deepEqual(frame({ changes: { engineArrow: ["g1", "f3"] } }).highlight.hint, []);
});
