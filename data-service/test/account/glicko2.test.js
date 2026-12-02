/*
 *  glicko2.test.js  --  data service tests
 *	Puzzle Rating (utils/glicko2.js)
 *  Glickman's worked example, one puzzle up or down, the RD and rating floors, and reading a user row's puzzle fields.
 *  Pure functions: no DynamoDB at all
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { rate, ratePuzzle, readPuzzleRating, puzzleSummary, START } = require("../../utils/glicko2.js");

test("Glickman's worked example", () => {
	const out = rate({ rating: 1500, rd: 200, vol: 0.06 }, [
		{ rating: 1400, rd: 30, score: 1 }, { rating: 1550, rd: 100, score: 0 }, { rating: 1700, rd: 300, score: 0 }]);
	assert.ok(Math.abs(out.rating - 1464.06) < 0.01);
	assert.ok(Math.abs(out.rd - 151.52) < 0.01);
	assert.ok(Math.abs(out.vol - 0.05999) < 0.00001);
});

test("a period with no results only grows the RD", () => {
	const out = rate({ rating: 1500, rd: 200, vol: 0.06 }, []);
	assert.equal(out.rating, 1500);
	assert.equal(out.vol, 0.06);
	assert.ok(out.rd > 200 && out.rd < 201);
});

test("a solved puzzle raises the rating, a failed one lowers it, the RD shrinks", () => {
	const up = ratePuzzle(START, { rating: 1500, rd: 80 }, true);
	const down = ratePuzzle(START, { rating: 1500, rd: 80 }, false);
	assert.ok(up.rating > 1500 && down.rating < 1500 && up.rd < 350);
	assert.ok(Number.isInteger(up.rating));
});

test("the RD never goes under 45 and the rating never under 100", () => {
	let p = START;
	for (let i = 0; i < 300; i++) { p = ratePuzzle(p, { rating: 1500, rd: 80 }, i % 2 == 0); }
	assert.ok(p.rd >= 45);
	assert.ok(ratePuzzle({ rating: 100, rd: 350, vol: 0.06 }, { rating: 600, rd: 80 }, false).rating >= 100);
});

test("a settled player against low-RD puzzles stops at RD 45", () => {
	let p = { rating: 1500, rd: 46, vol: 0.01 };
	for (let i = 0; i < 20; i++) { p = ratePuzzle(p, { rating: p.rating, rd: 45 }, i % 2 == 0); }
	assert.ok(rate(p, [{ rating: p.rating, rd: 45, score: 1 }]).rd < 45); // the unclamped RD would fall under the floor
	assert.equal(p.rd, 45);
});

test("a puzzle with a missing or non-numeric rating or RD leaves the player unchanged", () => {
	const player = { rating: 1612, rd: 90.5, vol: 0.059 };
	for (const puzzle of [{ rating: undefined, rd: 80 }, { rating: 1500, rd: NaN }, { rating: "1500", rd: 80 }, { rating: 1500, rd: Infinity }, {}]) {
		assert.deepEqual(ratePuzzle(player, puzzle, true), player);
	}
});

test("a row with no puzzle fields, or damaged ones, reads as the start", () => {
	assert.deepEqual(readPuzzleRating({}), { ...START, attempts: 0 });
	assert.deepEqual(readPuzzleRating({ puzzle_rating: { N: "abc" } }), { ...START, attempts: 0 });
	assert.deepEqual(readPuzzleRating({ puzzle_rating: { N: "1612" }, puzzle_rd: { N: "90.5" }, puzzle_vol: { N: "0.059" }, puzzle_attempts: { N: "30" } }),
		{ rating: 1612, rd: 90.5, vol: 0.059, attempts: 30 });
	assert.deepEqual(readPuzzleRating({ puzzle_rd: { N: "0" }, puzzle_vol: { N: "-0.5" } }), { ...START, attempts: 0 });
	assert.deepEqual(readPuzzleRating({ puzzle_rd: { N: "-3" }, puzzle_vol: { N: "0" } }), { ...START, attempts: 0 });
	assert.deepEqual(puzzleSummary({ rating: 1612, rd: 90, attempts: 30 }), { rating: 1612, provisional: false, attempts: 30 });
	assert.equal(puzzleSummary({ rating: 1500, rd: 111, attempts: 2 }).provisional, true);
});
