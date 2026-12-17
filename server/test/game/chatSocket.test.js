/*
 *  chatSocket.test.js  --  chess server tests
 *	In-game chat over Socket.IO (server/socket.js chat, #107)
 *  A player's message is cleaned, flood limited, saved through the data service & sent to the game's room only (both players' tabs,
 *  never the watch room). Anything refused is neither saved nor sent
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, listen, dataServiceWillAnswer } = testServer;
const { friendGame } = require("../helpers/games.js");
const { sleep, useConfig } = require("../helpers/testKit.js");
const config = require("../../config");

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());
useConfig(config, { chatEnabled: true });

const saved = async (who, gameId) => (await call("GET", `/api/chess/game/${gameId}/chat`, { as: who })).messages;
const chats = (tab) => tab.events.filter(({ event }) => event == "chat");

const CHAT_GAME = { nameWhite: true, expectAccepted: true }; // ALICE (WHITE, NAMED) INVITES BOB, BOB ACCEPTS

describe("chat", () => {
	test("a player's message reaches both players' sockets with their color and the time", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		const before = Date.now();
		assert.deepEqual(await alices.chat(gameId, "Good luck"), { status: 200, message: "Sent" });
		const heard = await bobs.heard("chat");
		assert.equal(heard.game_id, gameId);
		assert.equal(heard.color, "w");
		assert.equal(heard.text, "Good luck");
		assert.ok(heard.at >= before && heard.at <= Date.now());
		assert.deepEqual(await alices.heard("chat"), heard);
		assert.deepEqual(Object.keys(heard).sort(), ["at", "color", "game_id", "text"]);
		assert.deepEqual(await saved(bob, gameId), [{ color: "w", at: heard.at, text: "Good luck" }]);
	});

	test("only the message's own fields are sent, whatever else the data service answers", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		dataServiceWillAnswer(`/games/${gameId}/chat`, 200, "Sent", { chat: { color: "w", at: 1, text: "hi", player_id: "secret" } });
		assert.equal((await alices.chat(gameId, "hi")).status, 200);
		assert.deepEqual(await bobs.heard("chat"), { game_id: gameId, color: "w", at: 1, text: "hi" });
	});

	test("the sender's other tab gets it too", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const first = await listen(alice, gameId);
		const second = await listen(alice, gameId);
		await first.chat(gameId, "hello");
		assert.equal((await second.heard("chat")).text, "hello");
	});

	test("a spectator in the watch room hears nothing", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		const carols = await listen(player("carol"));
		assert.equal((await carols.watch(gameId)).status, 200);
		await alices.chat(gameId, "hello");
		await bobs.heard("chat");
		await sleep(50);
		assert.deepEqual(chats(carols), []);
	});

	test("a socket that never joined the game is refused 403", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const tab = await listen(alice);
		assert.equal((await tab.chat(gameId, "hello")).status, 403);
		assert.deepEqual(await saved(alice, gameId), []);
	});

	test("a spectator can't send", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const carols = await listen(player("carol"));
		await carols.watch(gameId);
		assert.equal((await carols.chat(gameId, "hello")).status, 403);
		assert.deepEqual(await saved(alice, gameId), []);
	});

	test("the text is cleaned before it is saved and sent", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		assert.equal((await alices.chat(gameId, "  sh1t  https://x.io ")).status, 200);
		assert.equal((await bobs.heard("chat")).text, "**** [link]");
		assert.equal((await saved(bob, gameId))[0].text, "**** [link]");
	});

	test("an empty message is refused 400 and nothing is saved", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		assert.deepEqual(await alices.chat(gameId, " ​ "), { status: 400, message: "Empty message" });
		assert.deepEqual(await alices.chat(gameId, { text: "hi" }), { status: 400, message: (await alices.chat(gameId, 42)).message });
		assert.deepEqual(await saved(alice, gameId), []);
		assert.deepEqual(chats(alices), []);
	});

	test("a second message inside a second is refused 429 and nothing is saved", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		assert.equal((await alices.chat(gameId, "one")).status, 200);
		assert.deepEqual(await alices.chat(gameId, "two"), { status: 429, message: "Slow down" });
		assert.deepEqual((await saved(alice, gameId)).map(({ text }) => text), ["one"]);
	});

	test("a refusal from the data service comes back in the ack and nothing is emitted", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		assert.equal((await call("PUT", "/api/user/settings/chat", { as: bob, body: { chat: "off" } })).status, 200);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		assert.deepEqual(await alices.chat(gameId, "hello"), { status: 403, message: "They have chat off" });
		await sleep(50);
		assert.deepEqual([chats(alices), chats(bobs)], [[], []]);
		assert.deepEqual(await saved(alice, gameId), []);
	});

	test("with chat switched off every send answers 403 Chat is off", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		config.chatEnabled = false;
		assert.deepEqual(await alices.chat(gameId, "hello"), { status: 403, message: "Chat is off" });
		config.chatEnabled = true;
		assert.deepEqual(await saved(alice, gameId), []);
	});

	test("an expired session is refused 401", async () => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		dataServiceWillAnswer(`/games/${gameId}/chat`, 401, "No player");
		assert.deepEqual(await alices.chat(gameId, "hello"), { status: 401, message: "SESSION EXPIRED" });
		assert.deepEqual(chats(alices), []);
	});

	test("an expired session is refused 401 before the data service is asked", async (t) => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		dataServiceWillAnswer(`/games/${gameId}/chat`, 200, "Sent", { chat: { color: "w", at: 1, text: "hello" } }); // ONLY ANSWERS IF THE SERVER ASKS
		const realNow = Date.now;
		const later = () => realNow() + 24 * 60 * 60 * 1000;
		t.mock.method(Date, "now", () => (new Error().stack.includes("sendChatMessage") ? later() : realNow())); // ONLY THE CHAT HANDLER'S CLOCK: THE CLIENT DROPS A SOCKET WHOSE PING LOOKS A DAY LATE
		assert.deepEqual(await alices.chat(gameId, "hello"), { status: 401, message: "SESSION EXPIRED" });
		t.mock.restoreAll();
		await sleep(50);
		assert.deepEqual(chats(alices), []);
	});

	test("a player's socket that is not in the game's room hears nothing", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		const homes = [await listen(alice), await listen(bob)]; // ONLY IN THEIR player:<id> ROOMS
		await alices.chat(gameId, "hello");
		await bobs.heard("chat");
		await sleep(50);
		assert.deepEqual(homes.map(chats), [[], []]);
	});

	test("hostile arguments are refused without throwing and the server keeps answering", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const rejections = [];
		const onRejection = (err) => rejections.push(err);
		process.on("unhandledRejection", onRejection);
		try {
			const alices = await listen(alice, gameId);
			const bobs = await listen(bob, gameId);
			const ask = (...args) => new Promise((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error("no answer")), 2000);
				alices.emit("chat", ...args, (answer) => { clearTimeout(timer); resolve(answer); });
			});
			for (const badId of [{ toString: 1 }, [gameId], 42, null, "", { id: gameId }]) {
				assert.deepEqual(await ask(badId, "hi"), { status: 400, message: "Invalid game id" }, JSON.stringify(badId));
			}
			for (const badText of [{ toString: 1 }, 42, undefined, null, ["hi"], true]) {
				assert.equal((await ask(gameId, badText)).status, 400, JSON.stringify(badText));
			}
			alices.emit("chat", { toString: 1 }, "hi"); // NO ACK
			alices.emit("chat", { toString: 1 }, "hi", "not a function");
			alices.emit("chat", { toString: 1 });
			alices.emit("chat");
			alices.emit("chat", { toString: 1 }, { toString: 1 }, "extra", () => {}, 1, 2);
			await sleep(50);
			assert.deepEqual(await alices.chat(gameId, "still here"), { status: 200, message: "Sent" });
			assert.equal((await bobs.heard("chat")).text, "still here");
			assert.deepEqual((await saved(alice, gameId)).map(({ text }) => text), ["still here"]);
			assert.deepEqual(rejections, []);
		} finally {
			process.off("unhandledRejection", onRejection);
		}
	});

	test("a data service that is down answers 503 Try again in a moment, and nothing is emitted or saved", async (t) => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		const logged = t.mock.method(console, "error", () => {});
		dataServiceWillAnswer(`/games/${gameId}/chat`, 503, "Tables not ready");
		assert.deepEqual(await alices.chat(gameId, "hello"), { status: 503, message: "Try again in a moment" });
		t.mock.restoreAll();
		assert.match(logged.mock.calls[0].arguments[0], /503 Tables not ready/);
		await sleep(50);
		assert.deepEqual([chats(alices), chats(bobs)], [[], []]);
		assert.deepEqual(await saved(alice, gameId), []);
	});

	test("an unexpected error inside the handler answers 500", async (t) => {
		const { gameId, white: alice } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		t.mock.method(console, "log", () => {});
		t.mock.method(String.prototype, "normalize", () => { throw new Error("boom"); }); // cleanChat's first step, a bug anywhere in the handler
		const answer = await alices.chat(gameId, "hello");
		t.mock.restoreAll();
		assert.deepEqual(answer, { status: 500, message: "Chat failed" });
	});

	test("a send with no ack function is ignored", async () => {
		const { gameId, white: alice, black: bob } = await friendGame(CHAT_GAME);
		const alices = await listen(alice, gameId);
		const bobs = await listen(bob, gameId);
		alices.emit("chat", gameId, "hello");
		await alices.join(gameId); // A ROUND TRIP, THE CHAT HAS BEEN SEEN
		await sleep(50);
		assert.deepEqual(chats(bobs), []);
		assert.deepEqual(await saved(alice, gameId), []);
	});
});
