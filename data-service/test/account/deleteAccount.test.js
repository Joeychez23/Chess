/*
 *  deleteAccount.test.js  --  data service tests
 *	Delete my account erases all of a player's data (controllers/userController.js deleteMe, db/db.erase.js)
 *  Their games are found by a scan of chess_db, not their row's lists: friend games lose their name, chat & id, AI games go,
 *  their reports go and their id leaves other players' blocked lists. A failed scan or save keeps the row so the delete can run again
 *
 */

require("../helpers/env.js");
const { test, describe, mock } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke, client, dynamoError } = service;
const db = require("../../db/index.js");
const { WRITE_GROUP } = require("../../utils/dynamo.js");

useService();

const { alice } = players;
const DELETED = "DELETED_PLAYER";

// A finished game made straight in chess_db, on nobody's lists (as one that fell off closed_games past 500)
const putGame = (gameId, white, black, extra = {}) => client.putItem({ TableName: "chess_db", Item: {
	game_id: { S: gameId }, state: { S: "CLOSED" }, winner: { S: "w" }, reason: { S: "checkmate" },
	white_player_id: { S: white }, black_player_id: { S: black }, ...extra
} });
const signIn = () => call("GET", "/users/me", { as: alice }); // Makes alice's row
const deleteMe = () => call("POST", "/users/me/delete", { as: alice });

test("a friend game off their lists loses their name and their chat messages", async () => {
	await signIn();
	const chat = [{ c: "w", t: 1, m: "from alice" }, { c: "b", t: 2, m: "from bob" }];
	await putGame("old1", "alice", "bob", { white_name: { S: "Alice" }, black_name: { S: "Bobby" }, chat: { S: JSON.stringify(chat) } });
	assert.deepEqual(JSON.parse(peek("user_db", "alice").closed_games.S), []);

	assert.equal((await deleteMe()).status, 200);
	const game = peek("chess_db", "old1");
	assert.equal(game.white_name.S, "Deleted player");
	assert.equal(game.black_name.S, "Bobby");
	assert.deepEqual(JSON.parse(game.chat.S).map((message) => message.m), ["from bob"]);
});

test("their seat fields get the deleted id, their offers are removed, the other player's are kept", async () => {
	await signIn();
	await putGame("old1", "bob", "alice", { inviter_id: { S: "alice" }, rematch_player_id: { S: "alice" }, draw_offer_player_id: { S: "alice" }, takeback_player_id: { S: "alice" } });
	await putGame("old2", "alice", "bob", { inviter_id: { S: "bob" }, rematch_player_id: { S: "bob" } });

	assert.equal((await deleteMe()).status, 200);
	const first = peek("chess_db", "old1");
	assert.equal(first.white_player_id.S, "bob");
	for (const field of ["black_player_id", "inviter_id"]) { assert.equal(first[field].S, DELETED, field); }
	for (const field of ["rematch_player_id", "draw_offer_player_id", "takeback_player_id"]) { assert.equal(first[field], undefined, field); }
	const second = peek("chess_db", "old2");
	assert.equal(second.white_player_id.S, DELETED);
	assert.equal(second.inviter_id.S, "bob");
	assert.equal(second.rematch_player_id.S, "bob");
	assert.ok(!JSON.stringify(peek("chess_db", "old1")).includes("\"alice\""));
});

test("their AI games are deleted, on their lists or not, other players' are kept", async () => {
	await signIn();
	await db.initializeGame("listed", "alice", "CHESS_AI", 3, { start_params: { color: "w" } });
	await call("POST", "/games/listed/forfeit", { as: alice });
	await putGame("unlisted", "CHESS_AI", "alice", { ai_level: { N: "3" } });
	await putGame("bobs", "bob", "CHESS_AI", { ai_level: { N: "3" } });

	assert.equal((await deleteMe()).status, 200);
	assert.equal(peek("chess_db", "listed"), undefined);
	assert.equal(peek("chess_db", "unlisted"), undefined);
	assert.ok(peek("chess_db", "bobs"));
});

test("a friend game whose other player was already deleted is deleted", async () => {
	await signIn();
	await putGame("both", DELETED, "alice", { white_name: { S: "Deleted player" }, black_name: { S: "Alice" } });
	await putGame("link", "alice", "OPEN_SEAT", { white_name: { S: "Alice" } }); // A challenge link nobody joined

	assert.equal((await deleteMe()).status, 200);
	assert.equal(peek("chess_db", "both"), undefined);
	assert.equal(peek("chess_db", "link"), undefined);
});

test("reports by and about them are deleted, other reports are kept", async () => {
	await signIn();
	const report = (reportId, reporterId, reportedId) => db.saveReport({ report_id: reportId, game_id: "g", reporter: reporterId, reporter_id: reporterId, reported: reportedId, reported_id: reportedId, reported_color: "b", reason: "spam", note: "", messages: [] });
	await report("r1", "alice", "bob");
	await report("r2", "bob", "alice");
	await report("r3", "bob", "carol");

	assert.equal((await deleteMe()).status, 200);
	assert.equal(peek("report_db", "r1"), undefined);
	assert.equal(peek("report_db", "r2"), undefined);
	assert.ok(peek("report_db", "r3"));
});

test("another player's blocked list loses their id and keeps the rest", async () => {
	await signIn();
	await call("GET", "/users/me", { as: players.bob });
	await call("GET", "/users/me", { as: players.carol });
	poke("user_db", "bob", { friend_lists: { S: JSON.stringify({ friends: [], sent: [], received: [], blocked: ["carol", "alice"] }) } });

	assert.equal((await deleteMe()).status, 200);
	assert.deepEqual(JSON.parse(peek("user_db", "bob").friend_lists.S).blocked, ["carol"]);
	assert.equal(peek("user_db", "carol").friend_lists, undefined);
});

test("a failed scan of the games is a 500 and keeps the row, so the delete can run again", async (t) => {
	await signIn();
	await putGame("old1", "alice", "bob", { white_name: { S: "Alice" } });
	const scan = DynamoDB.prototype.scan;
	const failing = t.mock.method(DynamoDB.prototype, "scan", async function (params) {
		if (params.TableName == "chess_db") { throw dynamoError("ProvisionedThroughputExceededException", "Throughput exceeds the current capacity of your table"); }
		return scan.call(this, params);
	});
	assert.equal((await deleteMe()).http, 500);
	failing.mock.restore();
	assert.ok(peek("user_db", "alice"));
	assert.equal(peek("chess_db", "old1").white_player_id.S, "alice");

	assert.equal((await deleteMe()).status, 200);
	assert.equal(peek("user_db", "alice"), undefined);
	assert.equal(peek("chess_db", "old1").white_player_id.S, DELETED);
});

test("a rematch they asked for is gone and the opponent's rematch is refused, no row is made for the deleted side", async () => {
	await signIn();
	await call("GET", "/users/me", { as: players.bob });
	await db.closeGame((await db.initializeGame("old1", "alice", "bob", false, {})).game_data, "w", "checkmate");
	assert.equal((await call("POST", "/games/old1/rematch", { as: alice })).waiting, true);

	assert.equal((await deleteMe()).status, 200);
	const game = peek("chess_db", "old1");
	assert.equal(game.rematch_player_id, undefined);
	assert.equal(game.rematch_expires, undefined);
	const rematch = await call("POST", "/games/old1/rematch", { as: players.bob });
	assert.deepEqual([rematch.http, rematch.message], [403, "Rematch isn't available"]);
	assert.equal(peek("chess_db", "old1").rematch_player_id, undefined);
	assert.equal(peek("user_db", DELETED), undefined);
});

test("a game missing the other player's field is deleted and the delete still answers 200", async () => {
	await signIn();
	await client.putItem({ TableName: "chess_db", Item: { game_id: { S: "half" }, state: { S: "CLOSED" }, white_player_id: { S: "alice" } } });

	assert.equal((await deleteMe()).status, 200);
	assert.equal(peek("chess_db", "half"), undefined);
	assert.equal(peek("user_db", "alice"), undefined);
});

test("a scan of the games that comes back in two pages is read to the end", async (t) => {
	await signIn();
	await putGame("old1", "alice", "bob", { white_name: { S: "Alice" } });
	await putGame("old2", "bob", "alice", { black_name: { S: "Alice" } });
	const scan = DynamoDB.prototype.scan;
	const paged = t.mock.method(DynamoDB.prototype, "scan", async function (params) {
		if (params.TableName != "chess_db") { return scan.call(this, params); }
		const { Items } = await scan.call(this, params);
		const half = Math.ceil(Items.length / 2);
		return params.ExclusiveStartKey ? { Items: Items.slice(half) } : { Items: Items.slice(0, half), LastEvaluatedKey: { game_id: Items[half - 1].game_id } };
	});

	assert.equal((await deleteMe()).status, 200);
	assert.equal(paged.mock.calls.filter((c) => c.arguments[0].TableName == "chess_db").length, 2);
	for (const gameId of ["old1", "old2"]) {
		const game = peek("chess_db", gameId);
		for (const field of ["white_player_id", "black_player_id", "white_name", "black_name"]) { assert.notEqual(game[field]?.S?.toLowerCase(), "alice", `${gameId} ${field}`); }
	}
});

// Bob blocked alice: his row is the one Delete my account saves
async function bobBlocksAlice() {
	await signIn();
	await call("GET", "/users/me", { as: players.bob });
	poke("user_db", "bob", { friend_lists: { S: JSON.stringify({ friends: [], sent: [], received: [], blocked: ["alice"] }) } });
}

// Blocked list saves (SET friend_lists on bob's row) lose their race the first `times` tries
function blockedSavesLose(t, times) {
	const updateItem = DynamoDB.prototype.updateItem;
	let lost = 0;
	return t.mock.method(DynamoDB.prototype, "updateItem", async function (params) {
		if (params.TableName == "user_db" && params.Key.user_id.S == "bob" && params.UpdateExpression == "SET friend_lists = :lists" && lost < times) {
			lost++;
			throw dynamoError("ConditionalCheckFailedException", "The conditional request failed");
		}
		return updateItem.call(this, params);
	});
}

test("a blocked list save that loses its first race is read again and still loses their id", async (t) => {
	await bobBlocksAlice();
	const saves = blockedSavesLose(t, 1);

	assert.equal((await deleteMe()).status, 200);
	assert.equal(saves.mock.calls.filter((c) => c.arguments[0].Key.user_id.S == "bob").length, 2);
	assert.deepEqual(JSON.parse(peek("user_db", "bob").friend_lists.S).blocked, []);
	assert.equal(peek("user_db", "alice"), undefined);
});

test("a blocked list save that loses every race is a 500 and keeps the row, so the delete can run again", async (t) => {
	await bobBlocksAlice();
	const saves = blockedSavesLose(t, Infinity);

	assert.equal((await deleteMe()).http, 500);
	saves.mock.restore();
	assert.ok(peek("user_db", "alice"));
	assert.deepEqual(JSON.parse(peek("user_db", "bob").friend_lists.S).blocked, ["alice"]);

	assert.equal((await deleteMe()).status, 200);
	assert.deepEqual(JSON.parse(peek("user_db", "bob").friend_lists.S).blocked, []);
});

test("many AI games & puzzle attempts are all deleted, a few at a time", async () => {
	await signIn();
	for (let i = 0; i < 25; i++) {
		await putGame(`ai${i}`, "alice", "CHESS_AI", { ai_level: { N: "3" } });
		await client.putItem({ TableName: "puzzle_db", Item: { pk: { S: "u#alice" }, sk: { S: `a#${i}` } } });
	}
	const original = DynamoDB.prototype.deleteItem;
	let running = 0, most = 0;
	const deletes = mock.method(DynamoDB.prototype, "deleteItem", async function (...args) {
		most = Math.max(most, ++running);
		await new Promise((resolve) => setImmediate(resolve));
		try { return await original.apply(this, args); } finally { running--; }
	});
	const answer = await deleteMe();
	deletes.mock.restore();
	assert.equal(answer.status, 200);
	for (let i = 0; i < 25; i++) {
		assert.equal(peek("chess_db", `ai${i}`), undefined);
		assert.equal(peek("puzzle_db", `u#alice/a#${i}`), undefined);
	}
	assert.equal(most, WRITE_GROUP); // Not one after another & not all 25
});

describe("eraseGamesOf", () => {
	const finishGames = async (count) => {
		for (let i = 1; i <= count; i++) {
			const game = (await db.initializeGame(`game${i}`, "alice", "CHESS_AI", 3, {})).game_data;
			await db.closeGame(game, i % 2 ? "w" : "draw", i % 2 ? "checkmate" : "stalemate");
		}
	};

	test("Delete my account deletes the player's AI games, finished or open, and keeps their friend games", async () => {
		await finishGames(2);
		const friendGame = (await db.initializeGame("friend1", "alice", "bob", false, {})).game_data;
		await db.closeGame(friendGame, "w", "checkmate");
		await db.initializeGame("open1", "alice", "CHESS_AI", 3, {});

		await db.eraseGamesOf("alice");
		assert.equal(peek("chess_db", "game1"), undefined);
		assert.equal(peek("chess_db", "game2"), undefined);
		assert.equal(peek("chess_db", "open1"), undefined);
		assert.ok(peek("chess_db", "friend1"));
	});

	test("Delete my account replaces only the player's own name, in finished friend games", async () => {
		const asWhite = (await db.initializeGame("friend1", "alice", "bob", false, { names: { w: "Alice", b: "Bob" } })).game_data;
		await db.closeGame(asWhite, "w", "checkmate");
		const asBlack = (await db.initializeGame("friend2", "bob", "alice", false, { names: { w: "Bob", b: "Alice" } })).game_data;
		await db.closeGame(asBlack, "w", "checkmate");
		await db.initializeGame("ai1", "alice", "CHESS_AI", 3, {});

		await db.eraseGamesOf("alice");
		assert.equal(peek("chess_db", "friend1").white_name.S, "Deleted player");
		assert.equal(peek("chess_db", "friend1").black_name.S, "Bob");
		assert.equal(peek("chess_db", "friend2").white_name.S, "Bob");
		assert.equal(peek("chess_db", "friend2").black_name.S, "Deleted player");
		assert.equal(peek("chess_db", "ai1"), undefined);
	});
});
