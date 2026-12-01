/*
 *  notify.test.js  --  data service tests
 *	Notification Switches & Push Subscriptions (db/db.notify.js, controllers/notifyController.js)
 *  The six switches in a player's settings, their push subscriptions, and the notify target the chess server reads before it sends anything
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek, signIn } = service;
const db = require("../../db/index.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => service.reset());

const alice = player("alice");
const bob = player("bob");

const DEFAULTS = { email_turn: false, email_invite: false, email_deadline: false, push_turn: true, push_invite: true, push_deadline: true, language: "en" };
const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device${n}`, keys: { p256dh: `p256dh-${n}`, auth: `auth-${n}` } });
const target = (playerId, query = "") => call("GET", `/users/${playerId}/notify${query}`);
const subs = (playerId) => JSON.parse(peek("user_db", playerId).push_subs?.S || "[]");
const friendGame = (gameId, white, black, options = {}) => db.initializeGame(gameId, white, black, false, { names: { w: white, b: black }, start_params: { color: "w" }, inviter_id: white, ...options });

/* ---------------------------------------------------------------- */
// The target
/* ---------------------------------------------------------------- */

describe("notify target", () => {
	test("a new player's target has email off, push on, no subscriptions, not blocked, not their turn", async () => {
		signIn("alice");
		const answer = await target("alice");
		assert.equal(answer.http, 200, answer.message);
		assert.deepEqual(answer.notify, { settings: DEFAULTS, push_subs: [], blocked: false, turn: false });
	});

	test("saved switches come back merged over the defaults", async () => {
		await call("POST", "/users/me/settings", { as: alice, body: { chat: "quick" } });
		const saved = await call("POST", "/users/me/settings", { as: alice, body: { email_turn: true } });
		assert.equal(saved.http, 200, saved.message);
		assert.deepEqual((await target("alice")).notify.settings, { ...DEFAULTS, email_turn: true });
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).chat, "quick"); // THE OTHER SETTINGS STAY
		await call("POST", "/users/me/settings", { as: alice, body: { push_invite: false } });
		assert.deepEqual((await target("alice")).notify.settings, { ...DEFAULTS, email_turn: true, push_invite: false });
	});

	test("a switch that isn't a boolean is refused", async () => {
		for (const value of ["true", 1, null]) {
			const refused = await call("POST", "/users/me/settings", { as: alice, body: { push_turn: value } });
			assert.deepEqual([refused.http, refused.message], [400, "Invalid settings"], String(value));
		}
		assert.equal(peek("user_db", "alice").settings, undefined);
	});

	test("the target says blocked when either player blocked the other", async () => {
		await call("POST", "/users/me/username", { as: alice, body: { username: "Alice" } });
		await call("POST", "/users/me/username", { as: bob, body: { username: "Bobby" } });
		assert.equal((await target("alice", "?from=bob")).notify.blocked, false);
		await call("POST", "/users/me/friends/block", { as: alice, body: { username: "Bobby" } });
		assert.equal((await target("alice", "?from=bob")).notify.blocked, true);
		assert.equal((await target("bob", "?from=alice")).notify.blocked, true);
		assert.equal((await target("alice")).notify.blocked, false); // NO from
		await call("POST", "/users/me/friends/unblock", { as: alice, body: { username: "Bobby" } });
		await call("POST", "/users/me/friends/block", { as: bob, body: { username: "Alice" } });
		assert.equal((await target("alice", "?from=bob")).notify.blocked, true);
		assert.equal((await target("bob", "?from=alice")).notify.blocked, true);
	});

	test("turn is true only for an open friend chess game on that player's move", async () => {
		signIn("alice"); signIn("bob"); signIn("carol");
		await friendGame("game1", "alice", "bob");
		assert.equal((await target("alice", "?game=game1")).notify.turn, true); // WHITE TO MOVE
		assert.equal((await target("bob", "?game=game1")).notify.turn, false); // THE OPPONENT'S MOVE
		assert.equal((await target("carol", "?game=game1")).notify.turn, false); // NOT IN IT
		assert.equal((await target("alice")).notify.turn, false); // NO GAME GIVEN
		assert.equal((await target("alice", "?game=nogame")).notify.turn, false);
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		assert.equal((await target("bob", "?game=game1")).notify.turn, true);
		assert.equal((await target("alice", "?game=game1")).notify.turn, false);
		await call("POST", "/games/game1/forfeit", { as: alice });
		assert.equal((await target("bob", "?game=game1")).notify.turn, false); // CLOSED
		await friendGame("invite1", "alice", "bob", { pending: true });
		assert.equal((await target("alice", "?game=invite1")).notify.turn, false); // PENDING
		await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w" } });
		assert.equal((await target("alice", "?game=ai1")).notify.turn, false); // AI
		await db.initializeGame("cards1", "alice", "bob", false, { start_params: { color: "w" }, cards: { state: "{}", fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" } });
		assert.equal((await target("alice", "?game=cards1")).notify.turn, false); // CARDS
	});

	test("the notify target carries the player's language, English when unset or unlisted", async () => {
		signIn("alice");
		assert.equal((await target("alice")).notify.settings.language, "en");
		await call("POST", "/users/me/settings", { as: alice, body: { language: "es" } });
		assert.equal((await target("alice")).notify.settings.language, "es");
		require("../helpers/fakeDynamo.js").poke("user_db", "alice", { settings: { S: JSON.stringify({ language: "fr" }) } });
		assert.equal((await target("alice")).notify.settings.language, "en");
	});

	test("a target for a player with no row is 404", async () => {
		const answer = await target("nobody");
		assert.equal(answer.http, 404);
		assert.equal(answer.notify, undefined);
	});

	test("the target routes refuse a request that carries a player", async () => {
		signIn("bob");
		const answer = await call("GET", "/users/bob/notify", { as: alice });
		assert.equal(answer.http, 403);
		assert.equal(answer.notify, undefined);
		assert.equal((await call("POST", "/users/bob/notify/unsubscribe", { as: alice })).http, 403);
		assert.equal((await call("POST", "/users/bob/push/remove", { as: alice, body: { endpoints: [] } })).http, 403);
	});
});

/* ---------------------------------------------------------------- */
// Subscriptions
/* ---------------------------------------------------------------- */

describe("push subscriptions", () => {
	test("saving a subscription twice keeps one", async () => {
		assert.equal((await call("POST", "/users/me/push", { as: alice, body: sub(1) })).http, 200);
		const again = { ...sub(1), keys: { p256dh: "new-p256dh", auth: "new-auth" } };
		assert.equal((await call("POST", "/users/me/push", { as: alice, body: again })).http, 200);
		assert.deepEqual(subs("alice"), [again]);
		assert.deepEqual((await target("alice")).notify.push_subs, [again]);
	});

	test("a stored list with broken entries doesn't stop the next save", async () => {
		assert.equal((await call("POST", "/users/me/push", { as: alice, body: sub(1) })).http, 200);
		require("../helpers/fakeDynamo.js").poke("user_db", "alice", { push_subs: { S: JSON.stringify([null, "x", { endpoint: 5 }, sub(1)]) } });
		assert.equal((await call("POST", "/users/me/push", { as: alice, body: sub(2) })).http, 200);
		assert.deepEqual(subs("alice"), [sub(1), sub(2)]);
	});

	test("the sixth subscription drops the oldest", async () => {
		for (let n = 1; n <= 6; n++) { await call("POST", "/users/me/push", { as: alice, body: sub(n) }); }
		assert.deepEqual(subs("alice"), [2, 3, 4, 5, 6].map(sub));
	});

	test("a subscription that isn't strings is refused and not saved", async () => {
		for (const body of [{ endpoint: 5, keys: sub(1).keys }, { endpoint: sub(1).endpoint }, { endpoint: sub(1).endpoint, keys: { p256dh: 1, auth: "a" } }, { ...sub(1), extra: true }]) {
			assert.equal((await call("POST", "/users/me/push", { as: alice, body })).http, 400, JSON.stringify(body));
		}
		assert.deepEqual(subs("alice"), []);
	});

	test("a player removes their own subscription; removing one that isn't there still answers 200", async () => {
		await call("POST", "/users/me/push", { as: alice, body: sub(1) });
		await call("POST", "/users/me/push", { as: alice, body: sub(2) });
		assert.equal((await call("POST", "/users/me/push/remove", { as: alice, body: { endpoint: sub(1).endpoint } })).http, 200);
		assert.deepEqual(subs("alice"), [sub(2)]);
		assert.equal((await call("POST", "/users/me/push/remove", { as: alice, body: { endpoint: sub(1).endpoint } })).http, 200);
		assert.deepEqual(subs("alice"), [sub(2)]);
	});

	test("gone endpoints are removed for the named player only", async () => {
		for (const who of [alice, bob]) {
			await call("POST", "/users/me/push", { as: who, body: sub(1) });
			await call("POST", "/users/me/push", { as: who, body: sub(2) });
		}
		const removed = await call("POST", "/users/alice/push/remove", { body: { endpoints: [sub(1).endpoint, "https://fcm.googleapis.com/fcm/send/gone"] } });
		assert.equal(removed.http, 200, removed.message);
		assert.deepEqual(subs("alice"), [sub(2)]);
		assert.deepEqual(subs("bob"), [sub(1), sub(2)]);
		assert.equal((await call("POST", "/users/nobody/push/remove", { body: { endpoints: [sub(1).endpoint] } })).http, 200);
		assert.equal(peek("user_db", "nobody"), undefined); // NO ROW IS MADE
		assert.equal((await call("POST", "/users/alice/push/remove", { body: { endpoints: "x" } })).http, 400);
	});

	test("the push routes need a signed-in player", async () => {
		assert.equal((await call("POST", "/users/me/push", { body: sub(1) })).http, 401);
		assert.equal((await call("POST", "/users/me/push/remove", { body: { endpoint: sub(1).endpoint } })).http, 401);
	});

	test("two subscriptions saved at the same instant are both kept", async () => {
		signIn("alice");
		const saves = await Promise.all([db.savePushSub("alice", sub(1)), db.savePushSub("alice", sub(2))]); // BOTH READ THE ROW BEFORE EITHER WRITES
		assert.deepEqual(saves.map((saved) => saved.status), [200, 200]);
		assert.deepEqual(subs("alice").map((saved) => saved.endpoint).sort(), [sub(1).endpoint, sub(2).endpoint]);
	});

	test("a saved endpoint reads as saved and any other as not", async () => {
		await call("POST", "/users/me/push", { as: alice, body: sub(1) });
		const saved = await call("POST", "/users/me/push/check", { as: alice, body: { endpoint: sub(1).endpoint } });
		assert.deepEqual([saved.http, saved.saved], [200, true], saved.message);
		assert.equal((await call("POST", "/users/me/push/check", { as: alice, body: { endpoint: sub(2).endpoint } })).saved, false);
		assert.equal((await call("POST", "/users/me/push/check", { as: bob, body: { endpoint: sub(1).endpoint } })).saved, false); // ANOTHER PLAYER'S DEVICE
		assert.equal((await call("POST", "/users/me/push/check", { as: alice, body: {} })).http, 400);
		assert.equal((await call("POST", "/users/me/push/check", { body: { endpoint: sub(1).endpoint } })).http, 401);
	});

	test("the player's own row never answers with their subscriptions", async () => {
		await call("POST", "/users/me/push", { as: alice, body: sub(1) });
		const me = await call("GET", "/users/me", { as: alice });
		assert.equal(me.http, 200);
		assert.equal(me.user_data.push_subs, undefined);
	});
});

/* ---------------------------------------------------------------- */
// Unsubscribe
/* ---------------------------------------------------------------- */

describe("unsubscribe", () => {
	test("unsubscribe turns the three email switches off and leaves push alone", async () => {
		await call("POST", "/users/me/settings", { as: alice, body: { email_turn: true, email_invite: true, email_deadline: true, push_turn: false, chat: "off" } });
		const answer = await call("POST", "/users/alice/notify/unsubscribe");
		assert.equal(answer.http, 200, answer.message);
		assert.equal(answer.user_data, undefined); // NOTHING OF THE ROW GOES BACK
		assert.deepEqual((await target("alice")).notify.settings, { ...DEFAULTS, push_turn: false });
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).chat, "off");
	});

	test("an unsubscribe that can't be saved says so", async () => {
		signIn("alice");
		const dbUsers = require("../../db/db.users.js");
		const real = dbUsers.updateUserSettings;
		dbUsers.updateUserSettings = async () => ({ status: 500, message: "Settings changed too often" });
		try {
			const answer = await call("POST", "/users/alice/notify/unsubscribe");
			assert.deepEqual([answer.http, answer.message], [500, "Settings changed too often"]);
		} finally { dbUsers.updateUserSettings = real; }
	});

	test("unsubscribe for a player with no row is 404 and makes no row", async () => {
		assert.equal((await call("POST", "/users/nobody/notify/unsubscribe")).http, 404);
		assert.equal(peek("user_db", "nobody"), undefined);
	});
});
