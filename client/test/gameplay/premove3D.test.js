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
const { frame: drawFrame } = require("../helpers/drawBoardFrame.js");

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const g1 = Object.freeze({ type: "n", color: "w", square: "g1", originX: 6, originY: 7 }); // WHITE'S KNIGHT AS A HELD TILE, SHARED: NO TEST MAY CHANGE IT

/** Draws one frame of a white player's board on black's turn & returns what the 3D board was told */
const frame = ({ premoveOpen, changes = {} }) => drawFrame({ fen: AFTER_E4, premoveOpen, changes: { opposingMove: true, reduceMotion: true, ...changes } });

const WHITE_PIECES = new Chess(AFTER_E4).board().flat().filter((p) => p && p.color === "w").map((p) => p.square);

test("on the opponent's turn the player's pieces can be picked while a premove may be queued, none otherwise", () => {
	assert.deepEqual(frame({ premoveOpen: true }).setPickable, [WHITE_PIECES, "w"]);
	assert.deepEqual(frame({ premoveOpen: false }).setPickable, [null, "w"]);
});

test("a piece held for a premove stays lifted on the opponent's turn, and is put down when no premove may be queued", () => {
	assert.deepEqual(frame({ premoveOpen: true, changes: { clickedTile: g1 } }).setHeld, ["g1", false]);
	assert.deepEqual(frame({ premoveOpen: true, changes: { mousedownTile: g1 } }).setHeld, ["g1", true], "pressed: a drag");
	assert.deepEqual(frame({ premoveOpen: false, changes: { clickedTile: g1 } }).setHeld, [null, null]);
});

test("the held piece shows its premove squares as legal, none as captures, and the queued premove marks its two squares", () => {
	const told = frame({ premoveOpen: true, changes: { clickedTile: g1, premove: { from: "d2", to: "d4" } } });
	assert.deepEqual([...told.highlight.legal].sort(), ["e2", "f3", "h3"]);
	assert.deepEqual(told.highlight.capture, []);
	assert.deepEqual(told.highlight.premove, ["d2", "d4"]);
});

test("with the promotion picker up nothing is held and no premove squares show", () => {
	const told = frame({ premoveOpen: true, changes: { clickedTile: g1, currPromotion: true } });
	assert.deepEqual(told.highlight.legal, []);
	assert.deepEqual(told.setPickable, [null, "w"]);
});
