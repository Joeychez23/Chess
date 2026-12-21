/*
 *  review.test.js  --  chess server tests
 *	Game Review (server/utils/review.js)
 *  Move labels, accuracy & the saved review, from engine analyses given by hand
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { gamePositions, moveLabel, moveAccuracy, isBestMove, buildReview } = require("../../utils/review.js");

test("thresholds: 5, 10 and 15 points of win chance lost", () => {
	assert.equal(moveLabel(4.99), "");
	assert.equal(moveLabel(5), "inaccuracy");
	assert.equal(moveLabel(9.99), "inaccuracy");
	assert.equal(moveLabel(10), "mistake");
	assert.equal(moveLabel(14.99), "mistake");
	assert.equal(moveLabel(15), "blunder");
	assert.equal(moveLabel(100), "blunder");
});

test("accuracy: 100 for nothing lost, falling to 0", () => {
	assert.equal(moveAccuracy(0), 100);
	assert.ok(Math.abs(moveAccuracy(10) - 64.58) < 0.1);
	assert.ok(Math.abs(moveAccuracy(50) - 9.53) < 0.1);
	assert.equal(moveAccuracy(100), 0);
});

test("gamePositions gives one FEN per position and each move's side and squares", () => {
	const { fens, played } = gamePositions(["e4", "e5"], "");
	assert.equal(fens.length, 3);
	assert.deepEqual(played, [{ color: "w", from: "e2", to: "e4", promotion: undefined }, { color: "b", from: "e7", to: "e5", promotion: undefined }]);
	assert.throws(() => gamePositions(["e5"], ""));
});

test("buildReview labels the mover's loss from its own side", () => {
	// WHITE 50 -> 30 (LOST 20, BLUNDER), BLACK 70 -> 64 FROM ITS SIDE (LOST 6, INACCURACY)
	const analyses = [
		{ from: "e2", to: "e4", eval: 0.2, mate: null, winChance: 50 },
		{ from: "e7", to: "e5", eval: -1.5, mate: null, winChance: 30 },
		{ from: "g1", to: "f3", eval: -1, mate: null, winChance: 36 },
	];
	const review = buildReview(analyses, [{ color: "w", from: "a2", to: "a3" }, { color: "b", from: "a7", to: "a6" }]);
	assert.equal(review.version, 1);
	assert.deepEqual(review.labels, ["blunder", "inaccuracy"]);
	assert.deepEqual(review.positions[0], { eval: 0.2, mate: null, winChance: 50, best: "e2e4" });
	assert.equal(review.white.blunder, 1);
	assert.equal(review.black.inaccuracy, 1);
	assert.equal(review.white.accuracy, Math.round(moveAccuracy(20) * 10) / 10);
});

test("a move that matches the engine's is best, a gain is never a loss", () => {
	const analyses = [
		{ from: "e2", to: "e4", eval: 0.2, mate: null, winChance: 50 },
		{ from: "e7", to: "e5", eval: 0.6, mate: null, winChance: 58 },
	];
	const review = buildReview(analyses, [{ color: "w", from: "e2", to: "e4" }]);
	assert.deepEqual(review.labels, ["best"]);
	assert.equal(review.white.accuracy, 100);
	assert.equal(review.black.accuracy, null);
});

test("Black moving first from a custom position is counted as Black", () => {
	const { fens, played } = gamePositions(["e5"], "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
	assert.equal(played[0].color, "b");
	const review = buildReview(fens.map(() => ({ from: null, to: null, eval: 0, mate: null, winChance: 50 })), played);
	assert.equal(review.white.accuracy, null);
	assert.equal(review.black.accuracy, 100);
});

test("a finished last position has no best move", () => {
	const review = buildReview([
		{ from: "d8", to: "h4", eval: -100, mate: -1, winChance: 0 },
		{ from: null, to: null, eval: -100, mate: 0, winChance: 0 },
	], [{ color: "b", from: "d8", to: "h4" }]);
	assert.equal(review.positions[1].best, null);
	assert.deepEqual(review.labels, ["best"]);
});

test("gamePositions keeps the piece a pawn promoted to", () => {
	const { played } = gamePositions(["e8=N"], "8/4P3/8/8/8/8/k7/6K1 w - - 0 1");
	assert.deepEqual(played, [{ color: "w", from: "e7", to: "e8", promotion: "n" }]);
});

test("an underpromotion on the engine's squares isn't best, its promotion is", () => {
	const analyses = [
		{ from: "e7", to: "e8", promotion: "q", eval: 9, mate: null, winChance: 99 },
		{ from: null, to: null, promotion: null, eval: 9, mate: null, winChance: 99 },
	];
	assert.equal(buildReview(analyses, [{ color: "w", from: "e7", to: "e8", promotion: "q" }]).positions[0].best, "e7e8q");
	assert.deepEqual(buildReview(analyses, [{ color: "w", from: "e7", to: "e8", promotion: "q" }]).labels, ["best"]);
	assert.deepEqual(buildReview(analyses, [{ color: "w", from: "e7", to: "e8", promotion: "n" }]).labels, [""]);
});

test("a four letter best from an older saved review is matched on its squares", () => {
	assert.equal(isBestMove("e7e8", { from: "e7", to: "e8", promotion: "n" }), true);
	assert.equal(isBestMove("e2e4", { from: "e2", to: "e4" }), true);
	assert.equal(isBestMove("e7e8q", { from: "e7", to: "e8", promotion: "q" }), true);
	assert.equal(isBestMove("e7e8q", { from: "e7", to: "e8", promotion: "r" }), false);
	assert.equal(isBestMove("e7e8q", { from: "e7", to: "e8" }), false);
	assert.equal(isBestMove(null, { from: "e2", to: "e4" }), false);
});
