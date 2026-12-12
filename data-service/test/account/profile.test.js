/*
 *  profile.test.js  --  data service tests
 *	Profile & Leaderboard Routes (controllers/userController.js)
 *  The two routes any signed in player may call for another player: a profile by username & the leaderboard (the reads are in profileReads.test.js)
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke } = service;
const db = require("../../db/index.js");

useService();

const { alice, bob, carol } = players;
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
		poke("user_db", "alice", { rating: { N: "1480" }, rated_games: { N: "12" }, board: { S: "rating" } });
		poke("user_db", "bob", { rating: { N: "1612" }, rated_games: { N: "14" }, board: { S: "rating" } });
		const board = await call("GET", "/users/leaderboard", { as: carol });
		assert.equal(board.http, 200);
		assert.deepEqual(board.players, [{ username: "Bobby", rating: 1612, rated_games: 14 }, { username: "Alice", rating: 1480, rated_games: 12 }]);
	});
});
