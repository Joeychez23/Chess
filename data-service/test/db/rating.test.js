/*
 *  rating.test.js  --  data service tests
 *	Elo Ratings (rateGame in db/)
 *  Rating finished games on the rows: two games ending at once, the rating board, a row that's gone (the math & which games count are in ratingRules.test.js). The ratings Home & the game menu show are in the server's rating.test.js
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const db = require("../../db/index.js");
const { PROVISIONAL_GAMES } = require("../../utils/rating.js");

beforeEach(() => fakeDynamo.reset());

const rating = (userId) => { const item = fakeDynamo.peek("user_db", userId); return item?.rating ? { rating: Number(item.rating.N), rated_games: Number(item.rated_games.N) } : null; };

/* ---------------------------------------------------------------- */
// rateGame
/* ---------------------------------------------------------------- */

describe("rateGame", () => {
	async function closedFriendGame(gameId, white, black) {
		const created = (await db.initializeGame(gameId, white, black, false, { start_params: { color: "w" } })).game_data;
		created.moves.S = ["e4", "e5"];
		return created;
	}

	test("two of a player's games ending at once both count", async () => {
		const withBob = await closedFriendGame("game1", "alice", "bob");
		const withCarol = await closedFriendGame("game2", "alice", "carol");
		await Promise.all([db.rateGame(withBob, "w"), db.rateGame(withCarol, "w")]);
		assert.deepEqual(rating("alice"), { rating: 1539, rated_games: 2 }); // 1500 -> 1520 (vs 1500), then -> 1539 (vs 1500)
		assert.deepEqual(rating("bob"), { rating: 1480, rated_games: 1 });
		assert.deepEqual(rating("carol"), { rating: 1480, rated_games: 1 });
	});

	test("a player joins the rating board with their 10th rated game", async () => {
		const game = await closedFriendGame("game1", "alice", "bob");
		fakeDynamo.poke("user_db", "alice", { rating: { N: "1500" }, rated_games: { N: `${PROVISIONAL_GAMES - 1}` } });
		await db.rateGame(game, "w");
		assert.equal(fakeDynamo.peek("user_db", "alice").board.S, "rating");
		assert.equal(fakeDynamo.peek("user_db", "alice").rated_games.N, `${PROVISIONAL_GAMES}`);
		assert.equal(fakeDynamo.peek("user_db", "bob").board, undefined); // HIS FIRST RATED GAME
	});

	test("a draw between equals changes nothing but counts the game", async () => {
		await db.closeGame(await closedFriendGame("game1", "alice", "bob"), "draw", "stalemate");
		assert.deepEqual(rating("alice"), { rating: 1500, rated_games: 1 });
		assert.deepEqual(rating("bob"), { rating: 1500, rated_games: 1 });
	});

	test("a player whose row is gone (deleted their data as the game ended) is left out, the other is still rated", async () => {
		const game = await closedFriendGame("game1", "alice", "bob");
		await db.deleteUser("bob");
		const ratings = await db.rateGame(game, "b");
		assert.equal(fakeDynamo.peek("user_db", "bob"), undefined); // NOT MADE AGAIN WITHOUT ITS GAME LISTS
		assert.deepEqual(rating("alice"), { rating: 1480, rated_games: 1 });
		assert.equal(ratings.b, null);
		assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "game1").ratings.S).w, { before: 1500, after: 1480 });
	});

	for (const key of ["alice", "bob", "game1"]) {
		test(`a failed write on ${key} changes neither rating, nor the game`, async () => {
			const game = await closedFriendGame("game1", "alice", "bob");
			fakeDynamo.failTransactionWrite(key);
			await assert.rejects(db.rateGame(game, "w"), /Rating save failed/);
			assert.equal(rating("alice"), null);
			assert.equal(rating("bob"), null);
			assert.equal(fakeDynamo.peek("chess_db", "game1").ratings, undefined);
		});
	}

	test("a failed rating still closes the game & logs a line to alarm on", async () => {
		const game = await closedFriendGame("game1", "alice", "bob");
		fakeDynamo.failTransactionWrite("bob");
		const logged = mock.method(console, "log", () => {});
		const closed = await db.closeGame(game, "w", "forfeit");
		const lines = logged.mock.calls.map((call) => call.arguments[0]);
		logged.mock.restore();
		assert.equal(closed.status, 200);
		assert.equal(fakeDynamo.peek("chess_db", "game1").state.S, "CLOSED");
		assert.equal(rating("alice"), null);
		assert.ok(lines.some((line) => /^RATING FAILED game1: /.test(line)));
	});

	test("a second rateGame on the same game changes nothing & returns the saved ratings", async () => {
		const game = await closedFriendGame("game1", "alice", "bob");
		const first = await db.rateGame(game, "w");
		const second = await db.rateGame(game, "b");
		assert.deepEqual(second, first);
		assert.deepEqual(rating("alice"), { rating: 1520, rated_games: 1 });
		assert.deepEqual(rating("bob"), { rating: 1480, rated_games: 1 });
	});

	test("a game list save that meets a rating transaction on the row reads it again, it doesn't throw", async () => {
		fakeDynamo.signIn("alice");
		const row = fakeDynamo.peek("user_db", "alice");
		const conflict = mock.method(DynamoDB.prototype, "updateItem", async () => { throw fakeDynamo.dynamoError("TransactionConflictException", "Transaction is ongoing for the item"); });
		const saved = await db.updateUser(row, { requested_games: [], open_games: ["game1"], closed_games: [] });
		conflict.mock.restore();
		assert.equal(saved.status, 409);
	});
});

/* ---------------------------------------------------------------- */
// retrieveRatings
/* ---------------------------------------------------------------- */

describe("retrieveRatings", () => {
	test("a throttled read asks again for the player it didn't get", async () => {
		fakeDynamo.signIn("alice"); fakeDynamo.signIn("bob");
		fakeDynamo.poke("user_db", "bob", { rating: { N: "1620" }, rated_games: { N: "30" } });
		fakeDynamo.throttleBatchReads(1); // BOB, THE LAST KEY, COMES BACK UNPROCESSED
		const ratings = await db.retrieveRatings(["alice", "bob"]);
		assert.equal(ratings.bob.rating, 1620);
		assert.equal(ratings.bob.rated_games, 30);
	});

	test("a player still unread after every try gets the starting rating & the other keeps theirs", async () => {
		fakeDynamo.signIn("alice"); fakeDynamo.signIn("bob");
		fakeDynamo.poke("user_db", "alice", { rating: { N: "1620" }, rated_games: { N: "30" } });
		fakeDynamo.throttleBatchReads(Infinity);
		const logged = mock.method(console, "log", () => {});
		const ratings = await db.retrieveRatings(["alice", "bob"]);
		logged.mock.restore();
		assert.equal(ratings.alice.rating, 1620);
		assert.equal(ratings.bob.rating, 1500);
		assert.equal(ratings.bob.rated_games, 0);
		assert.match(logged.mock.calls[0].arguments[0], /^Ratings throttled: 1 unread/);
	});
});
