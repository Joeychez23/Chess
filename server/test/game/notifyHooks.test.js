/*
 *  notifyHooks.test.js  --  chess server tests
 *	Notification Hooks (#84)
 *  A saved invite, a friend move & an accepted invite call notify() after the request's work, without waiting for it.
 *  notify() is stubbed: what it does is notify.test.js's
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const notifications = require("../../utils/notify/index.js");
const { lastSeen, isOnline } = require("../../socket.js");
const { call, player, named, listen } = testServer;

let server, calls;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => {
	testServer.reset();
	calls = [];
	mock.method(notifications, "notify", async (event, details) => { calls.push({ event, details }); });
});
afterEach(() => mock.restoreAll());

const alice = player("alice");
let bob;
beforeEach(() => { bob = player("bob"); });

const invite = async (body = {}) => call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w", ...body } });
const accept = (gameId) => call("POST", `/api/chess/game/${gameId}/accept`, { as: bob, body: {} });
const move = (gameId, as, ...squares) => call("PUT", `/api/chess/game/${gameId}`, { as, body: { move: squares } });

describe("notification hooks", () => {
	test("a saved invite notifies the invited player", async () => {
		await named(alice);
		const sent = await invite();
		assert.equal(sent.status, 200);
		assert.deepEqual(calls, [{ event: "invite", details: { toPlayerId: "bob", fromPlayerId: "alice", gameId: sent.game_id, opponentName: "Alice" } }]);
	});

	test("an invite that isn't saved notifies nobody", async () => {
		const missing = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: "nobody_here" } });
		assert.equal(missing.http, 404);
		assert.deepEqual(calls, []);
	});

	test("a friend move notifies the other player; an AI move, a refused move and a move that ends the game notify nobody", async () => {
		await named(alice);
		const sent = await invite({ days_per_move: 1 });
		await accept(sent.game_id);
		calls.length = 0; // ALICE IS WHITE: THE ACCEPT TOLD HER IT'S HER MOVE

		assert.equal((await move(sent.game_id, alice, "f2", "f3")).status, 200);
		assert.equal(calls.length, 1);
		assert.equal(calls[0].event, "turn");
		const { moveDeadline, ...details } = calls[0].details;
		assert.deepEqual(details, { toPlayerId: "bob", fromPlayerId: "alice", gameId: sent.game_id, opponentName: "Alice" });
		assert.ok(Math.abs(moveDeadline - (Date.now() / 1000 + 24 * 3600)) < 60);

		calls.length = 0;
		assert.notEqual((await move(sent.game_id, alice, "e2", "e4")).http, 200); // NOT HER TURN
		assert.equal((await move(sent.game_id, bob, "e7", "e5")).status, 200);
		assert.equal(calls[0].details.toPlayerId, "alice");
		assert.equal(calls[0].details.opponentName, "Bob");
		await move(sent.game_id, alice, "g2", "g4");
		calls.length = 0;
		const mate = await move(sent.game_id, bob, "d8", "h4");
		assert.equal(mate.state, "CLOSED");
		assert.deepEqual(calls, []);

		const ai = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.equal((await move(ai.game_id, alice, "e2", "e4")).status, 200);
		assert.deepEqual(calls, []);
	});

	test("accepting an invite notifies the inviter when it's their move", async () => {
		await named(alice);
		const white = await invite({ start_color: "w" });
		await accept(white.game_id);
		assert.equal(calls.length, 2);
		assert.equal(calls[1].event, "turn");
		assert.equal(calls[1].details.toPlayerId, "alice");
		assert.equal(calls[1].details.fromPlayerId, "bob");
		assert.equal(calls[1].details.gameId, white.game_id);
		assert.equal(calls[1].details.opponentName, "Bob");
	});

	test("accepting an invite where the inviter plays black notifies nobody", async () => {
		await named(alice);
		const black = await invite({ start_color: "b" });
		calls.length = 0;
		await accept(black.game_id);
		assert.deepEqual(calls, []);
	});

	test("the move answers before a slow notification finishes, with the same body as before", async () => {
		const play = async (stub) => { // THE SAME GAME FROM A CLEAN TABLE, SO ONLY THE GAME ID DIFFERS
			testServer.reset();
			bob = player("bob");
			await named(alice);
			const sent = await invite();
			await accept(sent.game_id);
			await move(sent.game_id, alice, "e2", "e4");
			mock.method(notifications, "notify", stub);
			const answer = await move(sent.game_id, bob, "e7", "e5");
			return { ...answer, game_id: answer.game_id == sent.game_id ? "same" : answer.game_id };
		};
		const quick = await play(async () => {});
		const slow = await play(() => new Promise(() => {})); // NEVER SETTLES
		assert.equal(slow.status, 200);
		assert.deepEqual(slow, quick);
	});

	test("joining a challenge link notifies the link's maker when it's their move, never the joiner", async () => {
		await named(alice);
		await named(bob);
		const link = await call("POST", "/api/chess/challenge", { as: alice, body: { start_color: "w" } });
		calls.length = 0;
		const joined = await call("POST", `/api/chess/game/${link.game_id}/join`, { as: bob });
		assert.equal(joined.status, 200);
		assert.equal(calls.length, 1);
		assert.equal(calls[0].event, "turn");
		const { moveDeadline, ...details } = calls[0].details;
		assert.deepEqual(details, { toPlayerId: "alice", fromPlayerId: "bob", gameId: link.game_id, opponentName: "Bob" });
		assert.equal(moveDeadline, undefined); // NO DAYS PER MOVE
	});

	test("joining a challenge link whose maker plays black notifies nobody", async () => {
		await named(alice);
		await named(bob);
		const link = await call("POST", "/api/chess/challenge", { as: alice, body: { start_color: "b" } });
		calls.length = 0;
		assert.equal((await call("POST", `/api/chess/game/${link.game_id}/join`, { as: bob })).status, 200);
		assert.deepEqual(calls, []);
	});

	test("a last-seen mark older than a turn email's wait is dropped when another socket opens", async () => {
		const tab = await listen(bob);
		tab.disconnect();
		for (let i = 0; i < 50 && isOnline("bob"); i++) { await new Promise((resolve) => setTimeout(resolve, 10)); }
		assert.ok(lastSeen("bob") > 0);
		mock.timers.enable({ apis: ["Date"], now: Date.now() + notifications.TURN_EMAIL_DELAY + 1000 });
		try {
			const other = await listen(player("carol"));
			assert.equal(lastSeen("bob"), 0);
			assert.ok(lastSeen("carol") > 0);
			other.disconnect();
		} finally {
			mock.timers.reset();
		}
	});

	test("a socket opening and closing marks when the player was last seen", async () => {
		const before = Date.now();
		const tab = await listen(bob);
		const opened = lastSeen("bob");
		assert.ok(opened >= before);
		await new Promise((resolve) => setTimeout(resolve, 5));
		tab.disconnect();
		for (let i = 0; i < 50 && lastSeen("bob") == opened; i++) { await new Promise((resolve) => setTimeout(resolve, 10)); }
		assert.ok(lastSeen("bob") > opened);
		assert.equal(lastSeen("nobody"), 0);
	});
});
