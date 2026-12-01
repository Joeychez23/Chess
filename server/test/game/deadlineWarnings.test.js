/*
 *  deadlineWarnings.test.js  --  chess server tests
 *	Deadline Warnings (#121)
 *  Every 10 minutes the server claims the due deadline warnings from the data service & notifies the side to move in each game, once
 *
 */

require("../helpers/env.js");
const { test, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { startDeadlineWarnings, pollDeadlines, POLL_EVERY } = require("../../utils/notify/deadlines.js");

const START = 1_700_000_000_000;
const due = (gameId) => ({ game_id: gameId, player_id: "bob", opponent_id: "alice", opponent_name: "Alice", move_deadline: START / 1000 + 3600 });

/**
 * @description Lets the poll's promises settle (setImmediate isn't mocked)
 */
async function settle() {
	for (let i = 0; i < 20; i++) { await new Promise((resolve) => setImmediate(resolve)); }
}

let timer;
beforeEach(() => { mock.timers.enable({ apis: ["setInterval", "Date"], now: START }); });
afterEach(() => { clearInterval(timer); mock.timers.reset(); mock.restoreAll(); });

test("the deadline poll claims with the current time and notifies each game once", async () => {
	const claims = [];
	const notified = [];
	const answers = [{ status: 200, games: [due("g1"), due("g2")] }, { status: 200, games: [] }];
	timer = startDeadlineWarnings({
		claimDueWarnings: async (now) => { claims.push(now); return answers.shift() || { status: 200, games: [] }; },
		notify: async (event, details) => { notified.push({ event, details }); },
	});
	await settle();
	assert.deepEqual(claims, [START / 1000]); // EPOCH SECONDS, AT ONCE ON START
	assert.deepEqual(notified, [
		{ event: "deadline", details: { toPlayerId: "bob", fromPlayerId: "alice", gameId: "g1", opponentName: "Alice", moveDeadline: START / 1000 + 3600 } },
		{ event: "deadline", details: { toPlayerId: "bob", fromPlayerId: "alice", gameId: "g2", opponentName: "Alice", moveDeadline: START / 1000 + 3600 } },
	]);

	mock.timers.tick(POLL_EVERY);
	await settle();
	assert.deepEqual(claims, [START / 1000, START / 1000 + POLL_EVERY / 1000]);
	assert.equal(notified.length, 2); // THE SECOND CLAIM HANDED OUT NOTHING NEW
});

test("the deadline poll survives a failed claim and runs again", async () => {
	mock.method(console, "log", () => {});
	let claims = 0;
	const notified = [];
	timer = startDeadlineWarnings({
		claimDueWarnings: async () => { claims++; if (claims == 1) { throw new Error("data service down"); } return { status: 200, games: [due("g1")] }; },
		notify: async (event, details) => { notified.push(details.gameId); },
	});
	await settle();
	assert.equal(claims, 1);
	mock.timers.tick(POLL_EVERY);
	await settle();
	assert.equal(claims, 2);
	assert.deepEqual(notified, ["g1"]);
});

test("a full page of claims asks again until the list is empty", async () => {
	const pages = [Array.from({ length: 25 }, (_, i) => due(`a${i}`)), [due("b0")]];
	const notified = [];
	await pollDeadlines({
		claimDueWarnings: async () => ({ status: 200, games: pages.shift() || [] }),
		notify: async (event, details) => { notified.push(details.gameId); },
	});
	assert.equal(notified.length, 26);
});

test("the poll waits for a page's notifications before it claims the next page", async () => {
	const pages = [Array.from({ length: 25 }, (_, i) => due(`a${i}`)), [due("b0")]];
	let claims = 0, release;
	const held = new Promise((resolve) => { release = resolve; });
	const poll = pollDeadlines({
		claimDueWarnings: async () => { claims++; return { status: 200, games: pages.shift() || [] }; },
		notify: () => held,
	});
	await settle();
	assert.equal(claims, 1); // 25 NOTIFIES STILL GOING
	release();
	await poll;
	assert.equal(claims, 2);
});

test("a refused claim notifies nobody", async () => {
	const notified = [];
	await pollDeadlines({ claimDueWarnings: async () => ({ status: 500, message: "Server error" }), notify: async () => { notified.push(1); } });
	assert.equal(notified.length, 0);
});
