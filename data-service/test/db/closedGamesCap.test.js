/*
 *  closedGamesCap.test.js  --  data service tests
 *	Closed games cap
 *  closed_games keeps only the newest 500 ids, and an AI game that falls off gets its expiry back
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const db = require("../../db/index.js");
const dbClient = require("../../db/db.client.js");

beforeEach(() => fakeDynamo.reset());

const closed = () => JSON.parse(fakeDynamo.peek("user_db", "alice").closed_games.S);

// Counts the dropped games' expiry saves as each one finishes, won or lost: moveUserGame doesn't await them
function countExpirySaves(t) {
	const updateItem = DynamoDB.prototype.updateItem;
	const saves = { done: 0 };
	t.mock.method(DynamoDB.prototype, "updateItem", async function (params) {
		try { return await updateItem.call(this, params); }
		finally { if (params.UpdateExpression == "SET expireAt = :expireAt") { saves.done++; } }
	});
	return saves;
}

// Waits for check() to hold, looking every 5 ms for up to a second
async function until(check) {
	for (let i = 0; i < 200 && !check(); i++) { await new Promise((resolve) => setTimeout(resolve, 5)); }
	assert.ok(check(), "still not done after a second");
}

async function keptGame(gameId, opponent) {
	await db.initializeGame(gameId, "alice", opponent, opponent == "CHESS_AI" ? 3 : false, { start_params: { color: "w" }, inviter_id: "alice" });
	fakeDynamo.poke("chess_db", gameId, { state: { S: "CLOSED" } }); // Finished & kept forever, as a signed-in player's game is
	await dbClient.connection.updateItem({ TableName: "chess_db", Key: { game_id: { S: gameId } }, UpdateExpression: "REMOVE expireAt" });
}

test("closing a game past 500 drops the oldest ids, expiring a dropped AI game and keeping a dropped friend game", async (t) => {
	await keptGame("old-ai", "CHESS_AI");
	await keptGame("old-friend", "bob");
	const filler = Array.from({ length: 498 }, (_, i) => `g${i}`);
	fakeDynamo.poke("user_db", "alice", { open_games: { S: JSON.stringify(["new"]) }, closed_games: { S: JSON.stringify(["old-ai", "old-friend", ...filler]) } });
	const saves = countExpirySaves(t);

	await db.movePlayersGame({ white_player_id: { S: "alice" }, black_player_id: { S: "CHESS_AI" } }, "new", "open_games", "closed_games");
	await until(() => saves.done == 1); // old-ai, the one id past 500

	const list = closed();
	assert.equal(list.length, 500);
	assert.equal(list[0], "old-friend");
	assert.equal(list.at(-1), "new");
	assert.ok(fakeDynamo.peek("chess_db", "old-ai").expireAt);
	assert.equal(fakeDynamo.peek("chess_db", "old-friend").expireAt, undefined);
});

test("a row from before the cap is cut to 500 on its next close, without making items for ids TTL deleted", async (t) => {
	const ids = Array.from({ length: 700 }, (_, i) => `g${i}`);
	await db.initializeUser("alice");
	fakeDynamo.poke("user_db", "alice", { closed_games: { S: JSON.stringify(ids) } });
	const saves = countExpirySaves(t);

	await db.movePlayersGame({ white_player_id: { S: "alice" }, black_player_id: { S: "CHESS_AI" } }, "new", null, "closed_games");
	await until(() => saves.done == 701 - 500); // Every dropped id was tried

	assert.deepEqual(closed(), [...ids.slice(201), "new"]);
	assert.equal(fakeDynamo.peek("chess_db", "g0"), undefined);
});
