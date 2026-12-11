// THE RATING CHART'S POINTS, LABEL, SCALE, DOT, WASH & HOVER TIP (client/src/js/pages/profile/chart.js)

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chartPoints, chartLabel, chartAt, chartTicks, chartWash, chartIndex, chartTip, chartRange, chartOffset } = require("../../src/js/pages/profile/chart.js");

const points = (ratings) => ratings.map((rating, at) => ({ at, rating }));
const h = points([1500, 1520, 1480]);

test("a point sits where the line draws it", () => {
	assert.deepEqual(chartAt(h, 1, 100, 50, 0), { left: 50, top: 0 });
	assert.deepEqual(chartAt(h, 2, 100, 50, 0), { left: 100, top: 100 });
	assert.equal(chartAt(h, 3, 100, 50, 0), null);
	assert.equal(chartAt(points([1500]), 0, 100, 50, 0), null);
});

test("the dot and the line agree with padding", () => {
	const [x, y] = chartPoints(h, 600, 180).split(" ")[2].split(",").map(Number);
	const at = chartAt(h, 2, 600, 180);
	assert.ok(Math.abs(at.left - (x / 600) * 100) < 0.2);
	assert.ok(Math.abs(at.top - (y / 180) * 100) < 0.4);
});

test("ticks mark the high, the low and the start", () => {
	assert.deepEqual(chartTicks(h, 50, 0), [{ rating: 1520, top: 0 }, { rating: 1500, top: 50 }, { rating: 1480, top: 100 }]);
});

test("a start that is also the high is one tick", () => {
	assert.deepEqual(chartTicks(points([1500, 1480]), 50, 0), [{ rating: 1500, top: 0 }, { rating: 1480, top: 100 }]);
});

test("a start too close to the low or the high is left out, so labels never overlap", () => {
	assert.deepEqual(chartTicks(points([1500, 1499, 1534]), 180).map((tick) => tick.rating), [1534, 1499]);
	assert.deepEqual(chartTicks(points([1520, 1500, 1400]), 180).map((tick) => tick.rating), [1520, 1400]);
	assert.deepEqual(chartTicks(points([1460, 1500, 1400]), 180).map((tick) => tick.rating), [1500, 1460, 1400]);
});

test("a rating that never moved has one tick through the middle and no NaN", () => {
	const flat = points([1500, 1500, 1500]);
	assert.deepEqual(chartTicks(flat, 50, 0), [{ rating: 1500, top: 50 }]);
	assert.deepEqual(chartAt(flat, 2, 100, 50, 0), { left: 100, top: 50 });
	assert.ok(!JSON.stringify([chartTicks(flat, 180), chartAt(flat, 1, 600, 180)]).includes("null"));
	assert.deepEqual(chartTicks(points([1500]), 50), []);
});

test("the wash closes under the line", () => {
	assert.equal(chartWash("0,25 50,0 100,50", 100, 50), "0,50 0,25 50,0 100,50 100,50");
	assert.equal(chartWash("", 100, 50), "");
});

test("a pointer picks the nearest game", () => {
	assert.equal(chartIndex(0, 35), 0);
	assert.equal(chartIndex(1, 35), 34);
	assert.equal(chartIndex(0.5, 3), 1);
	assert.equal(chartIndex(-0.2, 3), 0);
	assert.equal(chartIndex(1.4, 3), 2);
});

test("the tip names the game", () => {
	assert.equal(chartTip(h, 0), "Start · 1500");
	assert.equal(chartTip(h, 2), "Game 2 · 1480");
});

test("a history that starts part way through a career counts its games from there", () => {
	assert.equal(chartOffset(h, 2), 0); // 3 POINTS HOLD 2 GAMES: ALL OF THEM
	assert.equal(chartOffset(points(Array(101).fill(1500)), 240), 140); // THE NEWEST 100 OF 240
	assert.equal(chartOffset(h, 1), 0); // NEVER BELOW 0
	assert.equal(chartOffset(undefined, 5), 5);
	assert.equal(chartTip(h, 0, 140), "Game 140 · 1500");
	assert.equal(chartTip(h, 2, 140), "Game 142 · 1480");
});

test("the range runs low to high", () => {
	assert.equal(chartRange(h), "1480 – 1520");
	assert.equal(chartRange([]), "");
	assert.equal(chartRange(undefined), "");
});

/* ---------------------------------------------------------------- */
// the line's points & its label
/* ---------------------------------------------------------------- */

const history = [{ at: 1, rating: 1500 }, { at: 2, rating: 1520 }, { at: 3, rating: 1480 }];

test("points spread evenly across the width, highest rating at the top", () => {
	assert.equal(chartPoints(history, 100, 50, 0), "0,25 50,0 100,50");
});

test("padding keeps the line off the edges", () => {
	assert.equal(chartPoints(history, 100, 50, 10), "10,25 50,10 90,40");
});

test("a rating that never changed draws a flat line through the middle", () => {
	assert.equal(chartPoints([{ at: 1, rating: 1500 }, { at: 2, rating: 1500 }], 100, 50, 0), "0,25 100,25");
});

test("fewer than two points draws nothing", () => {
	assert.equal(chartPoints([], 100, 50), "");
	assert.equal(chartPoints([{ at: 1, rating: 1500 }], 100, 50), "");
	assert.equal(chartPoints(undefined, 100, 50), "");
});

test("the label says where the rating started, ended and its range", () => {
	assert.equal(chartLabel(history), "Rating over 2 rated games: from 1500 to 1480, lowest 1480, highest 1520");
	assert.equal(chartLabel([{ at: 1, rating: 1500 }, { at: 2, rating: 1512 }]), "Rating over 1 rated game: from 1500 to 1512, lowest 1500, highest 1512");
	assert.equal(chartLabel([]), "No rated games yet");
	assert.equal(chartLabel(undefined), "No rated games yet");
});

test("coordinates are whole numbers", () => {
	const four = [{ at: 1, rating: 1500 }, { at: 2, rating: 1510 }, { at: 3, rating: 1505 }, { at: 4, rating: 1530 }];
	assert.equal(chartPoints(four, 100, 50, 0), "0,50 33,33 67,42 100,0");
});

test("one rated game reads as 1 rated game", () => {
	assert.equal(chartLabel([{ at: 1, rating: 1500 }, { at: 1, rating: 1520 }]), "Rating over 1 rated game: from 1500 to 1520, lowest 1500, highest 1520");
});
