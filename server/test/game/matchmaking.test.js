/*
 *  matchmaking.test.js  --  chess server tests
 *	The Matchmaking Queue
 *  Pairing by clock, rating window, closest rating, repeat opponents and unpairable pairs, with a fake clock
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createQueue, ratingWindow, REPEAT_WAIT_MS, MEMORY_MS } = require("../../utils/matchmaking.js");

const BLITZ = { initial: 180, increment: 2 };
const RAPID = { initial: 600, increment: 0 };

function setup() {
	const clock = { t: 0 };
	const queue = createQueue({ now: () => clock.t });
	const seek = (playerId, rating, timeControl = BLITZ, extra = {}) =>
		queue.add({ playerId, socketId: `s-${playerId}`, rating, timeControl, ...extra });
	const ids = (pairs) => pairs.map((pair) => pair.map((entry) => entry.playerId));
	return { clock, queue, seek, ids };
}

test("the rating window starts at 100 and widens by 50 every 5 s", () => {
	assert.equal(ratingWindow(0), 100);
	assert.equal(ratingWindow(4999), 100);
	assert.equal(ratingWindow(5000), 150);
	assert.equal(ratingWindow(12000), 200);
});

test("two seekers 80 apart on the same clock pair at once", () => {
	const { queue, seek, ids } = setup();
	seek("a", 1500);
	seek("b", 1580);
	assert.deepEqual(ids(queue.pairs()), [["a", "b"]]);
});

test("different clocks never pair", () => {
	const { clock, queue, seek } = setup();
	seek("a", 1500, BLITZ);
	seek("b", 1500, RAPID);
	clock.t = 60000;
	assert.deepEqual(queue.pairs(), []);
	assert.equal(queue.size(), 2);
});

test("150 apart waits: no pair at 0 s, a pair once the older has waited 5 s", () => {
	const { clock, queue, seek, ids } = setup();
	seek("a", 1500);
	clock.t = 1000;
	seek("b", 1650);
	assert.deepEqual(queue.pairs(), []);
	clock.t = 4999;
	assert.deepEqual(queue.pairs(), []);
	clock.t = 5000; // a HAS WAITED 5 s, b ONLY 4 s: THE WIDER WINDOW COUNTS
	assert.deepEqual(ids(queue.pairs()), [["a", "b"]]);
});

test("the closest rating wins over an earlier arrival", () => {
	const { clock, queue, seek, ids } = setup();
	seek("a", 1500);
	clock.t = 100;
	seek("far", 1590);
	clock.t = 200;
	seek("near", 1510);
	assert.deepEqual(ids(queue.pairs()), [["a", "near"]]);
	assert.ok(queue.has("far"));
});

test("an equal rating gap goes to the longer wait", () => {
	const { clock, queue, seek, ids } = setup();
	seek("a", 1500);
	clock.t = 100;
	seek("older", 1520);
	clock.t = 200;
	seek("newer", 1480);
	assert.deepEqual(ids(queue.pairs()), [["a", "older"]]);
});

test("a second seek from a player replaces the first and returns it", () => {
	const { queue, seek } = setup();
	assert.equal(seek("a", 1500), null);
	const first = queue.add({ playerId: "a", socketId: "s-old", rating: 1500, timeControl: BLITZ });
	assert.equal(first.socketId, "s-a");
	assert.equal(queue.size(), 1);
	assert.equal(queue.remove("a").socketId, "s-old");
	assert.equal(queue.remove("a"), null);
	assert.equal(queue.has("a"), false);
});

test("removeSocket leaves a newer seek from another socket alone", () => {
	const { queue, seek } = setup();
	seek("a", 1500);
	queue.add({ playerId: "a", socketId: "s-new", rating: 1500, timeControl: BLITZ });
	assert.equal(queue.removeSocket("s-a"), null);
	assert.ok(queue.has("a"));
	assert.equal(queue.removeSocket("s-new").playerId, "a");
	assert.equal(queue.size(), 0);
});

test("last opponents aren't paired again until both waited 20 s", () => {
	const { clock, queue, seek, ids } = setup();
	queue.played("a", "b");
	seek("a", 1500);
	clock.t = 5000;
	seek("b", 1500);
	assert.deepEqual(queue.pairs(), []);
	clock.t = REPEAT_WAIT_MS; // a WAITED 20 s, b ONLY 15 s
	assert.deepEqual(queue.pairs(), []);
	clock.t = 5000 + REPEAT_WAIT_MS;
	assert.deepEqual(ids(queue.pairs()), [["a", "b"]]);
});

test("a last opponent is skipped for another seeker in range", () => {
	const { queue, seek, ids } = setup();
	queue.played("b", "a");
	seek("a", 1500);
	seek("b", 1500);
	seek("c", 1550);
	assert.deepEqual(ids(queue.pairs()), [["a", "c"]]);
});

test("an unpairable pair is never returned", () => {
	const { clock, queue, seek } = setup();
	queue.unpairable("a", "b");
	seek("a", 1500);
	seek("b", 1500);
	clock.t = 600000;
	assert.deepEqual(queue.pairs(), []);
	assert.equal(queue.size(), 2);
});

test("a last opponent and an unpairable pair are forgotten an hour later, on a tick", () => {
	const { clock, queue, seek, ids } = setup();
	queue.played("a", "b");
	queue.unpairable("c", "d");
	clock.t = MEMORY_MS - 1;
	queue.pairs();
	assert.equal(queue.remembered(), 3);
	clock.t = MEMORY_MS;
	seek("c", 1500);
	seek("d", 1500);
	assert.deepEqual(ids(queue.pairs()), [["c", "d"]]); // A LIFTED BLOCK PAIRS AGAIN
	assert.equal(queue.remembered(), 0);
});

test("pairs() removes what it returns; a re-add keeps its since", () => {
	const { clock, queue, seek } = setup();
	seek("a", 1500);
	seek("b", 1500);
	seek("c", 1900);
	clock.t = 3000;
	const [[a]] = queue.pairs();
	assert.equal(queue.size(), 1);
	assert.equal(queue.has("a"), false);
	assert.deepEqual(queue.pairs(), []);
	queue.add(a);
	assert.equal(a.since, 0);
	clock.t = 5000; // a's OLD since GIVES IT A 150 WINDOW NOW, A FRESH ONE WOULD STILL BE AT 100
	seek("d", 1640);
	assert.equal(queue.pairs()[0][0].since, 0);
});
