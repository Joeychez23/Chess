// THE REVIEW SCREEN'S VIEW HELPERS (client/src/js/gameplay/review/view.js): THE WIN CHANCE GRAPH, A CLICK ON IT, THE MOVE LABELS,
// THE SUMMARY TABLE & THE BEST MOVE ARROW

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { graphPoints, plyAtX, labelMark, labelName, summaryRows, arrowFor } = require("../../src/js/gameplay/review/view.js");

test("graphPoints spreads the positions and puts White winning at the top", () => {
	assert.equal(graphPoints([{ winChance: 50 }, { winChance: 100 }, { winChance: 0 }], 200, 100), "0,50 100,0 200,100");
	assert.equal(graphPoints([{ winChance: 50 }], 200, 100), "0,50");
});
test("graphPoints rounds to one decimal and gives nothing for no positions", () => {
	assert.equal(graphPoints([{ winChance: 33.333 }, { winChance: 0 }, { winChance: 0 }, { winChance: 0 }], 100, 10), "0,6.7 33.3,10 66.7,10 100,10");
	assert.equal(graphPoints([], 200, 100), "");
});
test("plyAtX picks the nearest position and stays in range", () => {
	assert.equal(plyAtX(0, 200, 3), 0);
	assert.equal(plyAtX(140, 200, 3), 1);
	assert.equal(plyAtX(160, 200, 3), 2);
	assert.equal(plyAtX(-5, 200, 3), 0);
	assert.equal(plyAtX(999, 200, 3), 2);
	assert.equal(plyAtX(50, 200, 1), 0);
});
test("plyAtX gives the first position for an empty graph or one with no width", () => {
	assert.equal(plyAtX(50, 0, 3), 0);
	assert.equal(plyAtX(50, 200, 0), 0);
});
test("marks and names", () => {
	assert.deepEqual(["blunder", "mistake", "inaccuracy", "best", ""].map(labelMark), ["??", "?", "?!", "", ""]);
	assert.deepEqual(["blunder", "mistake", "inaccuracy", "best", ""].map(labelName), ["Blunder", "Mistake", "Inaccuracy", "Best move", ""]);
});
test("summaryRows shows a dash for a side with no moves", () => {
	const rows = summaryRows({ white: { accuracy: 87.5, inaccuracy: 1, mistake: 0, blunder: 2 }, black: { accuracy: null, inaccuracy: 0, mistake: 0, blunder: 0 } });
	assert.deepEqual(rows[0], { name: "Accuracy", white: "87.5%", black: "–" });
	assert.deepEqual(rows[3], { name: "Blunders", white: 2, black: 0 });
});
test("summaryRows lists accuracy, inaccuracies, mistakes and blunders in order", () => {
	const rows = summaryRows({ white: { accuracy: 0, inaccuracy: 1, mistake: 2, blunder: 3 }, black: { accuracy: 100, inaccuracy: 4, mistake: 5, blunder: 6 } });
	assert.deepEqual(rows, [
		{ name: "Accuracy", white: "0%", black: "100%" },
		{ name: "Inaccuracies", white: 1, black: 4 },
		{ name: "Mistakes", white: 2, black: 5 },
		{ name: "Blunders", white: 3, black: 6 },
	]);
});
test("arrowFor reads the squares and ignores the promotion letter", () => {
	assert.deepEqual(arrowFor({ best: "e7e8q" }), ["e7", "e8"]);
	assert.deepEqual(arrowFor({ best: "g1f3" }), ["g1", "f3"]);
	assert.equal(arrowFor({ best: null }), null);
});
