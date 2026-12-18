/*
 *  drawBoardFrame.js  --  chess frontend test helper
 *	One frame of renderer/renderer.draw.js drawBoard on a recording 3D board. The stub map mirrors renderer.draw.js's import lines: an
 *	import added there is fixed here. The board (chess.js) is the real one; canPremoveNow returns the frame's premoveOpen
 *
 */

const { Chess } = require("chess.js");
const { stubImportsOf } = require("./importStubs.js");

const R = globalThis.__DRAW_BOARD = { game: {}, chess: new Chess(), premoveOpen: false };
stubImportsOf("/gameplay/renderer/renderer.draw.js", {
	"../state/index.js": "const R = globalThis.__DRAW_BOARD; export const game = R.game; export const chessInst = new Proxy({}, { get: (t, name) => (...args) => R.chess[name](...args) });",
	"../captures/index.js": "export function capturesAt() { return []; }",
	"../premove/index.js": "export function canPremoveNow() { return globalThis.__DRAW_BOARD.premoveOpen; }",
	"../cards/statusPref.js": "export function current() { return 'effects'; }",
	"./renderer.table.js": "export function tableUp() {}",
});
// syncTaken3D requires the move list inside the function (an ES module has no require of its own): the frame's taken pieces aren't checked here
globalThis.require = (specifier) => { if (specifier === "../movelist/index.js") { return { moveHistory: () => ({ moves: [], startFen: null }) }; } throw new Error(`not stubbed: ${specifier}`); };
const { drawBoard } = require("../../src/js/gameplay/renderer/renderer.draw.js");
const rendererState = require("../../src/js/gameplay/renderer/renderer.state.js");

const START = new Chess().fen();

/** Draws one frame of the board at fen, the 3D board showing shown, & returns what the 3D board was told */
function frame({ fen = START, shown = fen, premoveOpen = false, changes = {} } = {}) {
	R.chess = new Chess(fen);
	R.premoveOpen = premoveOpen;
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

module.exports = { frame, START };
