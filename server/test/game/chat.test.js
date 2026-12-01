/*
 *  chat.test.js  --  chess server tests
 *	In-game chat routes (#107, #108, #109, #110, #111)
 *  Real requests through the routes & the data service: a game's chat & both chat settings, the game payload saying whether it has chat,
 *  nothing about chat for a spectator or in a PGN, the chat setting, and blocking a player from the friends list or from a game
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, named, listen } = testServer;
const config = require("../../config");

let server;
const chatEnabled = config.chatEnabled;
before(async () => { server = await testServer.start(); });
after(() => { config.chatEnabled = chatEnabled; testServer.reset(); server.close(); });
beforeEach(() => { testServer.reset(); config.chatEnabled = true; });

const body = async (...args) => { const { http, retry_after, ...rest } = await call(...args); return { http, ...rest }; };
const getChat = (who, gameId) => body("GET", `/api/chess/game/${gameId}/chat`, { as: who });
const saveChat = (who, chat) => body("PUT", "/api/user/settings/chat", { as: who, body: { chat } });
const savedSettings = async (who) => (await call("GET", `/api/chess/user/${who.id}`, { as: who })).settings;
const SECRETS = ['"alice"', '"bob"', "auth0|", "player_id", "@test"];

/**
 * @description Alice (white) invites Bob, Bob accepts
 * @return {[object]} game [{ gameId, alice, bob }]
 */
async function friendGame() {
	const alice = player("alice");
	const bob = player("bob");
	await named(alice);
	const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} })).status, 200);
	return { gameId: invite.game_id, alice, bob };
}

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
		const { gameId, alice, bob } = await friendGame();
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
		const { gameId, alice } = await friendGame();
		assert.equal((await getChat(player("carol"), gameId)).http, 403);
		config.chatEnabled = false;
		assert.deepEqual(await getChat(alice, gameId), { http: 403, status: 403, message: "Chat is off" });
	});

	test("the game payload says chat: true for a friend game and false for an AI game, a card game and when switched off", async () => {
		const { gameId, alice } = await friendGame();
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
		const { gameId, alice } = await friendGame();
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

describe("the chat setting", () => {
	test("PUT /api/user/settings/chat saves on, quick and off and refuses anything else with 400", async () => {
		const alice = player("alice");
		await named(alice);
		assert.equal((await savedSettings(alice)).chat, "on");
		for (const chat of ["quick", "off", "on"]) {
			assert.deepEqual(await saveChat(alice, chat), { http: 200, status: 200, settings: { chat }, message: (await saveChat(alice, chat)).message });
			assert.equal((await savedSettings(alice)).chat, chat);
		}
		for (const chat of ["loud", "", null, 1]) {
			const refused = await saveChat(alice, chat);
			assert.deepEqual([refused.http, refused.status], [400, 400], String(chat));
		}
		assert.equal((await savedSettings(alice)).chat, "on");
	});

	test("saving the default start settings keeps the saved chat setting", async () => {
		const alice = player("alice");
		await named(alice);
		assert.equal((await saveChat(alice, "off")).status, 200);
		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500, ai_color: "w", friend_color: "b", chat: "on" } });
		assert.equal(saved.status, 200);
		assert.ok(!("chat" in saved.settings));
		const settings = await savedSettings(alice);
		assert.equal(settings.chat, "off");
		assert.equal(settings.ai_level, 1500);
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
		const { gameId, alice, bob } = await friendGame();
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
