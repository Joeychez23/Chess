/*
 *  fakeDynamo.test.js  --  data service tests
 *	The In-Memory DynamoDB (helpers/fakeDynamo.js)
 *  ADD in an update, duplicate keys in a batch get, the rating-board & live-games indexes, and the username-search index working as before
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();

const connection = fakeDynamo.client;

beforeEach(() => fakeDynamo.reset());

test("ADD creates a number and adds to it", async () => {
	await connection.putItem({ TableName: "user_db", Item: { user_id: { S: "alice" } } });
	const add = { TableName: "user_db", Key: { user_id: { S: "alice" } }, UpdateExpression: "ADD #field :one",
		ExpressionAttributeNames: { "#field": "friend_wins" }, ExpressionAttributeValues: { ":one": { N: "1" } } };
	await connection.updateItem(add);
	await connection.updateItem(add);
	assert.equal(fakeDynamo.peek("user_db", "alice").friend_wins.N, "2");
});

test("ADD after SET does both", async () => {
	await connection.putItem({ TableName: "user_db", Item: { user_id: { S: "alice" }, ai_wins: { N: "3" } } });
	await connection.updateItem({ TableName: "user_db", Key: { user_id: { S: "alice" } }, UpdateExpression: "SET #name = :name ADD #field :two",
		ExpressionAttributeNames: { "#name": "username", "#field": "ai_wins" }, ExpressionAttributeValues: { ":name": { S: "Alice" }, ":two": { N: "2" } } });
	const row = fakeDynamo.peek("user_db", "alice");
	assert.equal(row.username.S, "Alice");
	assert.equal(row.ai_wins.N, "5");
});

test("a batch get with the same key twice is rejected, like DynamoDB", async () => {
	await connection.putItem({ TableName: "chess_db", Item: { game_id: { S: "g1" } } });
	await assert.rejects(connection.batchGetItem({ RequestItems: { chess_db: { Keys: [{ game_id: { S: "g1" } }, { game_id: { S: "g1" } }] } } }),
		{ name: "ValidationException", message: "Provided list of item keys contains duplicates" });
});

test("the rating index lists only rows with board, highest rating first, by number", async () => {
	const row = (id, rating, board) => connection.putItem({ TableName: "user_db", Item: { user_id: { S: id }, username: { S: id }, rating: { N: `${rating}` }, rated_games: { N: "12" }, ...(board ? { board: { S: "rating" } } : {}) } });
	await row("a", 900, true); await row("b", 1500, true); await row("c", 1700, false);
	const page = await connection.query({ TableName: "user_db", IndexName: "rating-board", KeyConditionExpression: "board = :board",
		ExpressionAttributeValues: { ":board": { S: "rating" } }, ProjectionExpression: "username, rating, rated_games", ScanIndexForward: false, Limit: 50 });
	assert.deepEqual(page.Items.map((item) => item.username.S), ["b", "a"]); // 1500 before 900: numbers, not strings
	assert.deepEqual(page.Items[0], { username: { S: "b" }, rating: { N: "1500" }, rated_games: { N: "12" } });
});

// THIS PROVES THE FAKE ONLY, NOT REAL DYNAMODB: THE INDEX IS DEFINED IN terraform/modules/dynamodb, SO A CHANGE TO ITS KEYS OR PROJECTION
// NEEDS A CHECK AGAINST DYNAMODB LOCAL OR THE REAL TABLE
test("the live-games index returns only items with live, newest live_at first, with the limit", async () => {
	const game = (id, liveAt) => connection.putItem({ TableName: "chess_db", Item: { game_id: { S: id }, white_name: { S: "alice" }, black_name: { S: "bob" }, white_player_id: { S: "alice" },
		...(liveAt ? { live: { S: "friend" }, live_at: { N: `${liveAt}` } } : {}) } });
	await game("a", 900); await game("b", 1500); await game("c", 0); await game("d", 10000);
	const page = await connection.query({ TableName: "chess_db", IndexName: "live-games", KeyConditionExpression: "live = :live",
		ExpressionAttributeValues: { ":live": { S: "friend" } }, ProjectionExpression: "game_id, white_name, black_name", ScanIndexForward: false, Limit: 2 });
	assert.deepEqual(page.Items.map((item) => item.game_id.S), ["d", "b"]); // c HAS NO live, 10000 BEFORE 1500: NUMBERS
	assert.deepEqual(page.Items[0], { game_id: { S: "d" }, white_name: { S: "alice" }, black_name: { S: "bob" } });
});

test("the rating index honors Limit after sorting", async () => {
	for (const [id, rating] of [["a", 900], ["b", 1500], ["c", 1200]]) {
		await connection.putItem({ TableName: "user_db", Item: { user_id: { S: id }, username: { S: id }, rating: { N: `${rating}` }, board: { S: "rating" } } });
	}
	const page = await connection.query({ TableName: "user_db", IndexName: "rating-board", KeyConditionExpression: "board = :board",
		ExpressionAttributeValues: { ":board": { S: "rating" } }, ProjectionExpression: "username", ScanIndexForward: false, Limit: 2 });
	assert.deepEqual(page.Items.map((item) => item.username.S), ["b", "c"]);
});

test("the username search still finds names by prefix, in name order", async () => {
	const name = (id, searchName) => connection.putItem({ TableName: "user_db", Item: { user_id: { S: id }, username: { S: id }, search_group: { S: "al" }, search_name: { S: searchName } } });
	await name("username#alma", "alma"); await name("username#alice", "alice"); await name("username#alfred", "alfred");
	const page = await connection.query({ TableName: "user_db", IndexName: "username-search", KeyConditionExpression: "search_group = :search_group AND begins_with(search_name, :prefix)",
		ProjectionExpression: "username", ExpressionAttributeValues: { ":search_group": { S: "al" }, ":prefix": { S: "ali" } }, Limit: 10 });
	assert.deepEqual(page.Items, [{ username: { S: "username#alice" } }]);
	const all = await connection.query({ TableName: "user_db", IndexName: "username-search", KeyConditionExpression: "search_group = :search_group AND begins_with(search_name, :prefix)",
		ProjectionExpression: "username", ExpressionAttributeValues: { ":search_group": { S: "al" }, ":prefix": { S: "al" } }, Limit: 10 });
	assert.deepEqual(all.Items.map((item) => item.username.S), ["username#alfred", "username#alice", "username#alma"]);
});

test("a table with a range key: items by both keys, a query with no index from a sort key on, ascending, with the limit", async () => {
	const item = (pk, sk) => connection.putItem({ TableName: "puzzle_db", Item: { pk: { S: pk }, sk: { S: sk }, id: { S: `${pk}:${sk}` } } });
	await item("b#1500", "c0000000"); await item("b#1500", "10000000"); await item("b#1500", "80000000"); await item("b#1500", "f0000000"); await item("b#1550", "90000000");
	assert.equal((await connection.getItem({ TableName: "puzzle_db", Key: { pk: { S: "b#1500" }, sk: { S: "80000000" } } })).Item.id.S, "b#1500:80000000");
	assert.ok(fakeDynamo.peek("puzzle_db", "b#1500/10000000"));
	const page = await connection.query({ TableName: "puzzle_db", KeyConditionExpression: "pk = :pk AND sk >= :sk",
		ExpressionAttributeValues: { ":pk": { S: "b#1500" }, ":sk": { S: "50000000" } }, Limit: 2 });
	assert.deepEqual(page.Items, [{ pk: { S: "b#1500" }, sk: { S: "80000000" }, id: { S: "b#1500:80000000" } }, { pk: { S: "b#1500" }, sk: { S: "c0000000" }, id: { S: "b#1500:c0000000" } }]); // WHOLE ITEMS: NO ProjectionExpression
	const all = await connection.query({ TableName: "puzzle_db", KeyConditionExpression: "pk = :pk", ExpressionAttributeValues: { ":pk": { S: "b#1500" } }, ProjectionExpression: "sk" });
	assert.deepEqual(all.Items.map((found) => found.sk.S), ["10000000", "80000000", "c0000000", "f0000000"]);
	await connection.deleteItem({ TableName: "puzzle_db", Key: { pk: { S: "b#1500" }, sk: { S: "80000000" } } });
	assert.equal(fakeDynamo.peek("puzzle_db", "b#1500/80000000"), undefined);
	assert.ok(fakeDynamo.peek("puzzle_db", "b#1550/90000000"));
});
