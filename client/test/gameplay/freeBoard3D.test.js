/*
 *  freeBoard3D.test.js  --  chess frontend tests
 *	The free boards (/puzzles & /analysis) on the 3D board: the pages start on the player's saved view, the menu keeps the view's
 *	items on a free board (gameplay/index.js), & the 3D frame (renderer/renderer.draw.js drawBoard) slides a back step & marks the
 *	engine's best move. The 3D board is a recorder; the board (chess.js) & the mark rules are the real ones
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { readSrc } = require("../helpers/source.js");
const { stubImportsOf } = require("../helpers/importStubs.js");

const R = globalThis.__FREE_BOARD_3D = { game: {}, chess: new Chess() };
stubImportsOf("/gameplay/renderer/renderer.draw.js", {
	"../state/index.js": "const R = globalThis.__FREE_BOARD_3D; export const game = R.game; export const chessInst = new Proxy({}, { get: (t, name) => (...args) => R.chess[name](...args) });",
	"../captures/index.js": "export function capturesAt() { return []; }",
	"../premove/index.js": "export function canPremoveNow() { return false; }",
	"../cards/statusPref.js": "export function current() { return 'effects'; }",
	"./renderer.table.js": "export function tableUp() {}",
});
// syncTaken3D requires the move list inside the function (an ES module has no require of its own): the frame's taken pieces aren't checked here
globalThis.require = (specifier) => { if (specifier === "../movelist/index.js") { return { moveHistory: () => ({ moves: [], startFen: null }) }; } throw new Error(`not stubbed: ${specifier}`); };
const { drawBoard } = require("../../src/js/gameplay/renderer/renderer.draw.js");
const rendererState = require("../../src/js/gameplay/renderer/renderer.state.js");

const START = new Chess().fen();
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

/** Draws one frame of the board at fen, the 3D board showing shown, & returns what the 3D board was told */
function frame({ fen = START, shown = fen, changes = {} } = {}) {
	R.chess = new Chess(fen);
	for (const key of Object.keys(R.game)) { delete R.game[key]; }
	Object.assign(R.game, { playerColor: "w", viewColor: "w", response: { state: "OPEN" }, mousedownTile: false, clickedTile: false,
		premove: null, currPromotion: false, menuToggled: false, reduceMotion: false, drawScreen() { } }, changes);
	const told = { highlight: {} };
	Object.assign(rendererState.state, { shownMarks: null, shownFen: shown, skipAnimation: false });
	rendererState.state.board3D = new Proxy({}, { get: (t, name) => (...args) => {
		if (name === "highlight") { told.highlight[args[1]] = args[0]; }
		else { told[name] = args; }
		return name === "hasCards" ? false : undefined;
	} });
	drawBoard();
	return told;
}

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
