/*
 *  records.test.js  --  data service tests
 *	Win / Loss / Draw Records (addToRecords in db/db.records.js)
 *  The writes when a game closes: both players, two games at once, a row that's gone, a write that fails. The rules are in recordRules.test.js
 *
 */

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

const friendGameItem = (moves, black = "bob") => ({
	game_id: { S: `game-${moves}` },
	white_player_id: { S: "alice" },
	black_player_id: { S: black },
	moves: { S: moves ? moves.split(" ") : [] }, // PARSED, AS retrieveGame HANDS IT TO finishClosedGame
	start_params: { S: JSON.stringify({ color: "w" }) },
});

test("both players' totals change", async () => {
	await addToRecords(friendGameItem("e4 e5"), "w");
	assert.equal(peek("user_db", "alice").friend_wins.N, "1");
	assert.equal(peek("user_db", "bob").friend_losses.N, "1");
});

test("a draw adds a draw to both players", async () => {
	await addToRecords(friendGameItem("e4 e5"), "draw");
	assert.equal(peek("user_db", "alice").friend_draws.N, "1");
	assert.equal(peek("user_db", "bob").friend_draws.N, "1");
});

test("an AI game only changes the player's AI totals", async () => {
	await addToRecords(friendGameItem("e4 e5", "CHESS_AI"), "b");
	const alice = peek("user_db", "alice");
	assert.equal(alice.ai_losses.N, "1");
	assert.equal(alice.friend_losses, undefined);
	assert.equal(peek("user_db", "CHESS_AI"), undefined);
});

test("a card game or a game with no moves changes nothing", async () => {
	await addToRecords({ ...friendGameItem("e4 e5"), mode: { S: "cards" } }, "w");
	await addToRecords(friendGameItem(""), "w");
	assert.equal(peek("user_db", "alice").friend_wins, undefined);
	assert.equal(peek("user_db", "bob").friend_losses, undefined);
});

test("two games ending at once are both counted", async () => {
	await Promise.all([addToRecords(friendGameItem("e4 e5"), "w"), addToRecords(friendGameItem("d4 d5"), "w")]);
	assert.equal(peek("user_db", "alice").friend_wins.N, "2");
});

test("a player whose row is gone gets no new row", async () => {
	fakeDynamo.reset();
	signIn("alice");
	await addToRecords(friendGameItem("e4 e5"), "b");
	assert.equal(peek("user_db", "bob"), undefined);
	assert.equal(peek("user_db", "alice").friend_losses.N, "1");
});

test("a guest's AI game sends no update (they have no row)", async () => {
	const writes = mock.method(DynamoDB.prototype, "updateItem");
	const guestGame = (guestId) => ({ ...friendGameItem("e4 e5", "CHESS_AI"), game_id: { S: "guest-1" }, white_player_id: { S: guestId } });
	await addToRecords(guestGame("guest-1"), "w");
	await addToRecords(guestGame("GUEST_USER"), "b"); // OLDER GUEST GAMES
	writes.mock.restore();
	assert.equal(writes.mock.callCount(), 0);
});

test("a failed write is logged, not thrown", async () => {
	const failing = mock.method(DynamoDB.prototype, "updateItem", async () => { throw fakeDynamo.dynamoError("ProvisionedThroughputExceededException", "Throughput exceeded"); });
	const logged = mock.method(console, "log", () => {});
	await addToRecords(friendGameItem("e4 e5"), "w");
	const lines = logged.mock.calls.map((call) => call.arguments[0]);
	logged.mock.restore();
	failing.mock.restore();
	assert.ok(lines.some((line) => /^RECORD FAILED game-e4 e5: Throughput exceeded/.test(line)));
	assert.equal(lines.length, 2); // ONE LINE PER PLAYER, THE SECOND STILL TRIED
});
