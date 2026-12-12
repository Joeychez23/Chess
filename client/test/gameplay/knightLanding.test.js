/*
 *  knightLanding.test.js  --  chess frontend tests
 *	A knight that just landed (gameplay/draw): the pieces around it are drawn again over the frame on the frame it lands & while
 *	the board still draws it from its old square, not on every frame until the move is saved
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionSource } = require("../helpers/source.js");

/** A top-level function's text in a gameplay file, from its function keyword */
const body = (file, name) => functionSource(readSrc(`js/gameplay/${file}`), name);

test("the frame a knight lands on is marked, so is one that still draws it from its old square, and every frame starts unmarked", () => {
	assert.match(body("draw/draw.slide.js", "drawKnightLayer"), /tile\.isSliding = null;\s*drawState\.knightLanded = true;/);
	assert.match(body("draw/index.js", "renderPiecesToBoard"), /drawState\.knightLanded = false;/);
	// THE BOARD HASN'T TAKEN THE MOVE YET (A REPLAY, A WATCHED GAME, A PUZZLE): THE KNIGHT STILL COMES FROM ITS OLD SQUARE, SO IT'S MARKED TOO
	assert.match(body("draw/draw.tile.js", "knight"), /if \(!tile\.isSliding && \(tile\.xDiff \|\| tile\.yDiff\)\) \{ drawState\.knightLanded = true; \}/);
});

test("a landed knight's neighbours are drawn again only on a marked frame, or the frame before while it's back on the board", () => {
	const find = body("draw/draw.slide.js", "findLandedKnight");
	assert.match(find, /\(\(tile\.isSliding && game\.knightHop == 0\) \|\| drawState\.knightLanded\)/);
	assert.doesNotMatch(find, /!tile\.isSliding/); // WHILE THE MOVE SAVED THEY WERE DRAWN TWICE ON EVERY FRAME, THEN ONCE: A BLINK
});
