/*
 *  chat.test.js  --  data service tests
 *	Chat (controllers/game/game.chat.js, db/db.chat.js)
 *  The two players of a friend game chat on its item: who may send, the chat settings, blocks, the caps, a block from the game,
 *  and Delete my data taking a player's messages out of their finished games
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek } = service;
const fakeDynamo = require("../helpers/fakeDynamo.js");
const db = require("../../db/index.js");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => service.reset());

const alice = player("alice");
const bob = player("bob");
const mallory = player("mallory");

const friendGame = (gameId, pending) => db.initializeGame(gameId, "alice", "bob", false, { names: { w: "Alice", b: "Bobby" }, pending, start_params: { color: "w" }, inviter_id: "alice" });
const send = (who, text, gameId = "game1") => call("POST", `/games/${gameId}/chat`, { as: who, body: { text } });
const read = (who, gameId = "game1") => call("GET", `/games/${gameId}/chat`, { as: who });
const setChat = (who, chat) => call("POST", "/users/me/settings", { as: who, body: { chat } });
const stored = (gameId = "game1") => JSON.parse(peek("chess_db", gameId).chat?.S || "[]");
const seed = (count, gameId = "game1") => fakeDynamo.poke("chess_db", gameId, { chat: { S: JSON.stringify(Array.from({ length: count }, (_, i) => ({ c: i % 2 ? "b" : "w", t: i + 1, m: `m${i}` }))) } });

test("a player's message is saved with their color and the time, and read back by both", async () => {
	await friendGame("game1");
	const sent = await send(bob, "hello");
	assert.equal(sent.status, 200, sent.message);
	assert.equal(sent.chat.color, "b");
	assert.equal(sent.chat.text, "hello");
	assert.ok(Math.abs(sent.chat.at - Date.now()) < 5000);
	assert.deepEqual(stored(), [{ c: "b", t: sent.chat.at, m: "hello" }]);
	for (const who of [alice, bob]) { assert.deepEqual((await read(who)).messages, [sent.chat]); }
});

test("the 201st message drops the oldest", async () => {
	await friendGame("game1");
	seed(200);
	assert.equal((await send(alice, "one more")).status, 200);
	const messages = (await read(alice)).messages;
	assert.equal(messages.length, 200);
	assert.equal(messages[0].text, "m1");
	assert.equal(messages[199].text, "one more");
});

// HOLDS EVERY getItem 5 MS, SO TWO REQUESTS SENT TOGETHER BOTH READ THE GAME BEFORE EITHER SAVES
function slowReads() {
	const getItem = DynamoDB.prototype.getItem;
	DynamoDB.prototype.getItem = async function (params) {
		const item = await getItem.call(this, params);
		await new Promise((resolve) => setTimeout(resolve, 5));
		return item;
	};
	return () => { DynamoDB.prototype.getItem = getItem; };
}

// RUNS write(params) ONCE, JUST BEFORE THE FIRST CHAT SAVE (AFTER ITS READ)
function beforeFirstChatSave(write) {
	const updateItem = DynamoDB.prototype.updateItem;
	let done = false;
	DynamoDB.prototype.updateItem = async function (params) {
		if (!done && params.UpdateExpression == "SET chat = :chat") { done = true; write(params); }
		return updateItem.call(this, params);
	};
	return () => { DynamoDB.prototype.updateItem = updateItem; };
}

test("two messages posted at once are both saved", async () => {
	await friendGame("game1");
	const restore = slowReads();
	try {
		const [a, b] = await Promise.all([send(alice, "hi"), send(bob, "hey")]);
		assert.deepEqual([a.status, b.status], [200, 200]);
	} finally { restore(); }
	assert.deepEqual(stored().map((message) => message.m).sort(), ["hey", "hi"]);
});

test("six messages posted at once are each saved or answered 500, none lost silently", async () => {
	await friendGame("game1");
	const restore = slowReads();
	let answers;
	try {
		answers = await Promise.all(["a", "b", "c", "d", "e", "f"].map((text, i) => send(i % 2 ? bob : alice, text)));
	} finally { restore(); }
	const saved = answers.filter((answer) => answer.status == 200).map((answer) => answer.chat.text);
	assert.ok(answers.every((answer) => answer.status == 200 || answer.http == 500));
	assert.deepEqual(stored().map((message) => message.m).sort(), saved.sort());
});

test("a message and a move saved between a read and its save are both kept", async () => {
	await friendGame("game1");
	await send(alice, "hi");
	const restore = beforeFirstChatSave(() => fakeDynamo.poke("chess_db", "game1", {
		chat: { S: JSON.stringify([...stored(), { c: "w", t: 1, m: "meanwhile" }]) },
		moves: { S: JSON.stringify([{ from: "e2", to: "e4" }]) }
	}));
	try {
		assert.equal((await send(bob, "nice")).status, 200);
	} finally { restore(); }
	assert.deepEqual(stored().map((message) => message.m), ["hi", "meanwhile", "nice"]);
	assert.equal(JSON.parse(peek("chess_db", "game1").moves.S).length, 1);
});

test("text that is not a string, empty or over 200 characters answers 400", async () => {
	await friendGame("game1");
	for (const text of [42, null, "", "   ", "a".repeat(201), ["hi"]]) {
		assert.equal((await send(alice, text)).http, 400, JSON.stringify(text));
	}
	assert.equal((await send(alice, "😀".repeat(200))).status, 200); // CHARACTERS, NOT UTF-16 UNITS
	assert.equal((await call("POST", "/games/game1/chat", { as: alice, body: { text: "hi", color: "b" } })).http, 400); // onlyFields
	assert.equal(stored().length, 1);
});

test("someone who is not in the game answers 403 and reads nothing", async () => {
	await friendGame("game1");
	await send(alice, "secret");
	const reading = await read(mallory);
	assert.equal(reading.http, 403);
	assert.equal(reading.messages, undefined);
	assert.equal((await send(mallory, "hi")).http, 403);
	assert.equal((await call("GET", "/games/game1/chat", { guest: "game1" })).http, 403);
	assert.equal((await read(alice, "nope")).http, 404);
	assert.equal(stored().length, 1);
});

test("an AI game, a card game and a pending invite answer 403", async () => {
	await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w" } });
	await friendGame("cards1");
	fakeDynamo.poke("chess_db", "cards1", { mode: { S: "cards" } });
	await friendGame("invite1", true);
	for (const gameId of ["ai1", "cards1", "invite1"]) {
		assert.equal((await send(alice, "hi", gameId)).http, 403, gameId);
		assert.equal((await read(alice, gameId)).http, 403, gameId);
		assert.equal(peek("chess_db", gameId).chat, undefined);
	}
});

test("a finished friend game still takes messages", async () => {
	await friendGame("game1");
	await call("POST", "/games/game1/forfeit", { as: alice });
	assert.equal(peek("chess_db", "game1").state.S, "CLOSED");
	assert.equal((await send(bob, "Good game")).status, 200);
});

test("chat off on either side refuses free text and quick messages", async () => {
	await friendGame("game1");
	await setChat(alice, "off");
	for (const text of ["hi", "Good game"]) {
		const mine = await send(alice, text);
		assert.deepEqual([mine.http, mine.message], [403, "Your chat is off"]);
		const theirs = await send(bob, text);
		assert.deepEqual([theirs.http, theirs.message], [403, "They have chat off"]);
	}
	assert.equal(peek("chess_db", "game1").chat, undefined);
});

test("quick-only on either side refuses free text and takes Good game", async () => {
	await friendGame("game1");
	await setChat(bob, "quick");
	const mine = await send(bob, "hi");
	assert.deepEqual([mine.http, mine.message], [403, "Your chat is set to quick messages"]);
	const theirs = await send(alice, "hi");
	assert.deepEqual([theirs.http, theirs.message], [403, "They only take quick messages"]);
	assert.equal((await send(alice, "Good game")).status, 200);
	assert.equal((await send(bob, "Thanks")).status, 200);
	assert.equal((await send(bob, "good game")).http, 403); // ONLY AN EXACT QUICK MESSAGE
});

test("a block either way refuses with They have chat off, and GET reads theirs as off", async () => {
	await call("POST", "/users/me/username", { as: alice, body: { username: "Alice" } });
	await call("POST", "/users/me/username", { as: bob, body: { username: "Bobby" } });
	await friendGame("game1");
	assert.equal((await send(alice, "hi")).status, 200);
	await call("POST", "/users/me/friends/block", { as: bob, body: { username: "Alice" } }); // MID-GAME
	for (const who of [alice, bob]) {
		const refusal = await send(who, "Good game");
		assert.deepEqual([refusal.http, refusal.message], [403, "They have chat off"]);
		assert.equal((await read(who)).theirs, "off");
	}
	assert.equal(stored().length, 1);
});

test("GET /games/:gameId/chat answers mine and theirs from the two settings", async () => {
	await friendGame("game1");
	assert.deepEqual(await read(alice).then(({ mine, theirs }) => [mine, theirs]), ["on", "on"]);
	await setChat(alice, "quick");
	await setChat(bob, "off");
	assert.deepEqual(await read(alice).then(({ mine, theirs }) => [mine, theirs]), ["quick", "off"]);
	assert.deepEqual(await read(bob).then(({ mine, theirs }) => [mine, theirs]), ["off", "quick"]);
});

test("no chat answer carries a player id", async () => {
	await friendGame("game1");
	const answers = [await send(alice, "hi"), await read(alice), await read(bob), await send(bob, "hey")];
	await setChat(bob, "off");
	answers.push(await send(alice, "hi"), await read(alice), await send(mallory, "hi"));
	for (const answer of answers) {
		const body = JSON.stringify(answer);
		assert.ok(!body.includes('"alice"') && !body.includes('"bob"') && !body.includes("auth0|"), body);
	}
});

test("POST /users/me/settings takes chat on, quick and off and refuses anything else", async () => {
	for (const chat of ["on", "quick", "off"]) {
		assert.equal((await setChat(alice, chat)).status, 200);
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).chat, chat);
	}
	for (const chat of ["ON", "", null, true, "none"]) { assert.equal((await setChat(alice, chat)).http, 400, JSON.stringify(chat)); }
	assert.equal(JSON.parse(peek("user_db", "alice").settings.S).chat, "off");
});

test("POST /games/:gameId/block blocks the opponent and answers their id for the chess server", async () => {
	await friendGame("game1");
	const blocked = await call("POST", "/games/game1/block", { as: alice });
	assert.equal(blocked.status, 200, blocked.message);
	assert.equal(blocked.player_id, "bob");
	assert.deepEqual(JSON.parse(peek("user_db", "alice").friend_lists.S).blocked, ["bob"]);
	assert.equal((await call("POST", "/games/game1/block", { as: alice })).status, 200); // ALREADY BLOCKED COUNTS AS DONE
	assert.equal((await call("POST", "/games/game1/block", { as: mallory })).http, 403);
	assert.equal((await call("POST", "/games/game1/block", { as: alice, body: { player_id: "x" } })).http, 400);
});

test("deleting a player's data removes their messages from their finished friend games", async () => {
	await friendGame("game1");
	await send(alice, "from alice");
	await send(bob, "from bob");
	await send(alice, "again");
	await call("POST", "/games/game1/forfeit", { as: alice });
	const deleted = await call("POST", "/users/me/delete", { as: alice });
	assert.equal(deleted.status, 200, deleted.message);
	assert.deepEqual(stored().map((message) => message.m), ["from bob"]);
	assert.equal(peek("chess_db", "game1").white_name.S, "Deleted player");
});

test("deleting a player's data stops before the row goes when their messages can't be removed", async () => {
	await friendGame("game1");
	await send(alice, "from alice");
	await call("POST", "/games/game1/forfeit", { as: alice });
	const updateItem = DynamoDB.prototype.updateItem;
	DynamoDB.prototype.updateItem = async function (params) { // EVERY CHAT SAVE LOSES ITS RACE
		if (params.UpdateExpression == "SET chat = :chat") { throw Object.assign(new Error("lost"), { name: "ConditionalCheckFailedException" }); }
		return updateItem.call(this, params);
	};
	let deleted;
	try {
		deleted = await call("POST", "/users/me/delete", { as: alice });
	} finally { DynamoDB.prototype.updateItem = updateItem; }
	assert.notEqual(deleted.status, 200);
	assert.ok(peek("user_db", "alice"), "the row is kept so Delete my data can run again");
	assert.deepEqual(stored().map((message) => message.m), ["from alice"]);
});
