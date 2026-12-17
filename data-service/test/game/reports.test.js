/*
 *  reports.test.js  --  data service tests
 *	Reports (controllers/game/game.chat.js reportGame, controllers/reportController.js, db/db.reports.js)
 *  A player reports a message or the other player: what's saved to report_db, the refusals, block: true, and GET /reports for admins only
 *
 */

require("../helpers/env.js");
const { test, before } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke } = service;
const db = require("../../db/index.js");
const games = require("../helpers/games.js");
const config = require("../../config.js");

useService();
before(() => { config.adminPlayerIds = ["carol"]; }); // AFTER useService STARTED IT

const { alice, bob, carol } = players;

const friendGame = (gameId = "game1") => games.friendGame(gameId, "alice", "bob", { names: { w: "Alice", b: "Bobby" } });
// 20 MESSAGES, WHITE ON EVEN INDEXES, at = INDEX + 1
const seed = (gameId = "game1") => poke("chess_db", gameId, { chat: { S: JSON.stringify(Array.from({ length: 20 }, (_, i) => ({ c: i % 2 ? "b" : "w", t: i + 1, m: `m${i}` }))) } });
const report = (who, body, gameId = "game1") => call("POST", `/games/${gameId}/report`, { as: who, body });
const savedReport = (key) => peek("report_db", key);

test("a message report saves the 5 messages before it, itself and the 4 after", async () => {
	await friendGame(); seed();
	const answer = await report(alice, { at: 12, reason: "abuse" }); // m11, BOB'S
	assert.equal(answer.status, 200, answer.message);
	const item = savedReport("game1#w#12");
	assert.deepEqual(JSON.parse(item.messages.S).map((message) => message.text), ["m6", "m7", "m8", "m9", "m10", "m11", "m12", "m13", "m14", "m15"]);
	assert.equal(Number(item.message_at.N), 12);
	assert.equal(item.reported_color.S, "b");
	assert.equal((await report(alice, { at: 2, reason: "spam" })).status, 200); // NEAR THE START: WHAT THERE IS
	assert.deepEqual(JSON.parse(savedReport("game1#w#2").messages.S).map((message) => message.at), [1, 2, 3, 4, 5, 6]);
});

test("a player report saves the last 10 messages", async () => {
	await friendGame(); seed();
	assert.equal((await report(bob, { reason: "cheating" })).status, 200);
	const item = savedReport("game1#b#player");
	assert.deepEqual(JSON.parse(item.messages.S).map((message) => message.text), ["m10", "m11", "m12", "m13", "m14", "m15", "m16", "m17", "m18", "m19"]);
	assert.equal(item.message_at, undefined);
	assert.equal(item.reported_color.S, "w");
});

test("a report carries both names, the game id, the reason and the note, and expires in 90 days", async () => {
	await friendGame(); seed();
	await report(alice, { at: 12, reason: "other", note: "said rude things" });
	const item = savedReport("game1#w#12");
	assert.deepEqual([item.reporter.S, item.reported.S, item.game_id.S, item.reason.S, item.note.S], ["Alice", "Bobby", "game1", "other", "said rude things"]);
	const now = Date.now();
	assert.ok(Math.abs(Number(item.created_at.N) - now) < 5000);
	assert.ok(Math.abs(Number(item.expires_at.N) - (Math.floor(now / 1000) + 90 * 24 * 60 * 60)) < 5);
});

test("the same message reported twice answers 409 Already reported", async () => {
	await friendGame(); seed();
	await report(alice, { at: 12, reason: "abuse" });
	const again = await report(alice, { at: 12, reason: "spam" });
	assert.deepEqual([again.http, again.message, again.player_id], [409, "Already reported", undefined]); // NO BLOCK ASKED
	assert.equal(savedReport("game1#w#12").reason.S, "abuse");
	await report(alice, { reason: "abuse" });
	assert.equal((await report(alice, { reason: "spam" })).http, 409);
});

test("an unknown reason, a note over 300 characters and an at that matches no message answer 400", async () => {
	await friendGame(); seed();
	for (const body of [{ reason: "rude" }, {}, { reason: "abuse", note: "x".repeat(301) }, { reason: "abuse", note: 5 }, { reason: "abuse", at: 999 }, { reason: "abuse", at: "12" }, { reason: "abuse", block: "yes" }, { reason: "abuse", player_id: "bob" }]) {
		assert.equal((await report(alice, body)).http, 400, JSON.stringify(body));
	}
	assert.equal((await report(alice, { reason: "abuse", note: "x".repeat(300) })).status, 200);
});

test("a player can't report their own message", async () => {
	await friendGame(); seed();
	assert.equal((await report(alice, { at: 11, reason: "abuse" })).http, 400); // m10, ALICE'S
	assert.equal(savedReport("game1#w#11"), undefined);
});

test("someone not in the game, and a game without chat, can't report", async () => {
	await friendGame(); seed();
	assert.equal((await report(carol, { reason: "abuse" })).http, 403);
	await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w" } });
	assert.equal((await report(alice, { reason: "abuse" }, "ai1")).http, 403);
});

test("block: true also blocks the reported player", async () => {
	await friendGame(); seed();
	const blocked = await report(alice, { at: 12, reason: "abuse", block: true });
	assert.deepEqual([blocked.status, blocked.player_id], [200, "bob"]); // FOR THE CHESS SERVER TO REDRAW BOTH HOMES
	assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
	assert.equal((await report(bob, { reason: "spam", block: false })).player_id, undefined);
	assert.deepEqual(JSON.parse(peek("user_db", "bob").friend_lists?.S || '{"blocked":[]}').blocked, []);
});

test("block: true on a report already made still blocks, then answers 409 Already reported", async () => {
	await friendGame(); seed();
	assert.equal((await report(alice, { reason: "abuse" })).status, 200);
	const again = await report(alice, { reason: "abuse", block: true });
	assert.deepEqual([again.http, again.message, again.player_id], [409, "Already reported", "bob"]);
	assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
});

test("a report saved with a block the block list refuses answers 200 and says the block wasn't made", async () => {
	await friendGame(); seed();
	service.signIn("alice");
	poke("user_db", "alice", { friend_lists: { S: JSON.stringify({ friends: [], sent: [], received: [], blocked: Array.from({ length: 50 }, (_, i) => `p${i}`) }) } });
	const sent = await report(alice, { reason: "abuse", block: true });
	assert.deepEqual([sent.http, sent.status, sent.message, sent.player_id], [200, 200, "Reported. Your block list is full", undefined]);
	assert.ok(savedReport("game1#w#player"));
	assert.ok(!JSON.parse(peek("user_db", "alice").friend_lists.S).blocked.includes("bob"));
});

test("GET /reports names every projected attribute through ExpressionAttributeNames", async (t) => {
	await friendGame(); seed();
	await report(alice, { reason: "abuse" });
	const scan = t.mock.method(DynamoDB.prototype, "scan"); // A SPY: THE REAL scan RUNS. KEYED TO db/ LISTING REPORTS: ITS ProjectionExpression
	assert.equal((await call("GET", "/reports", { as: carol })).reports.length, 1);
	const params = scan.mock.calls.at(-1).arguments[0];
	scan.mock.restore();
	const parts = params.ProjectionExpression.split(",").map((part) => part.trim());
	assert.ok(parts.every((part) => part.startsWith("#") && params.ExpressionAttributeNames[part]), params.ProjectionExpression);
});

test("GET /reports lists the newest first for an admin and answers 403 for anyone else", async () => {
	await friendGame(); seed();
	await report(alice, { at: 12, reason: "abuse" });
	await new Promise((resolve) => setTimeout(resolve, 5));
	await report(bob, { reason: "spam" });
	const listed = await call("GET", "/reports", { as: carol });
	assert.equal(listed.status, 200, listed.message);
	assert.deepEqual(listed.reports.map((item) => item.reason), ["spam", "abuse"]);
	for (const who of [alice, bob]) {
		const refusal = await call("GET", "/reports", { as: who });
		assert.equal(refusal.http, 403);
		assert.equal(refusal.reports, undefined);
	}
	assert.equal((await call("GET", "/reports", { guest: "guest1" })).http, 403);
});

test("GET /reports reads every page of the Scan and lists the newest 100 across them", async (t) => {
	const { saveReport } = require("../../db/db.reports.js");
	let clock = 1_000_000;
	t.mock.method(Date, "now", () => clock);
	for (let i = 0; i < 230; i++) {
		clock += 1000; // SAVED OLDEST FIRST: THE NEWEST SIT IN THE SCAN'S LAST PAGES
		await saveReport({ report_id: `r${i}`, game_id: "game1", reporter: "Alice", reported: "Bobby", reported_color: "b", reason: "spam", note: "", message_at: null, messages: [] });
	}
	service.scanPageSize(40);
	const scan = t.mock.method(DynamoDB.prototype, "scan"); // A SPY: THE FAKE'S scan RUNS
	const listed = await call("GET", "/reports", { as: carol });
	assert.equal(scan.mock.callCount(), 6, "230 reports in pages of 40");
	assert.equal(listed.status, 200, listed.message);
	assert.deepEqual(listed.reports.map((item) => item.report_id), Array.from({ length: 100 }, (_, i) => `r${229 - i}`));
});

test("a listed report has names and no ids", async () => {
	await friendGame(); seed();
	await report(alice, { at: 12, reason: "abuse", note: "rude" });
	const [listed] = (await call("GET", "/reports", { as: carol })).reports;
	assert.deepEqual(Object.keys(listed).sort(), ["created_at", "game_id", "message_at", "messages", "note", "reason", "report_id", "reported", "reported_color", "reporter"]);
	assert.deepEqual([listed.reporter, listed.reported, listed.message_at, listed.messages.length], ["Alice", "Bobby", 12, 10]);
	assert.deepEqual(listed.messages[5], { color: "b", at: 12, text: "m11" });
	const body = JSON.stringify(listed);
	assert.ok(!body.includes('"alice"') && !body.includes('"bob"'), body);
});
