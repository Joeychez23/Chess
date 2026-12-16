/*
 *  premove3D.test.js  --  chess frontend tests
 *	The 3D board's premove wiring (renderer/renderer.draw.js drawBoard): while a premove may be queued the player's pieces can be picked
 *	(pickable3D) & a held piece stays lifted (heldPiece) on the opponent's turn, the held piece shows its premove squares & the queued
 *	premove its two (marks3D). The 3D board is a recorder; the board (chess.js), the hover & mark rules are the real ones
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { stubImportsOf } = require("../helpers/importStubs.js");

const R = globalThis.__PREMOVE_3D = { game: {}, chess: new Chess(), premoveOpen: false };
stubImportsOf("/gameplay/renderer/renderer.draw.js", {
	"../state/index.js": "const R = globalThis.__PREMOVE_3D; export const game = R.game; export const chessInst = new Proxy({}, { get: (t, name) => (...args) => R.chess[name](...args) });",
	"../captures/index.js": "export function capturesAt() { return []; }",
	"../premove/index.js": "export function canPremoveNow() { return globalThis.__PREMOVE_3D.premoveOpen; }",
	"../cards/statusPref.js": "export function current() { return 'effects'; }",
	"./renderer.table.js": "export function tableUp() {}",
});
// syncTaken3D requires the move list inside the function (an ES module has no require of its own): the frame's taken pieces aren't checked here
globalThis.require = (specifier) => { if (specifier === "../movelist/index.js") { return { moveHistory: () => ({ moves: [], startFen: null }) }; } throw new Error(`not stubbed: ${specifier}`); };
const { drawBoard } = require("../../src/js/gameplay/renderer/renderer.draw.js");
const rendererState = require("../../src/js/gameplay/renderer/renderer.state.js");

/** Draws one frame of a white player's board on black's turn & returns what the 3D board was told */
function frame({ premoveOpen, changes = {} }) {
	R.chess = new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
	R.premoveOpen = premoveOpen;
	for (const key of Object.keys(R.game)) { delete R.game[key]; }
	Object.assign(R.game, { playerColor: "w", viewColor: "w", opposingMove: true, response: { state: "OPEN" }, mousedownTile: false, clickedTile: false,
		premove: null, currPromotion: false, menuToggled: false, reduceMotion: true, drawScreen() { } }, changes);
	const told = { highlight: {} };
	rendererState.state.shownMarks = null;
	rendererState.state.board3D = new Proxy({}, { get: (t, name) => (...args) => {
		if (name === "highlight") { told.highlight[args[1]] = args[0]; }
		else { told[name] = args; }
		return name === "hasCards" ? false : undefined;
	} });
	drawBoard();
	return told;
}

const WHITE_PIECES = new Chess("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1").board().flat().filter((p) => p && p.color === "w").map((p) => p.square);

test("on the opponent's turn the player's pieces can be picked while a premove may be queued, none otherwise", () => {
	assert.deepEqual(frame({ premoveOpen: true }).setPickable, [WHITE_PIECES, "w"]);
	assert.deepEqual(frame({ premoveOpen: false }).setPickable, [null, "w"]);
});

test("a piece held for a premove stays lifted on the opponent's turn, and is put down when no premove may be queued", () => {
	const g1 = { type: "n", color: "w", square: "g1", originX: 6, originY: 7 };
	assert.deepEqual(frame({ premoveOpen: true, changes: { clickedTile: g1 } }).setHeld, ["g1", false]);
	assert.deepEqual(frame({ premoveOpen: true, changes: { mousedownTile: g1 } }).setHeld, ["g1", true], "pressed: a drag");
	assert.deepEqual(frame({ premoveOpen: false, changes: { clickedTile: g1 } }).setHeld, [null, null]);
});

test("the held piece shows its premove squares as legal, none as captures, and the queued premove marks its two squares", () => {
	const g1 = { type: "n", color: "w", square: "g1", originX: 6, originY: 7 };
	const told = frame({ premoveOpen: true, changes: { clickedTile: g1, premove: { from: "d2", to: "d4" } } });
	assert.deepEqual([...told.highlight.legal].sort(), ["e2", "f3", "h3"]);
	assert.deepEqual(told.highlight.capture, []);
	assert.deepEqual(told.highlight.premove, ["d2", "d4"]);
});

test("with the promotion picker up nothing is held and no premove squares show", () => {
	const g1 = { type: "n", color: "w", square: "g1", originX: 6, originY: 7 };
	const told = frame({ premoveOpen: true, changes: { clickedTile: g1, currPromotion: true } });
	assert.deepEqual(told.highlight.legal, []);
	assert.deepEqual(told.setPickable, [null, "w"]);
});
