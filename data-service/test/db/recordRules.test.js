/*
 *  recordRules.test.js  --  data service tests
 *	Win / Loss / Draw Record Rules (utils/record.js)
 *  Which total a finished game adds to and reading a row's record
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordField, readRecord } = require("../../utils/record.js");

const game = (white, black, extra = {}) => ({ game_id: { S: "game-1" }, white_player_id: { S: white }, black_player_id: { S: black }, moves: { S: ["e4", "e5"] }, ...extra }); // AS retrieveGame READS IT: moves PARSED

test("a friend game adds to the friend totals, an AI game to the AI totals", () => {
	assert.equal(recordField(game("alice", "bob"), "w", "w"), "friend_wins");
	assert.equal(recordField(game("alice", "bob"), "b", "w"), "friend_losses");
	assert.equal(recordField(game("alice", "bob"), "b", "draw"), "friend_draws");
	assert.equal(recordField(game("alice", "CHESS_AI"), "w", "b"), "ai_losses");
	assert.equal(recordField(game("CHESS_AI", "alice"), "b", "b"), "ai_wins");
});

test("the AI's side, a guest and a card game add nothing", () => {
	assert.equal(recordField(game("alice", "CHESS_AI"), "b", "b"), null);
	assert.equal(recordField(game("game-1", "CHESS_AI"), "w", "w"), null); // A GUEST'S PLAYER ID IS THEIR GAME ID, THEY HAVE NO ROW
	assert.equal(recordField(game("CHESS_AI", "GUEST_USER"), "b", "b"), null); // OLDER GUEST GAMES
	assert.equal(recordField(game("alice", "bob", { mode: { S: "cards" } }), "w", "w"), null);
});

test("a game counts once both sides have moved, whether moves is parsed or as stored", () => {
	const withMoves = (moves) => recordField(game("alice", "bob", { moves: { S: moves } }), "w", "w");
	assert.equal(withMoves([]), null);
	assert.equal(withMoves(["e4"]), null);
	assert.equal(withMoves(["e4", "e5"]), "friend_wins");
	assert.equal(withMoves("[]"), null); // AS STORED (A BATCH GET, THE BACKFILL'S SCAN): JSON TEXT
	assert.equal(withMoves('["e4"]'), null);
	assert.equal(withMoves('["e4","e5"]'), "friend_wins");
	assert.equal(withMoves("not json"), null);
	assert.equal(recordField({ ...game("alice", "bob"), moves: undefined }, "w", "w"), null);
});

test("a row's record reads as numbers, zero when it has none", () => {
	assert.deepEqual(readRecord({ friend_wins: { N: "3" }, ai_draws: { N: "1" } }),
		{ friend: { wins: 3, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 1 } });
	assert.deepEqual(readRecord(undefined), { friend: { wins: 0, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 0 } });
});
