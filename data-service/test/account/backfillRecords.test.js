/*
 *  backfillRecords.test.js  --  data service tests
 *	Records Backfill (scripts/backfillRecords.js)
 *  Totals from each player's finished games, the rating board for 10+ rated games, and a second run that changes nothing.
 *  Runs against a stub connection over two Maps: never a real DynamoDB client (the local credentials reach the live tables)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { backfill } = require("../../scripts/backfillRecords.js");
const { RECORD_FIELDS } = require("../../utils/record.js");
const { dynamoError } = require("../helpers/fakeDynamo.js");

/* ---------------------------------------------------------------- */
// Stub Connection
/* ---------------------------------------------------------------- */

const conditionFailed = () => dynamoError("ConditionalCheckFailedException", "The conditional request failed");

/**
 * @description A stub of the three DynamoDB calls the backfill makes, over a user_db Map & a chess_db Map
 * @param  {[object]} options [{ pageSize: scan items per page, unprocessedOnce: leave the first key of the first batch get unread }]
 * @return {[object]} stub [{ connection, users, games, updates, batchSizes }]
 */
function stubConnection({ pageSize = 2, unprocessedOnce = false } = {}) {
	const users = new Map();
	const games = new Map();
	const updates = [];
	const batchSizes = [];
	let leftOne = !unprocessedOnce;

	const connection = {
		async scan(params) {
			assert.equal(params.TableName, "user_db");
			assert.equal(params.FilterExpression, "NOT begins_with(user_id, :claim)");
			const claim = params.ExpressionAttributeValues[":claim"].S;
			const ids = [...users.keys()].sort();
			const start = params.ExclusiveStartKey ? ids.indexOf(params.ExclusiveStartKey.user_id.S) + 1 : 0;
			const pageIds = ids.slice(start, start + pageSize);
			const done = start + pageSize >= ids.length;
			return {
				Items: pageIds.filter((id) => !id.startsWith(claim)).map((id) => structuredClone(users.get(id))),
				...(done ? {} : { LastEvaluatedKey: { user_id: { S: pageIds[pageIds.length - 1] } } })
			};
		},
		async batchGetItem(params) {
			const request = params.RequestItems.chess_db;
			const ids = request.Keys.map((key) => key.game_id.S);
			if (ids.length > 100) { throw new Error("Too many items requested for the BatchGetItem call"); }
			if (new Set(ids).size != ids.length) { throw new Error("Provided list of item keys contains duplicates"); }
			batchSizes.push(ids.length);
			let readIds = ids;
			let UnprocessedKeys = {};
			if (!leftOne && ids.length > 1) {
				leftOne = true;
				readIds = ids.slice(1);
				UnprocessedKeys = { chess_db: { Keys: [request.Keys[0]] } };
			}
			return { Responses: { chess_db: readIds.filter((id) => games.has(id)).map((id) => structuredClone(games.get(id))) }, UnprocessedKeys };
		},
		async updateItem(params) {
			assert.equal(params.TableName, "user_db");
			updates.push(params);
			const id = params.Key.user_id.S;
			const row = users.get(id);
			assert.equal(params.ConditionExpression, "attribute_exists(user_id) AND attribute_not_exists(record_backfilled)");
			if (!row || row.record_backfilled) { throw conditionFailed(); }
			const values = params.ExpressionAttributeValues;
			const [, setPart = "", addPart = ""] = params.UpdateExpression.match(/^SET (.+?)(?: ADD (.+))?$/) || [];
			assert.ok(setPart, `unparsed update: ${params.UpdateExpression}`);
			for (const clause of setPart.split(", ")) {
				const [name, value] = clause.split(" = ");
				row[name] = values[value];
			}
			for (const clause of addPart ? addPart.split(", ") : []) {
				const [name, value] = clause.split(" ");
				row[name] = { N: `${(Number(row[name]?.N) || 0) + Number(values[value].N)}` };
			}
		}
	};
	return { connection, users, games, updates, batchSizes };
}

/* ---------------------------------------------------------------- */
// Fixtures
/* ---------------------------------------------------------------- */

const player = (id, closedIds, ratedGames) => ({
	user_id: { S: id },
	username: { S: id },
	closed_games: { S: JSON.stringify(closedIds) },
	...(ratedGames === undefined ? {} : { rated_games: { N: `${ratedGames}` } })
});
const closedGame = (id, white, black, winner, extra = {}) => ({
	game_id: { S: id }, white_player_id: { S: white }, black_player_id: { S: black },
	moves: { S: '["e4","e5"]' }, state: { S: "CLOSED" }, winner: { S: winner }, ...extra
});

/**
 * @description alice: 2 friend wins over bob, 1 AI loss, 1 card game, 1 game the TTL deleted, 10 rated games. bob: 9 rated games. Plus alice's username claim row
 */
function seed(stub) {
	stub.games.set("g1", closedGame("g1", "alice", "bob", "w"));
	stub.games.set("g2", closedGame("g2", "bob", "alice", "b"));
	stub.games.set("g3", closedGame("g3", "alice", "CHESS_AI", "b"));
	stub.games.set("g4", closedGame("g4", "alice", "bob", "w", { mode: { S: "cards" } }));
	stub.users.set("alice", player("alice", ["g1", "g2", "g3", "g4", "gone"], 10));
	stub.users.set("bob", player("bob", ["g1", "g2", "g4"], 9));
	stub.users.set("username#alice", { user_id: { S: "username#alice" }, owner_id: { S: "alice" }, username: { S: "alice" } });
	return stub;
}

const recordOf = (row) => Object.fromEntries(RECORD_FIELDS.filter((field) => row[field]).map((field) => [field, row[field].N]));

/* ---------------------------------------------------------------- */
// Tests
/* ---------------------------------------------------------------- */

test("a player's finished games become their totals", async () => {
	const stub = seed(stubConnection());
	await backfill(stub.connection);
	assert.deepEqual(recordOf(stub.users.get("alice")), { friend_wins: "2", ai_losses: "1" });
	assert.deepEqual(recordOf(stub.users.get("bob")), { friend_losses: "2" });
	const aliceUpdate = stub.updates.find((params) => params.Key.user_id.S == "alice");
	const named = RECORD_FIELDS.filter((field) => aliceUpdate.UpdateExpression.includes(field));
	assert.deepEqual(named, ["friend_wins", "ai_losses"]); // zero totals aren't in the expression
	assert.equal(stub.users.get("alice").record_backfilled.BOOL, true);
});

test("a player with 10 rated games joins the rating board, one with 9 doesn't", async () => {
	const stub = seed(stubConnection());
	await backfill(stub.connection);
	assert.equal(stub.users.get("alice").board.S, "rating");
	assert.equal(stub.users.get("bob").board, undefined);
});

test("username claim rows are left alone", async () => {
	const stub = seed(stubConnection());
	const claim = structuredClone(stub.users.get("username#alice"));
	assert.deepEqual(await backfill(stub.connection), { updated: 2, skipped: 0 });
	assert.ok(stub.updates.every((params) => !params.Key.user_id.S.startsWith("username#")));
	assert.deepEqual(stub.users.get("username#alice"), claim);
});

test("a player with no games is marked done with nothing added", async () => {
	const stub = stubConnection();
	stub.users.set("dan", player("dan", []));
	assert.deepEqual(await backfill(stub.connection), { updated: 1, skipped: 0 });
	assert.deepEqual(recordOf(stub.users.get("dan")), {});
	assert.equal(stub.users.get("dan").record_backfilled.BOOL, true);
	assert.equal(stub.batchSizes.length, 0);
});

test("a second run changes nothing", async () => {
	const stub = seed(stubConnection());
	await backfill(stub.connection);
	const before = structuredClone([...stub.users]);
	assert.deepEqual(await backfill(stub.connection), { updated: 0, skipped: 2 });
	assert.deepEqual([...stub.users], before);
});

test("more than 100 finished games are read in pages", async () => {
	const stub = stubConnection();
	const ids = Array.from({ length: 150 }, (_, i) => `c${i}`);
	for (const id of ids) { stub.games.set(id, closedGame(id, "carol", "bob", "w")); }
	stub.users.set("carol", player("carol", [...ids, "c0"], 30)); // a repeated id is read once (a batch get refuses duplicates)
	await backfill(stub.connection);
	assert.deepEqual(stub.batchSizes, [100, 50]);
	assert.equal(stub.users.get("carol").friend_wins.N, "150");
});

test("keys DynamoDB didn't get to are read again", async () => {
	const stub = seed(stubConnection({ unprocessedOnce: true }));
	await backfill(stub.connection);
	assert.deepEqual(stub.batchSizes.slice(0, 2), [5, 1]); // alice's g1 is left unread, then read alone
	assert.deepEqual(recordOf(stub.users.get("alice")), { friend_wins: "2", ai_losses: "1" });
	assert.deepEqual(recordOf(stub.users.get("bob")), { friend_losses: "2" });
});

test("a game on a player's list they aren't in isn't counted", async () => {
	const stub = seed(stubConnection());
	stub.games.set("g5", closedGame("g5", "bob", "carol", "w"));
	stub.users.set("alice", player("alice", ["g1", "g2", "g3", "g4", "gone", "g5"], 10));
	await backfill(stub.connection);
	assert.deepEqual(recordOf(stub.users.get("alice")), { friend_wins: "2", ai_losses: "1" });
});
