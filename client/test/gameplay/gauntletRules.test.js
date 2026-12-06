// GAUNTLET RULES WITH NO DOM: RANGE LABELS & PARAMS, A CARD'S LINE, A BOX'S WORD, DAYS LEFT & UNLIMITED'S MOVE CHECK
const { test } = require("node:test");
const assert = require("node:assert/strict");
const g = require("../../src/js/gameplay/puzzle/gauntlet.js");

const t = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, name) => (vars && name in vars ? String(vars[name]) : slot));
const DAY = 24 * 60 * 60 * 1000;

test("ranges run 600 to 2800 in steps of 200, lengths 5 to 50, defaults 1400 and 10", () => {
	assert.equal(g.RANGE_MINS.length, 12);
	assert.equal(g.RANGE_MINS[0], 600);
	assert.equal(g.RANGE_MINS[11], 2800);
	assert.deepEqual(g.LENGTHS, [5, 10, 25, 50]);
	assert.equal(g.DEFAULT_MIN, 1400);
	assert.equal(g.DEFAULT_LENGTH, 10);
});

test("rangeLabel names the lowest and highest ranges in words, the rest by their ends", () => {
	assert.equal(g.rangeLabel(600, t), "Under 800");
	assert.equal(g.rangeLabel(2800, t), "2800+");
	assert.equal(g.rangeLabel(1400, t), "1400-1600");
});

test("rangeParam and readRangeParam round-trip a range and refuse anything else", () => {
	assert.equal(g.rangeParam(1400), "1400-1600");
	assert.equal(g.readRangeParam("1400-1600"), 1400);
	assert.equal(g.readRangeParam("2800-3000"), 2800);
	assert.equal(g.readRangeParam("1400-1500"), null);
	assert.equal(g.readRangeParam("1500-1700"), null);
	assert.equal(g.readRangeParam("x"), null);
	assert.equal(g.readRangeParam(null), null);
	assert.equal(g.readRangeParam("01400-1600"), null);
});

test("cardLine gives the theme's label and the range", () => {
	assert.equal(g.cardLine({ theme: "fork", min: 1400 }, t), "Fork · 1400-1600");
	assert.equal(g.cardLine({ theme: null, min: 1400 }, t), "Any theme · 1400-1600");
	assert.equal(g.cardLine({ theme: null, min: 600 }, t), "Any theme · Under 800");
});

test("boxWord names a box's result, or not played", () => {
	assert.equal(g.boxWord("solved"), "solved");
	assert.equal(g.boxWord("missed"), "missed");
	assert.equal(g.boxWord("forfeited"), "forfeited");
	assert.equal(g.boxWord(undefined), "not played");
});

test("daysLeft counts days, a part day as one, to 21 days after completion, none for a saved card", () => {
	const completedAt = 1_800_000_000_000;
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt + 4 * DAY), 17);
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt + 4 * DAY + 1000), 17); // A PART DAY COUNTS
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt + 21 * DAY - 1000), 1);
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt - DAY), 21);
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt + 21 * DAY), 0);
	assert.equal(g.daysLeft({ completedAt, saved: false }, completedAt + 30 * DAY), 0);
	assert.equal(g.daysLeft({ completedAt, saved: true }, completedAt), null);
});

test("forfeitedAt gives the first forfeited box, counted from 1", () => {
	assert.equal(g.forfeitedAt({ boxes: ["solved", "forfeited", "forfeited"] }), 2);
	assert.equal(g.forfeitedAt({ boxes: ["solved", "missed"] }), null);
});

test("practiceAnswer checks a move against the solution and gives the reply", () => {
	const solution = ["e8d7", "a2e6", "d7d8", "f7f8"];
	assert.deepEqual(g.practiceAnswer(solution, 1, { from: "a2", to: "e6" }), { status: 200, correct: true, reply: "d7d8", done: false });
	assert.deepEqual(g.practiceAnswer(solution, 3, { from: "f7", to: "f8" }), { status: 200, correct: true, reply: null, done: true });
	assert.deepEqual(g.practiceAnswer(solution, 1, { from: "a2", to: "e5" }), { status: 200, correct: false, best: "a2e6" });
});

test("practiceAnswer compares the promotion piece too", () => {
	const solution = ["a1a2", "e7e8q"];
	assert.equal(g.practiceAnswer(solution, 1, { from: "e7", to: "e8", promotion: "q" }).correct, true);
	assert.equal(g.practiceAnswer(solution, 1, { from: "e7", to: "e8", promotion: "n" }).correct, false);
	assert.equal(g.practiceAnswer(solution, 1, { from: "e7", to: "e8" }).correct, false);
});
