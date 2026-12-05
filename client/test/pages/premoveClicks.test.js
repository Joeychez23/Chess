/*
 *  premoveClicks.test.js  --  chess frontend tests
 *	Premoves on the 2D board (gameplay/premove/clicks.js): what a piece let go on another square does while a premove may be queued,
 *	when a click cancels the queued move, the held piece's premove squares & where the queued move is drawn
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { premoveDrop, clickCancels, premoveMoves, premoveTiles, promotionPick, dropPremovePicker, opponentSliding, carriedPick, clickRecaptures } = require("../../src/js/gameplay/premove/clicks.js");

const knight = { type: "n", color: "w", square: "g1" };

test("a piece let go on a square it can premove to is queued", () => {
	assert.equal(premoveDrop(knight, { from: "g1", to: "f3" }), "queue");
	assert.equal(premoveDrop({ type: "p", color: "b", square: "e7" }, { from: "e7", to: "e5" }), "queue");
});

test("a recapture onto a square the player's own piece stands on is queued", () => {
	assert.equal(premoveDrop({ type: "q", color: "w", square: "d1" }, { from: "d1", to: "d2" }), "queue");
});

test("a piece let go where its shape can't reach goes back down", () => {
	assert.equal(premoveDrop(knight, { from: "g1", to: "g3" }), "putDown");
	assert.equal(premoveDrop({ type: "p", color: "w", square: "e2" }, { from: "e2", to: "e5" }), "putDown");
	assert.equal(premoveDrop({ type: "p", color: "w", square: "e2" }, { from: "e2", to: "e1" }), "putDown");
});

test("a pawn premoved to the last rank opens the picker", () => {
	assert.equal(premoveDrop({ type: "p", color: "w", square: "a7" }, { from: "a7", to: "a8", promotion: "n" }), "picker");
	assert.equal(premoveDrop({ type: "p", color: "b", square: "b2" }, { from: "b2", to: "a1", promotion: "n" }), "picker");
	assert.equal(premoveDrop({ type: "p", color: "w", square: "a7" }, { from: "a7", to: "c8", promotion: "n" }), "putDown");
});

test("a left click cancels the queued move only with nothing in hand, off the player's pieces", () => {
	const premove = { from: "g1", to: "f3" };
	assert.equal(clickCancels({ premove, holding: false, pieceColor: undefined, playerColor: "w" }), true); // AN EMPTY SQUARE
	assert.equal(clickCancels({ premove, holding: false, pieceColor: "b", playerColor: "w" }), true); // THE OPPONENT'S PIECE
	assert.equal(clickCancels({ premove, holding: false, pieceColor: "w", playerColor: "w" }), false); // THE PLAYER'S OWN: PICKED UP
	assert.equal(clickCancels({ premove, holding: true, pieceColor: undefined, playerColor: "w" }), false); // A PIECE IN HAND
	assert.equal(clickCancels({ premove: null, holding: false, pieceColor: undefined, playerColor: "w" }), false); // NOTHING QUEUED
});

test("a held piece's premove squares are moves the move dots can draw, none marked as a capture", () => {
	const moves = premoveMoves(knight);
	assert.deepEqual(moves.map((move) => move.to).sort(), ["e2", "f3", "h3"]);
	for (const move of moves) {
		assert.equal(typeof move.san, "string");
		assert.equal(move.san.lastIndexOf("x"), -1);
	}
});

test("the queued move is drawn on its two squares from either side of the board", () => {
	assert.deepEqual(premoveTiles({ from: "g1", to: "f3" }, "w"), [{ x: 6, y: 7 }, { x: 5, y: 5 }]);
	assert.deepEqual(premoveTiles({ from: "g1", to: "f3" }, "b"), [{ x: 1, y: 0 }, { x: 2, y: 2 }]);
	assert.deepEqual(premoveTiles({ from: "a8", to: "h1" }, "w"), [{ x: 0, y: 0 }, { x: 7, y: 7 }]);
	assert.deepEqual(premoveTiles({ from: "a8", to: "h1" }, "b"), [{ x: 7, y: 7 }, { x: 0, y: 0 }]);
	assert.deepEqual(premoveTiles(null, "w"), []);
});

test("a piece picked in a premove's picker queues it while a premove may be queued, and is dropped once the opponent's move lands", () => {
	const held = { from: "a7", to: "a8" };
	assert.equal(promotionPick(held, true), "queue");
	assert.equal(promotionPick(held, false), "drop"); // THE OPPONENT'S MOVE IS LANDING: NEVER SENT AS THE PLAYER'S MOVE
});

test("a piece picked in the player's own picker sends their move", () => {
	assert.equal(promotionPick(null, false), "send");
	assert.equal(promotionPick(undefined, false), "send");
});

test("the opponent's slide starting closes a premove's picker and forgets its move, nothing queued", () => {
	const page = { currPromotion: true, premovePromotion: { from: "a7", to: "a8" }, premove: null, refresh: false };
	assert.equal(dropPremovePicker(page), true);
	assert.deepEqual(page, { currPromotion: false, premovePromotion: null, premove: null, refresh: true });
});

test("the player's own promotion picker stays open when a slide starts", () => {
	const page = { currPromotion: true, premovePromotion: null, refresh: false };
	assert.equal(dropPremovePicker(page), false);
	assert.deepEqual(page, { currPromotion: true, premovePromotion: null, refresh: false });
	const closed = { currPromotion: false, premovePromotion: null, refresh: false };
	assert.equal(dropPremovePicker(closed), false);
	assert.equal(closed.refresh, false);
});

test("the opponent is sliding only while one of their pieces slides", () => {
	assert.equal(opponentSliding([{ isSliding: true, color: "b" }, { color: "w" }], "w"), true);
	assert.equal(opponentSliding([{ isSliding: true, color: "w" }, { color: "b" }], "w"), false); // THE PLAYER'S OWN
	assert.equal(opponentSliding([{ isSliding: false, color: "b" }, { isSliding: null, color: "b" }], "w"), false);
	assert.equal(opponentSliding(undefined, "w"), false);
});

const heldTiles = [{ square: "g1", color: "w", type: "n" }, { square: "e7", color: "b", type: "p" }];
test("a piece held while the move saved is picked up again on the new board", () => {
	assert.equal(carriedPick({ tiles: heldTiles, square: "g1", playerColor: "w", canPremove: true }), heldTiles[0]);
});
test("nothing is carried when a premove can't be queued, nothing was held, or the piece isn't the player's", () => {
	assert.equal(carriedPick({ tiles: heldTiles, square: "g1", playerColor: "w", canPremove: false }), null);
	assert.equal(carriedPick({ tiles: heldTiles, square: null, playerColor: "w", canPremove: true }), null);
	assert.equal(carriedPick({ tiles: heldTiles, square: "e7", playerColor: "w", canPremove: true }), null);
	assert.equal(carriedPick({ tiles: heldTiles, square: "h3", playerColor: "w", canPremove: true }), null);
});

const queen = { type: "q", color: "w", square: "d1" };
test("clicking your own attacked piece on a premove square queues the recapture", () => {
	assert.equal(clickRecaptures({ held: queen, clicked: { color: "w", square: "d5" }, playerColor: "w", attacked: true }), true);
	assert.equal(clickRecaptures({ held: { type: "p", color: "w", square: "e4" }, clicked: { color: "w", square: "d5" }, playerColor: "w", attacked: true }), true);
});
test("clicking your own piece that isn't attacked switches the selection", () => {
	assert.equal(clickRecaptures({ held: queen, clicked: { color: "w", square: "d5" }, playerColor: "w", attacked: false }), false);
});
test("a piece the held one can't reach, the held piece itself, or no held piece switches the selection", () => {
	assert.equal(clickRecaptures({ held: { type: "n", color: "w", square: "g1" }, clicked: { color: "w", square: "g3" }, playerColor: "w", attacked: true }), false);
	assert.equal(clickRecaptures({ held: queen, clicked: { color: "w", square: "d1" }, playerColor: "w", attacked: true }), false);
	assert.equal(clickRecaptures({ held: null, clicked: { color: "w", square: "d5" }, playerColor: "w", attacked: true }), false);
});
test("a pawn's push or the king's castling step never queues a recapture, they can't capture", () => {
	assert.equal(clickRecaptures({ held: { type: "p", color: "w", square: "e4" }, clicked: { color: "w", square: "e5" }, playerColor: "w", attacked: true }), false);
	assert.equal(clickRecaptures({ held: { type: "p", color: "w", square: "e2" }, clicked: { color: "w", square: "e4" }, playerColor: "w", attacked: true }), false);
	assert.equal(clickRecaptures({ held: { type: "k", color: "w", square: "e1" }, clicked: { color: "w", square: "g1" }, playerColor: "w", attacked: true }), false);
	assert.equal(clickRecaptures({ held: { type: "k", color: "w", square: "e1" }, clicked: { color: "w", square: "f1" }, playerColor: "w", attacked: true }), true);
});
test("clicking an opponent's piece is never a recapture of your own", () => {
	assert.equal(clickRecaptures({ held: queen, clicked: { color: "b", square: "d5" }, playerColor: "w", attacked: true }), false);
});
