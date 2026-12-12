/*
 *  ratingRules.test.js  --  data service tests
 *	Elo Rating Rules (utils/rating.js)
 *  The rating math and which games are rated
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { expectedScore, newRating, isRated, PROVISIONAL_GAMES } = require("../../utils/rating.js");

const friendGameItem = (moves, startParams) => ({
	white_player_id: { S: "alice" },
	black_player_id: { S: "bob" },
	moves: { S: moves },
	start_params: { S: JSON.stringify(startParams || { color: "w" }) },
});

/* ---------------------------------------------------------------- */
// Elo
/* ---------------------------------------------------------------- */

describe("Elo", () => {
	const newPlayer = { rating: 1500, rated_games: 0 };
	const settled = { rating: 1500, rated_games: PROVISIONAL_GAMES };

	test("between equal ratings a win or loss moves half of K, a draw nothing", () => {
		assert.equal(newRating(newPlayer, { rating: 1500 }, 1), 1520);
		assert.equal(newRating(newPlayer, { rating: 1500 }, 0), 1480);
		assert.equal(newRating(newPlayer, { rating: 1500 }, 0.5), 1500);
		assert.equal(newRating(settled, { rating: 1500 }, 1), 1510);
	});

	test("K is 40 for the first 10 rated games, then 20", () => {
		assert.equal(newRating({ rating: 1500, rated_games: PROVISIONAL_GAMES - 1 }, { rating: 1500 }, 1), 1520);
		assert.equal(newRating({ rating: 1500, rated_games: PROVISIONAL_GAMES }, { rating: 1500 }, 1), 1510);
	});

	test("beating a stronger player is worth more than beating a weaker one", () => {
		assert.ok(Math.abs(expectedScore(1700, 1500) - 0.76) < 0.01);
		assert.equal(expectedScore(1500, 1700) + expectedScore(1700, 1500), 1);
		assert.equal(newRating(newPlayer, { rating: 1700 }, 1), 1530); // 1500 + 40 x (1 - 0.24)
		assert.equal(newRating({ rating: 1700, rated_games: 0 }, { rating: 1500 }, 1), 1710); // 1700 + 40 x (1 - 0.76)
	});

	test("a rating never goes below 100", () => {
		assert.equal(newRating({ rating: 100, rated_games: 50 }, { rating: 100 }, 0), 100);
	});
});

describe("which games are rated", () => {
	test("friend games from the standard position, once both sides moved", () => {
		assert.equal(isRated(friendGameItem(["e4", "e5"])), true);
		assert.equal(isRated(friendGameItem(["e4"])), false); // BLACK NEVER MOVED
		assert.equal(isRated(friendGameItem([])), false);
		assert.equal(isRated(friendGameItem(["Ra2", "Kd8"], { color: "w", fen: "4k3/8/8/8/8/8/8/R3K3 w - - 0 1" })), false); // A SET POSITION
		assert.equal(isRated({ ...friendGameItem(["e4", "e5"]), black_player_id: { S: "CHESS_AI" } }), false);
		const old = friendGameItem(["e4", "e5"]);
		delete old.start_params; // GAMES FROM BEFORE start_params STARTED FROM THE STANDARD POSITION
		assert.equal(isRated(old), true);
	});
});
