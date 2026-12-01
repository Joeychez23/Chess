/*
 *  chatLimits.test.js  --  chess server tests
 *	Flood limits on chat, per player & in memory: a gap between messages, a count in a window, no repeats (utils/chatLimits.js)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createChatLimits } = require("../../utils/chatLimits.js");

let t = 0;
const limits = () => { t = 0; return createChatLimits(() => t); };
const SLOW = { status: 429, message: "Slow down" };
const REPEAT = { status: 429, message: "You already said that" };

test("a second message inside a second is refused", () => {
	const chat = limits();
	assert.equal(chat.check("p1", "a"), null);
	t = 999;
	assert.deepEqual(chat.check("p1", "b"), SLOW);
	t = 1000;
	assert.equal(chat.check("p1", "b"), null);
});

test("the ninth message in 20 seconds is refused", () => {
	const chat = limits();
	for (let i = 0; i < 8; i++) { t = i * 1000; assert.equal(chat.check("p1", `m${i}`), null); }
	t = 8000;
	assert.deepEqual(chat.check("p1", "m8"), SLOW);
	t = 19999;
	assert.deepEqual(chat.check("p1", "m8"), SLOW);
	t = 20000; // THE FIRST ONE LEAVES THE WINDOW
	assert.equal(chat.check("p1", "m8"), null);
});

test("the same text within 30 seconds is refused", () => {
	const chat = limits();
	assert.equal(chat.check("p1", "gg"), null);
	t = 5000;
	assert.deepEqual(chat.check("p1", "gg"), REPEAT);
	t = 30000;
	assert.equal(chat.check("p1", "gg"), null);
});

test("a different text in between lets the earlier one through but not a repeat of the last", () => {
	const chat = limits();
	assert.equal(chat.check("p1", "a"), null);
	t = 1000;
	assert.equal(chat.check("p1", "b"), null);
	t = 2000;
	assert.equal(chat.check("p1", "a"), null);
	t = 3000;
	assert.deepEqual(chat.check("p1", "a"), REPEAT);
});

test("a refused message doesn't count", () => {
	const chat = limits();
	assert.equal(chat.check("p1", "a"), null);
	t = 500;
	assert.deepEqual(chat.check("p1", "b"), SLOW);
	t = 1000; // A SECOND AFTER "a", HALF A SECOND AFTER THE REFUSED "b"
	assert.equal(chat.check("p1", "b"), null);
	t = 2000;
	assert.deepEqual(chat.check("p1", "b"), REPEAT);
	t = 3000;
	assert.equal(chat.check("p1", "c"), null); // REFUSALS DIDN'T FILL THE WINDOW
});

test("players are limited apart", () => {
	const chat = limits();
	assert.equal(chat.check("p1", "gg"), null);
	assert.equal(chat.check("p2", "gg"), null);
	assert.deepEqual(chat.check("p1", "x"), SLOW);
});

test("old players are forgotten", () => {
	const chat = limits();
	assert.equal(chat.check("first", "hi"), null);
	t = 30000;
	for (let i = 0; i < 1001; i++) { chat.check(`p${i}`, "hi"); }
	assert.equal(chat.players.size, 1001);
	assert.equal(chat.players.has("first"), false);
});

test("players who wrote in the last 30 seconds are kept", () => {
	const chat = limits();
	assert.equal(chat.check("first", "hi"), null);
	t = 29999;
	for (let i = 0; i < 1001; i++) { chat.check(`p${i}`, "hi"); }
	assert.equal(chat.players.has("first"), true);
	assert.deepEqual(chat.check("first", "hi"), REPEAT);
});
