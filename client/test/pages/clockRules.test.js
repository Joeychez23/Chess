/*
 *  clockRules.test.js  --  chess client tests
 *	The chess clocks' text, the running side & low time (gameplay/clock/rules.js)
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const { clockText, liveClocks, isLow, stoppedClock } = require("../../src/js/gameplay/clock/rules.js");

test("clockText formats minutes, hours and tenths", () => {
	assert.equal(clockText(300000), "5:00");
	assert.equal(clockText(299001), "5:00");
	assert.equal(clockText(65000), "1:05");
	assert.equal(clockText(3900000), "1:05:00");
	assert.equal(clockText(11000), "0:11");
	assert.equal(clockText(10001), "0:11");
	assert.equal(clockText(10000), "0:10.0");
	assert.equal(clockText(9940), "0:10.0");
	assert.equal(clockText(9900), "0:09.9");
	assert.equal(clockText(1), "0:00.1");
	assert.equal(clockText(0), "0:00.0");
	assert.equal(clockText(-250), "0:00.0");
});
test("liveClocks only runs the side to move", () => {
	assert.deepEqual(liveClocks({ white_ms: 60000, black_ms: 50000, running: "b" }, 1500), { w: 60000, b: 48500 });
	assert.deepEqual(liveClocks({ white_ms: 60000, black_ms: 50000, running: null }, 1500), { w: 60000, b: 50000 });
});
test("a tab that slept for a minute lands on zero, not below", () => {
	assert.deepEqual(liveClocks({ white_ms: 8000, black_ms: 50000, running: "w" }, 60000), { w: 0, b: 50000 });
});
test("low time starts under ten seconds", () => { assert.equal(isLow(10000), false); assert.equal(isLow(9999), true); });
test("clockText shows 0:00.0 for a time that isn't a number", () => {
	for (const bad of [NaN, undefined, null, Infinity, -Infinity]) { assert.equal(clockText(bad), "0:00.0"); }
});
test("a stopped clock keeps both times where they are and runs neither", () => {
	assert.deepEqual(stoppedClock({ white_ms: 60000, black_ms: 50000, running: "b" }, 1500), { white_ms: 60000, black_ms: 48500, running: null });
	assert.deepEqual(stoppedClock({ white_ms: 60000, black_ms: 50000, running: null }, 1500), { white_ms: 60000, black_ms: 50000, running: null });
});
