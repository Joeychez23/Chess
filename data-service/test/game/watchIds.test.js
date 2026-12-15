/*
 *  watchIds.test.js  --  data service tests
 *	Spectating: who has a game to watch (db/db.watch.js watchGameIds) on the friends list & on profiles
 *  A player's watch_game_id is their open friend game when it can be watched, null otherwise
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const db = require("../../db/index.js");
const { friendGame } = require("../helpers/games.js");

const { signIn, poke, peek, client } = fakeDynamo;

beforeEach(() => fakeDynamo.reset());

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

const PLAYERS = ["alice", "bob", "carol", "dave", "erin", "frank", "gina"];
function players() {
	for (const id of PLAYERS) {
		signIn(id);
		poke("user_db", id, { username: { S: id[0].toUpperCase() + id.slice(1) } });
	}
	// CAROL'S FRIENDS: EVERYONE ELSE, GINA ONLY SENT HER A REQUEST
	poke("user_db", "carol", { friend_lists: { S: JSON.stringify({ friends: ["alice", "dave", "erin", "frank"], sent: [], received: ["gina"] }) } });
}
const friendGameData = async (gameId, white, black, params) => (await friendGame(gameId, white, black, { params })).game_data;
const friendOf = async (userId, friendId) => (await db.retrieveFriends(userId)).friends.find((friend) => friend.player_id == friendId);

/* ---------------------------------------------------------------- */
// Watch Game Ids
/* ---------------------------------------------------------------- */

test("a friend in a watchable game has its id", async () => {
	players();
	await friendGameData("game1", "alice", "bob");
	assert.deepEqual(await friendOf("carol", "alice"), { player_id: "alice", username: "Alice", watch_game_id: "game1" });
	assert.deepEqual((await db.retrieveFriends("carol")).received, [{ player_id: "gina", username: "Gina" }]); // REQUESTS DON'T CARRY ONE
});

test("a friend with no open friend game, a finished one, or one with spectators off has null", async () => {
	players();
	await db.initializeGame("ai1", "dave", "CHESS_AI", 3, { start_params: { color: "w" } }); // DAVE: ONLY AN AI GAME
	await db.closeGame(await friendGameData("done1", "erin", "bob"), "w", "forfeit"); // ERIN: A FINISHED ONE
	await friendGameData("off1", "frank", "gina", { spectators: 0 }); // FRANK: SPECTATORS OFF
	await friendGameData("game1", "alice", "bob"); // ALICE IS IN ONE, SO SHE'S THE ONLY FRIEND WITH AN ID
	const friends = (await db.retrieveFriends("carol")).friends;
	assert.deepEqual(friends.map((friend) => [friend.player_id, friend.watch_game_id]),
		[["alice", "game1"], ["dave", null], ["erin", null], ["frank", null]]);
});

test("a profile says the same", async () => {
	players();
	const game = await friendGameData("game1", "alice", "bob");
	assert.equal((await db.retrieveProfile("alice", "Alice")).watch_game_id, "game1");
	assert.equal((await db.retrieveProfile("dave", "Dave")).watch_game_id, null);
	await db.closeGame(game, "b", "forfeit");
	assert.equal((await db.retrieveProfile("alice", "Alice")).watch_game_id, null);
});

test("watchGameIds reads the games in one batch", async () => {
	players();
	await friendGameData("game1", "alice", "bob");
	await friendGameData("game2", "dave", "erin");
	await db.initializeGame("ai1", "frank", "CHESS_AI", 3, { start_params: { color: "w" } });
	const rows = ["alice", "dave", "frank"].map((id) => peek("user_db", id));
	const before = fakeDynamo.batchGetCount("chess_db");
	assert.deepEqual(await db.watchGameIds(rows), { alice: "game1", dave: "game2", frank: null });
	assert.equal(fakeDynamo.batchGetCount("chess_db") - before, 1);
	assert.deepEqual(await db.watchGameIds([]), {});
});

test("a stale open game id pointing at a deleted game is null, not an error", async () => {
	players();
	await friendGameData("game1", "alice", "bob");
	await client.deleteItem({ TableName: "chess_db", Key: { game_id: { S: "game1" } } }); // TTL DELETED IT, open_games STILL HAS IT
	assert.equal((await friendOf("carol", "alice")).watch_game_id, null);
	assert.equal((await db.retrieveProfile("alice", "Alice")).watch_game_id, null);
});

test("games that can't be read hide the Watch buttons, they don't fail the friends list or the profile", async () => {
	players();
	await friendGameData("game1", "alice", "bob");
	const rows = ["alice", "dave"].map((id) => peek("user_db", id));
	fakeDynamo.failBatchReads(true);
	assert.deepEqual(await db.watchGameIds(rows), { alice: null, dave: null });
});

test("a game the viewer is playing in has no watch id", async () => {
	players();
	await friendGameData("game1", "alice", "carol"); // ALICE'S GAME IS AGAINST CAROL
	const rows = [peek("user_db", "alice")];
	assert.deepEqual(await db.watchGameIds(rows, "carol"), { alice: null });
	assert.deepEqual(await db.watchGameIds(rows, "dave"), { alice: "game1" });
	assert.deepEqual(await db.watchGameIds(rows), { alice: "game1" });
	assert.equal((await friendOf("carol", "alice")).watch_game_id, null);
	assert.equal((await db.retrieveProfile("alice", "Alice", "carol")).watch_game_id, null);
	assert.equal((await db.retrieveProfile("alice", "Alice", "dave")).watch_game_id, "game1");
});

test("a player with an AI game and a friend game open has the friend game's id", async () => {
	players();
	await friendGameData("game1", "alice", "bob");
	await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w" } }); // NEWER, SO LAST IN open_games
	assert.deepEqual(JSON.parse(peek("user_db", "alice").open_games.S), ["game1", "ai1"]);
	assert.deepEqual(await db.watchGameIds([peek("user_db", "alice")]), { alice: "game1" });
	assert.equal((await friendOf("carol", "alice")).watch_game_id, "game1");
});

test("a player whose only game is an invite nobody answered has null", async () => {
	players();
	await friendGame("invite1", "alice", "bob", { pending: true });
	assert.equal((await friendOf("carol", "alice")).watch_game_id, null);
	assert.equal((await db.retrieveProfile("alice", "Alice")).watch_game_id, null);
	// EVEN LISTED AS OPEN, A PENDING GAME IS NEVER THE ONE TO WATCH
	poke("user_db", "alice", { open_games: { S: JSON.stringify(["invite1"]) } });
	assert.deepEqual(await db.watchGameIds([peek("user_db", "alice")]), { alice: null });
});
