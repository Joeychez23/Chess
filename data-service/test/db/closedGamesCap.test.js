/*
 *  closedGamesCap.test.js  --  data service tests
 *	Closed games cap
 *  closed_games keeps only the newest 500 ids, and an AI game that falls off gets its expiry back
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const db = require("../../db/index.js");
const dbClient = require("../../db/db.client.js");

beforeEach(() => fakeDynamo.reset());

const closed = () => JSON.parse(fakeDynamo.peek("user_db", "alice").closed_games.S);
const settle = () => new Promise((resolve) => setTimeout(resolve, 20)); // The dropped games' expiry isn't awaited

async function keptGame(gameId, opponent) {
	await db.initializeGame(gameId, "alice", opponent, opponent == "CHESS_AI" ? 3 : false, { start_params: { color: "w" }, inviter_id: "alice" });
	fakeDynamo.poke("chess_db", gameId, { state: { S: "CLOSED" } }); // Finished & kept forever, as a signed-in player's game is
	await dbClient.connection.updateItem({ TableName: "chess_db", Key: { game_id: { S: gameId } }, UpdateExpression: "REMOVE expireAt" });
}

test("closing a game past 500 drops the oldest ids, expiring a dropped AI game and keeping a dropped friend game", async () => {
	await keptGame("old-ai", "CHESS_AI");
	await keptGame("old-friend", "bob");
	const filler = Array.from({ length: 498 }, (_, i) => `g${i}`);
	fakeDynamo.poke("user_db", "alice", { open_games: { S: JSON.stringify(["new"]) }, closed_games: { S: JSON.stringify(["old-ai", "old-friend", ...filler]) } });

	await db.movePlayersGame({ white_player_id: { S: "alice" }, black_player_id: { S: "CHESS_AI" } }, "new", "open_games", "closed_games");
	await settle();

	const list = closed();
	assert.equal(list.length, 500);
	assert.equal(list[0], "old-friend");
	assert.equal(list.at(-1), "new");
	assert.ok(fakeDynamo.peek("chess_db", "old-ai").expireAt);
	assert.equal(fakeDynamo.peek("chess_db", "old-friend").expireAt, undefined);
});

test("a row from before the cap is cut to 500 on its next close, without making items for ids TTL deleted", async () => {
	const ids = Array.from({ length: 700 }, (_, i) => `g${i}`);
	await db.initializeUser("alice");
	fakeDynamo.poke("user_db", "alice", { closed_games: { S: JSON.stringify(ids) } });

	await db.movePlayersGame({ white_player_id: { S: "alice" }, black_player_id: { S: "CHESS_AI" } }, "new", null, "closed_games");
	await settle();

	assert.deepEqual(closed(), [...ids.slice(201), "new"]);
	assert.equal(fakeDynamo.peek("chess_db", "g0"), undefined);
});
