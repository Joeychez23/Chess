/*
 *  explorerPage.test.js  --  chess frontend tests
 *	Opening Explorer on a Page: when the analysis board's line is still the same line
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sameLine, createLineToken } = require("../../src/js/gameplay/explorer/page.js");

const line = (...fens) => fens.map((fen) => ({ fen }));

test("a line with moves added at the end, or stepped through, is the same line", () => {
	assert.equal(sameLine(line("a", "b"), line("a", "b", "c")), true);
	assert.equal(sameLine(line("a", "b", "c"), line("a", "b", "c")), true);
	assert.equal(sameLine(line("a", "b", "c"), line("a", "b")), true);
});

test("a new move in the middle, another start or no line before is a new line", () => {
	assert.equal(sameLine(line("a", "b", "c"), line("a", "x")), false);
	assert.equal(sameLine(line("a", "b"), line("z", "b")), false);
	assert.equal(sameLine(null, line("a")), false);
});

test("the line token changes only on a new line, compared with the last line seen", () => {
	const tokenFor = createLineToken();
	const main = line("s", "a1", "a2", "a3", "a4");
	const first = tokenFor(line("s"));
	assert.equal(tokenFor(main), first); // MOVES ADDED AT THE END
	assert.equal(tokenFor(main), first); // STEPPED BACK TO a1: THE BOARD KEEPS THE LINE, ONLY ITS INDEX MOVES
	const branch = line("s", "a1", "b2", "b3", "b4", "b5", "b6");
	const second = tokenFor(branch); // A NEW MOVE AFTER a1: THE OLD LINE'S "No games" FROM a4 MUST GO
	assert.notEqual(second, first);
	assert.equal(tokenFor(branch.slice(0, 3)), second);
	assert.notEqual(tokenFor(main), second); // BACK ON THE MAIN LINE IS A NEW LINE AGAIN
});
