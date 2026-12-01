/*
 *  records.test.js  --  data service tests
 *	Win / Loss / Draw Records (utils/record.js, addToRecords in db/db.records.js)
 *  Which total a finished game adds to, reading a row's record, counting a list of games (the backfill), and the writes when a game closes:
 *  both players, two games at once, a row that's gone, a write that fails. Each part keeps its own setup in its own block
 *
 */

/* ---------------------------------------------------------------- */
// The rules (utils/record.js)
/* ---------------------------------------------------------------- */
{
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordField, readRecord, countRecords, RECORD_FIELDS } = require("../../utils/record.js");

const game = (white, black, extra = {}) => ({ white_player_id: { S: white }, black_player_id: { S: black }, moves: { S: ["e4", "e5"] }, ...extra }); // AS retrieveGame READS IT: moves PARSED

test("a friend game adds to the friend totals, an AI game to the AI totals", () => {
	assert.equal(recordField(game("alice", "bob"), "w", "w"), "friend_wins");
	assert.equal(recordField(game("alice", "bob"), "b", "w"), "friend_losses");
	assert.equal(recordField(game("alice", "bob"), "b", "draw"), "friend_draws");
	assert.equal(recordField(game("alice", "CHESS_AI"), "w", "b"), "ai_losses");
	assert.equal(recordField(game("CHESS_AI", "alice"), "b", "b"), "ai_wins");
});

test("the AI's side and a card game add nothing", () => {
	assert.equal(recordField(game("alice", "CHESS_AI"), "b", "b"), null);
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

test("every field a result can add to is listed", () => {
	assert.deepEqual(RECORD_FIELDS, ["friend_wins", "friend_losses", "friend_draws", "ai_wins", "ai_losses", "ai_draws"]);
});

test("a row's record reads as numbers, zero when it has none", () => {
	assert.deepEqual(readRecord({ friend_wins: { N: "3" }, ai_draws: { N: "1" } }),
		{ friend: { wins: 3, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 1 } });
	assert.deepEqual(readRecord(undefined), { friend: { wins: 0, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 0 } });
});

test("counting a list of games skips open games and games without a winner", () => {
	const closed = (g, winner) => ({ ...g, state: { S: "CLOSED" }, winner: { S: winner } });
	const totals = countRecords([closed(game("alice", "bob"), "w"), closed(game("bob", "alice"), "w"), closed(game("alice", "CHESS_AI"), "draw"),
		game("alice", "bob"), { ...game("alice", "bob"), state: { S: "CLOSED" } }], "alice");
	assert.deepEqual(totals, { friend_wins: 1, friend_losses: 1, friend_draws: 0, ai_wins: 0, ai_losses: 0, ai_draws: 1 });
});
}

/* ---------------------------------------------------------------- */
// Counting a game when it closes (db/db.records.js)
/* ---------------------------------------------------------------- */
{
require("../helpers/env.js");
const { test, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const { addToRecords } = require("../../db/db.records.js");

const { peek, signIn } = fakeDynamo;

beforeEach(() => {
	fakeDynamo.reset();
	signIn("alice");
	signIn("bob");
});

const friendGame = (moves, black = "bob") => ({
	game_id: { S: `game-${moves}` },
	white_player_id: { S: "alice" },
	black_player_id: { S: black },
	moves: { S: moves ? moves.split(" ") : [] }, // PARSED, AS retrieveGame HANDS IT TO finishClosedGame
	start_params: { S: JSON.stringify({ color: "w" }) },
});

test("both players' totals change", async () => {
	await addToRecords(friendGame("e4 e5"), "w");
	assert.equal(peek("user_db", "alice").friend_wins.N, "1");
	assert.equal(peek("user_db", "bob").friend_losses.N, "1");
});

test("a draw adds a draw to both players", async () => {
	await addToRecords(friendGame("e4 e5"), "draw");
	assert.equal(peek("user_db", "alice").friend_draws.N, "1");
	assert.equal(peek("user_db", "bob").friend_draws.N, "1");
});

test("an AI game only changes the player's AI totals", async () => {
	await addToRecords(friendGame("e4 e5", "CHESS_AI"), "b");
	const alice = peek("user_db", "alice");
	assert.equal(alice.ai_losses.N, "1");
	assert.equal(alice.friend_losses, undefined);
	assert.equal(peek("user_db", "CHESS_AI"), undefined);
});

test("a card game or a game with no moves changes nothing", async () => {
	await addToRecords({ ...friendGame("e4 e5"), mode: { S: "cards" } }, "w");
	await addToRecords(friendGame(""), "w");
	assert.equal(peek("user_db", "alice").friend_wins, undefined);
	assert.equal(peek("user_db", "bob").friend_losses, undefined);
});

test("two games ending at once are both counted", async () => {
	await Promise.all([addToRecords(friendGame("e4 e5"), "w"), addToRecords(friendGame("d4 d5"), "w")]);
	assert.equal(peek("user_db", "alice").friend_wins.N, "2");
});

test("a player whose row is gone gets no new row", async () => {
	fakeDynamo.reset();
	signIn("alice");
	await addToRecords(friendGame("e4 e5"), "b");
	assert.equal(peek("user_db", "bob"), undefined);
	assert.equal(peek("user_db", "alice").friend_losses.N, "1");
});

test("a failed write is logged, not thrown", async () => {
	const failing = mock.method(DynamoDB.prototype, "updateItem", async () => { throw Object.assign(new Error("Throughput exceeded"), { name: "ProvisionedThroughputExceededException" }); });
	const logged = mock.method(console, "log", () => {});
	await addToRecords(friendGame("e4 e5"), "w");
	const lines = logged.mock.calls.map((call) => call.arguments[0]);
	logged.mock.restore();
	failing.mock.restore();
	assert.ok(lines.some((line) => /^RECORD FAILED game-e4 e5: Throughput exceeded/.test(line)));
	assert.equal(lines.length, 2); // ONE LINE PER PLAYER, THE SECOND STILL TRIED
});
}
