/*
 *  puzzleStack.test.js  --  chess frontend tests
 *	The Puzzles box's theme & Start stack only when the rail has room under it, & stay put at the edge
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { stackFits } = require("../../src/js/pages/home/puzzleStack.js");

test("side by side, it stacks only when the room under the rail covers the extra row", () => {
	assert.equal(stackFits(56, 56, false), true);
	assert.equal(stackFits(55, 56, false), false);
	assert.equal(stackFits(-300, 56, false), false); // ONE COLUMN: THE RAIL IS UNDER THE MAIN COLUMN
});

test("stacked, it stays until the rail runs past the main column", () => {
	assert.equal(stackFits(0, 56, true), true); // JUST FITS: NO FLIP BACK
	assert.equal(stackFits(-1, 56, true), false);
});
