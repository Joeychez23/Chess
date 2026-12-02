/*
 *  profile.test.js  --  data service tests
 *	Profiles & the Leaderboard (db/db.profiles.js, controllers/userController.js)
 *  Reading a profile (rating, record, newest finished games, rating history) & the rated players, then the two routes any signed in player
 *  may call for another player. Each part keeps its own setup in its own block
 *
 */

/* ---------------------------------------------------------------- */
// The reads (db/db.profiles.js)
/* ---------------------------------------------------------------- */
{
require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const { retrieveProfile, retrieveLeaderboard, PROFILE_GAMES } = require("../../db/db.profiles.js");
const { readRecord } = require("../../utils/record.js");

const { signIn, poke } = fakeDynamo;
const connection = new DynamoDB({});

beforeEach(() => fakeDynamo.reset());

async function game(gameId, { state = "CLOSED", white = "alice", black = "bob", ratings } = {}) {
	await connection.putItem({ TableName: "chess_db", Item: { game_id: { S: gameId }, white_player_id: { S: white }, black_player_id: { S: black },
		state: { S: state }, winner: { S: "w" }, reason: { S: "checkmate" }, moves: { S: "[]" }, ...(ratings ? { ratings: { S: JSON.stringify(ratings) } } : {}) } });
}
const closedGames = (userId, ids) => poke("user_db", userId, { closed_games: { S: JSON.stringify(ids) } });

test("a player with no games: starting rating, zero record, no history", async () => {
	signIn("alice");
	assert.deepEqual(await retrieveProfile("alice", "Alice"), { status: 200, player_id: "alice", username: "Alice",
		rating: { rating: 1500, rated_games: 0 }, puzzle_rating: { rating: 1500, rd: 350, vol: 0.06, attempts: 0 }, record: readRecord(undefined), games: [], rating_history: [], watch_game_id: null, names: {}, message: "Profile: Alice" });
});

test("the record and rating come from the player's row", async () => {
	signIn("alice");
	poke("user_db", "alice", { rating: { N: "1612" }, rated_games: { N: "14" }, friend_wins: { N: "3" }, ai_draws: { N: "1" } });
	const profile = await retrieveProfile("alice", "Alice");
	assert.deepEqual(profile.rating, { rating: 1612, rated_games: 14 });
	poke("user_db", "alice", { puzzle_rating: { N: "1720" }, puzzle_rd: { N: "90" }, puzzle_vol: { N: "0.059" }, puzzle_attempts: { N: "31" } });
	assert.deepEqual((await retrieveProfile("alice", "Alice")).puzzle_rating, { rating: 1720, rd: 90, vol: 0.059, attempts: 31 });
	assert.deepEqual(profile.record, { friend: { wins: 3, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 1 } });
});

test("games come newest first, at most 20, only finished ones the player is in", async () => {
	signIn("alice");
	const ids = [];
	for (let i = 0; i < 22; i++) { ids.push(`game${i}`); await game(`game${i}`); }
	await game("open1", { state: "OPEN" });
	await game("theirs", { white: "carol", black: "dave" });
	closedGames("alice", [...ids.slice(0, 11), "theirs", ...ids.slice(11), "open1"]); // BOTH AMONG THE NEWEST 20, SO EACH FILTER IS NEEDED
	const profile = await retrieveProfile("alice", "Alice");
	assert.equal(profile.games.length, PROFILE_GAMES);
	assert.equal(profile.games[0].game_id.S, "game21");
	assert.equal(profile.games[19].game_id.S, "game2");
	assert.ok(profile.games.every((item) => item.state.S == "CLOSED" && item.game_id.S != "theirs"));
});

test("an id repeated in closed_games gives the game once and one history point", async () => {
	signIn("alice");
	await game("game1", { ratings: { w: { before: 1500, after: 1520 }, b: { before: 1500, after: 1480 }, at: 1000 } });
	closedGames("alice", ["game1", "game1"]);
	const profile = await retrieveProfile("alice", "Alice");
	assert.deepEqual(profile.games.map((item) => item.game_id.S), ["game1"]);
	assert.deepEqual(profile.rating_history, [{ at: 1000, rating: 1500 }, { at: 1000, rating: 1520 }]);
});

test("rating history starts at the rating before the first rated game", async () => {
	signIn("alice");
	await game("game1", { ratings: { w: { before: 1500, after: 1520 }, b: { before: 1500, after: 1480 }, at: 1000 } });
	await game("game2", { ratings: { w: { before: 1520, after: 1505 }, b: { before: 1480, after: 1495 }, at: 2000 } });
	await game("game3"); // NOT RATED
	closedGames("alice", ["game1", "game2", "game3"]);
	const profile = await retrieveProfile("alice", "Alice");
	assert.deepEqual(profile.rating_history, [{ at: 1000, rating: 1500 }, { at: 1000, rating: 1520 }, { at: 2000, rating: 1505 }]);
});

test("rating history reads the player's own side when they played black", async () => {
	signIn("bob");
	await game("game1", { ratings: { w: { before: 1500, after: 1520 }, b: { before: 1500, after: 1480 }, at: 1000 } });
	closedGames("bob", ["game1"]);
	assert.deepEqual((await retrieveProfile("bob", "Bob")).rating_history, [{ at: 1000, rating: 1500 }, { at: 1000, rating: 1480 }]);
});

test("a rated game where the player's side has no rating entry is skipped", async () => {
	signIn("alice");
	await game("game1", { ratings: { w: null, b: { before: 1500, after: 1480 }, at: 1000 } });
	await game("game2", { ratings: { w: { before: 1500, after: 1520 }, b: { before: 1480, after: 1460 }, at: 2000 } });
	closedGames("alice", ["game1", "game2"]);
	assert.deepEqual((await retrieveProfile("alice", "Alice")).rating_history, [{ at: 2000, rating: 1500 }, { at: 2000, rating: 1520 }]);
});

test("a throttled game read asks again for the games it didn't get", async () => {
	signIn("alice");
	await game("game1"); await game("game2");
	closedGames("alice", ["game1", "game2"]);
	fakeDynamo.throttleBatchReads(1);
	assert.deepEqual((await retrieveProfile("alice", "Alice")).games.map((item) => item.game_id.S), ["game2", "game1"]);
});

test("a profile carries its opponents' current usernames", async () => {
	signIn("owner");
	signIn("p");
	poke("user_db", "p", { username: { S: "New" } });
	await game("vsP", { white: "owner", black: "p" });
	await connection.updateItem({ TableName: "chess_db", Key: { game_id: { S: "vsP" } }, UpdateExpression: "SET black_name = :old", ExpressionAttributeValues: { ":old": { S: "Old" } } });
	await game("vsP2", { white: "p", black: "owner" }); // THE SAME OPPONENT AGAIN: ONE KEY
	await game("vsGone", { white: "owner", black: "gone" }); // NO ROW
	await game("vsAi", { white: "owner", black: "CHESS_AI" });
	closedGames("owner", ["vsP", "vsP2", "vsGone", "vsAi"]);
	const profile = await retrieveProfile("owner", "Owner");
	assert.equal(profile.status, 200);
	assert.deepEqual(profile.names, { p: "New" });
});

test("a profile still loads when the names can't be read", async () => {
	signIn("owner");
	signIn("p");
	poke("user_db", "p", { username: { S: "New" } });
	await game("vsP", { white: "owner", black: "p" });
	closedGames("owner", ["vsP"]);
	const dbClient = require("../../db/db.client.js");
	const batchGetItem = dbClient.connection.batchGetItem;
	dbClient.connection.batchGetItem = async (params) => {
		if (params.RequestItems.user_db) { throw new Error("Throughput exceeds the current capacity of your table"); }
		return batchGetItem.call(dbClient.connection, params);
	};
	try {
		const profile = await retrieveProfile("owner", "Owner");
		assert.equal(profile.status, 200);
		assert.equal(profile.games.length, 1);
		assert.ok(!Object.hasOwn(profile, "names"));
	} finally {
		dbClient.connection.batchGetItem = batchGetItem;
	}
});

test("a row that is gone answers 404", async () => {
	assert.deepEqual(await retrieveProfile("ghost", "Ghost"), { status: 404, message: "Username not found" });
});

test("the leaderboard lists rated players highest first and skips rows with no username", async () => {
	const row = (id, rating, { board = true, username = true } = {}) => connection.putItem({ TableName: "user_db", Item: { user_id: { S: id }, rating: { N: `${rating}` }, rated_games: { N: "12" },
		...(username ? { username: { S: id } } : {}), ...(board ? { board: { S: "rating" } } : {}) } });
	await row("a", 900); await row("b", 1500); await row("c", 1700, { board: false }); await row("d", 1600, { username: false });
	const board = await retrieveLeaderboard();
	assert.equal(board.status, 200);
	assert.deepEqual(board.players, [{ username: "b", rating: 1500, rated_games: 12 }, { username: "a", rating: 900, rated_games: 12 }]);
});

test("an empty leaderboard is an empty list", async () => {
	assert.deepEqual((await retrieveLeaderboard()).players, []);
});
}

/* ---------------------------------------------------------------- */
// The routes
/* ---------------------------------------------------------------- */
{
require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek } = service;
const db = require("../../db/index.js");
const fakeDynamo = require("../helpers/fakeDynamo.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => service.reset());

const alice = player("alice");
const bob = player("bob");
const carol = player("carol");
const pick = (who, username) => call("POST", "/users/me/username", { as: who, body: { username } });

/**
 * @description A friend game Alice (white) & Bob both moved in, closed as Alice's win
 */
async function aliceBeatsBob() {
	await pick(alice, "Alice");
	await pick(bob, "Bobby");
	const game = (await db.initializeGame("game1", "alice", "bob", false, { names: { w: "Alice", b: "Bobby" }, start_params: { color: "w" }, inviter_id: "alice" })).game_data;
	game.moves.S = ["e4", "e5"];
	assert.equal((await db.closeGame(game, "w", "forfeit")).status, 200);
}

describe("a profile", () => {
	test("a finished friend game is counted for both players and shows on their profiles, as plain values", async () => {
		await aliceBeatsBob();
		const profile = await call("GET", "/users/profile/alice", { as: carol }); // ANY CAPITALS
		assert.equal(profile.http, 200);
		assert.equal(profile.player_id, "alice");
		assert.equal(profile.username, "Alice");
		assert.deepEqual(profile.record, { friend: { wins: 1, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 0 } });
		assert.deepEqual(profile.rating, { rating: 1520, rated_games: 1 });
		assert.deepEqual(profile.rating_history.map((point) => point.rating), [1500, 1520]);
		assert.equal(profile.games.length, 1);
		assert.equal(profile.games[0].game_id, "game1"); // PLAIN, NOT { S: "game1" }
		assert.equal(profile.games[0].winner, "w");
		assert.equal((await call("GET", "/users/profile/Bobby", { as: carol })).record.friend.losses, 1);
		assert.equal(peek("user_db", "bob").friend_losses.N, "1");
	});

	test("a name nobody holds, or that no username could be, answers 404", async () => {
		for (const name of ["Nobody", "a%20b", "%3Cscript%3E"]) {
			const missing = await call("GET", `/users/profile/${name}`, { as: alice });
			assert.equal(missing.status, 404);
			assert.equal(missing.message, "Username not found");
		}
	});

	test("a guest is refused", async () => {
		assert.equal((await call("GET", "/users/profile/Alice", { guest: "guest1" })).http, 403);
		assert.equal((await call("GET", "/users/leaderboard", { guest: "guest1" })).http, 403);
	});
});

describe("the leaderboard", () => {
	test("answers the players on the rating board, highest first", async () => {
		await pick(alice, "Alice");
		await pick(bob, "Bobby");
		await pick(carol, "Carol");
		fakeDynamo.poke("user_db", "alice", { rating: { N: "1480" }, rated_games: { N: "12" }, board: { S: "rating" } });
		fakeDynamo.poke("user_db", "bob", { rating: { N: "1612" }, rated_games: { N: "14" }, board: { S: "rating" } });
		const board = await call("GET", "/users/leaderboard", { as: carol });
		assert.equal(board.http, 200);
		assert.deepEqual(board.players, [{ username: "Bobby", rating: 1612, rated_games: 14 }, { username: "Alice", rating: 1480, rated_games: 12 }]);
	});
});
}
