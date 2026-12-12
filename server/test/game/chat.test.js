/*
 *  chat.test.js  --  chess server tests
 *	In-game chat routes (#107, #108, #109, #110, #111)
 *  Real requests through the routes & the data service: a game's chat & both chat settings, the game payload saying whether it has chat,
 *  nothing about chat for a spectator or in a PGN, and blocking a player from the friends list or from a game. Which games have chat & the
 *  chat limits (utils/games.js). The chat setting's route is in pages/settings.test.js
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, callBody: body, player, named, listen } = testServer;
const { friendGame } = require("../helpers/games.js");
const { useConfig } = require("../helpers/testKit.js");
const config = require("../../config");
const { chatAllowed, CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, QUICK_MESSAGES, REPORT_REASONS } = require("../../utils/games.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());
useConfig(config, { chatEnabled: true });

const getChat = (who, gameId) => body("GET", `/api/chess/game/${gameId}/chat`, { as: who });
const saveChat = (who, chat) => body("PUT", "/api/user/settings/chat", { as: who, body: { chat } });
const CHAT_GAME = { nameWhite: true, expectAccepted: true }; // ALICE (WHITE, NAMED) INVITES BOB, BOB ACCEPTS
const SECRETS = ['"alice"', '"bob"', "auth0|", "player_id", "@test"];

/**
 * @description Alice says something in the game over her socket
 */
async function say(who, gameId, text) {
	const tab = await listen(who, gameId);
	assert.equal((await tab.chat(gameId, text)).status, 200);
	return tab;
}

describe("a game's chat", () => {
	test("GET /api/chess/game/:gameId/chat answers the messages, mine and theirs", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		await say(alice, gameId, "Good luck");
		assert.equal((await saveChat(bob, "quick")).status, 200);
		const seen = await getChat(bob, gameId);
		assert.equal(seen.http, 200);
		assert.equal(seen.status, 200);
		assert.deepEqual(seen.messages.map(({ color, text }) => ({ color, text })), [{ color: "w", text: "Good luck" }]);
		assert.equal(typeof seen.messages[0].at, "number");
		assert.deepEqual([seen.mine, seen.theirs], ["quick", "on"]);
		assert.deepEqual([(await getChat(alice, gameId)).mine, (await getChat(alice, gameId)).theirs], ["on", "quick"]);
		for (const secret of SECRETS) { assert.ok(!JSON.stringify(seen).includes(secret), `says ${secret}`); }
	});

	test("someone not in the game is refused and the switch off answers 403 Chat is off", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		assert.equal((await getChat(player("carol"), gameId)).http, 403);
		config.chatEnabled = false;
		assert.deepEqual(await getChat(alice, gameId), { http: 403, status: 403, message: "Chat is off" });
	});

	test("the game payload says chat: true for a friend game and false for an AI game, a card game and when switched off", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).chat, true);
		const dave = player("dave");
		const ai = await call("POST", "/api/chess/game", { as: dave, body: { start_color: "w", ai_level: 3 } });
		assert.equal((await call("GET", `/api/chess/game/${ai.game_id}`, { as: dave })).chat, false);
		const erin = player("erin");
		const cards = await call("POST", "/api/chess/cards", { as: erin, body: { start_color: "w" } });
		assert.equal((await call("GET", `/api/chess/game/${cards.game_id}`, { as: erin })).chat, false);
		config.chatEnabled = false;
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).chat, false);
	});

	test("the watch payload and the PGN carry no chat", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		await say(alice, gameId, "secret words");
		const watched = await call("GET", `/api/chess/game/${gameId}/watch`, { as: player("carol") });
		assert.equal(watched.http, 200);
		assert.equal(watched.chat, false);
		assert.ok(!JSON.stringify(watched).includes("secret words"));
		const pgn = await call("GET", `/api/chess/game/${gameId}/pgn`, { as: alice });
		assert.equal(pgn.http, 200);
		assert.ok(!JSON.stringify(pgn).includes("secret words"));
		assert.ok(!JSON.stringify(await call("GET", `/api/chess/game/${gameId}`, { as: alice })).includes("secret words"));
	});
});

describe("blocking", () => {
	test("POST /api/user/friends/block tells both players' Homes and answers no id", async () => {
		const alice = player("alice");
		const bob = player("bob");
		await named(alice);
		await named(bob);
		const alices = await listen(alice);
		const bobs = await listen(bob);
		const blocked = await body("POST", "/api/user/friends/block", { as: alice, body: { username: "Bob" } });
		assert.deepEqual([blocked.http, blocked.status], [200, 200]);
		for (const secret of SECRETS) { assert.ok(!JSON.stringify(blocked).includes(secret), `says ${secret}`); }
		await alices.heard("friends");
		await bobs.heard("friends");
		assert.deepEqual((await body("GET", "/api/user/friends", { as: alice })).blocked, [{ username: "Bob" }]);
		assert.equal((await body("POST", "/api/user/friends/unblock", { as: alice, body: { username: "Bob" } })).status, 200);
		assert.deepEqual((await body("GET", "/api/user/friends", { as: alice })).blocked, []);
	});

	test("POST /api/chess/game/:gameId/block blocks the opponent", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const bobs = await listen(bob);
		const blocked = await body("POST", `/api/chess/game/${gameId}/block`, { as: alice });
		assert.deepEqual([blocked.http, blocked.status], [200, 200]);
		for (const secret of SECRETS) { assert.ok(!JSON.stringify(blocked).includes(secret), `says ${secret}`); }
		await bobs.heard("friends");
		assert.deepEqual((await body("GET", "/api/user/friends", { as: alice })).blocked, [{ username: "Bob" }]);
		assert.equal((await getChat(bob, gameId)).theirs, "off");
		assert.equal((await body("POST", `/api/chess/game/${gameId}/block`, { as: player("carol") })).http, 403);
	});

	test("the friends list and a profile carry blocked without ids", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const carol = player("carol");
		await named(alice);
		await named(bob);
		await named(carol);
		await call("POST", "/api/user/friends/block", { as: alice, body: { username: "Bob" } });
		const friends = await body("GET", "/api/user/friends", { as: alice });
		assert.deepEqual(friends.blocked, [{ username: "Bob" }]);
		const bobsProfile = await body("GET", "/api/user/profile/Bob", { as: alice });
		assert.equal(bobsProfile.blocked, true);
		assert.equal((await body("GET", "/api/user/profile/Carol", { as: alice })).blocked, false);
		for (const sent of [JSON.stringify(friends), JSON.stringify(bobsProfile)]) {
			for (const secret of SECRETS) { assert.ok(!sent.includes(secret), `says ${secret}`); }
		}
	});
});

/* ---------------------------------------------------------------- */
// Chat Rules (utils/games.js, shared with the data service)
/* ---------------------------------------------------------------- */

const friend = { white_player_id: { S: "a" }, black_player_id: { S: "b" }, state: { S: "OPEN" } };

test("chat is for open and finished friend chess games", () => {
	assert.equal(chatAllowed(friend), true);
	assert.equal(chatAllowed({ ...friend, state: { S: "CLOSED" } }), true);
	assert.equal(chatAllowed({ ...friend, state: { S: "PENDING" } }), false);
	assert.equal(chatAllowed({ ...friend, black_player_id: { S: "CHESS_AI" } }), false);
	assert.equal(chatAllowed({ ...friend, mode: { S: "cards" } }), false);
	assert.equal(chatAllowed(undefined), false);
});

test("the chat limits", () => {
	assert.deepEqual([CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES], [200, 200]);
	assert.deepEqual(QUICK_MESSAGES, ["Good luck", "Good game", "Nice move", "Thanks"]);
	assert.deepEqual(REPORT_REASONS, ["abuse", "spam", "cheating", "other"]);
});
