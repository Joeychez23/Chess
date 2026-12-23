/*
 *  review.test.js  --  data service tests
 *	Game Review: POST & GET /games/:gameId/review, the chess server's finished review saved once on a closed game, in its own review#<id> item
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const service = require("../helpers/service.js");
const fakeDynamo = require("../helpers/fakeDynamo.js");
const db = require("../../db/index.js");
const { saveReview, loadReview, deleteReview } = require("../../db/db.review.js");

service.useService();

const MOVES = ["e4", "e5", "Nf3"];

/**
 * @description Records the review saves (db/db.review.js writeReview's transactions, which put a review# item) for one test
 * @return {[array]} sent [the saves' params, as they happen]
 */
function spyReviewSaves(t) {
	const sent = [];
	const write = DynamoDB.prototype.transactWriteItems;
	t.mock.method(DynamoDB.prototype, "transactWriteItems", async (params) => {
		if (params.TransactItems.some((item) => item.Put?.Item.game_id.S.startsWith("review#"))) { sent.push(params); }
		return write(params);
	});
	return sent;
}

const reviewOf = (plies, extra = {}) => ({
	version: 1,
	positions: Array.from({ length: plies + 1 }, () => ({ eval: 20, mate: null, winChance: 52, best: "e2e4" })),
	labels: Array.from({ length: plies }, () => "best"),
	white: { accuracy: 90, inaccuracy: 0, mistake: 0, blunder: 0 },
	black: { accuracy: 80, inaccuracy: 1, mistake: 0, blunder: 0 },
	...extra,
});

// A game item with MOVES played, CLOSED unless open: true
async function game(gameId, white, black, { open, cards } = {}) {
	await db.initializeGame(gameId, white, black, 3, { start_params: { color: "w" }, ...(cards ? { cards: { state: "{}", fen: "8/8/8/8/8/8/8/K6k w - - 0 1" } } : {}) });
	fakeDynamo.poke("chess_db", gameId, { moves: { S: JSON.stringify(MOVES) }, ...(open ? {} : { state: { S: "CLOSED" }, winner: { S: "w" }, reason: { S: "forfeit" } }) });
}

/**
 * @description POST /games/:gameId/review through the running service, as a player when one is given ({ id })
 * @return {[object]} res [{ http: the HTTP status, body: the JSON answer }]
 */
async function post(gameId, body, player) {
	const { http, ...answer } = await service.call("POST", `/games/${gameId}/review`, { body, as: player && service.player(player.id) });
	return { http, body: answer };
}

// GET /games/:gameId/review, the same way
async function get(gameId, player) {
	const { http, ...answer } = await service.call("GET", `/games/${gameId}/review`, { as: player && service.player(player.id) });
	return { http, body: answer };
}

test("a player is refused", async () => {
	await game("game1", "alice", "CHESS_AI");
	const refused = await post("game1", { review: reviewOf(MOVES.length) }, { id: "alice" });
	assert.equal(refused.http, 403);
	assert.equal(refused.body.message, "Not for a player");
	assert.equal(fakeDynamo.peek("chess_db", "game1").review, undefined);
});

test("an open game, a missing game and a cards game are refused", async (t) => {
	const sent = spyReviewSaves(t);
	await game("open1", "alice", "CHESS_AI", { open: true });
	await game("cards1", "alice", "CHESS_AI", { cards: true });
	assert.equal((await post("open1", { review: reviewOf(MOVES.length) })).http, 409);
	assert.equal((await post("nogame", { review: reviewOf(MOVES.length) })).http, 404);
	assert.equal((await post("cards1", { review: reviewOf(MOVES.length) })).http, 400);
	assert.equal(sent.length, 0);
});

test("a review whose positions don't match the moves is refused", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	const long = reviewOf(MOVES.length);
	long.positions[0].best = "x".repeat(100000);
	for (const review of [
		reviewOf(MOVES.length + 1), reviewOf(MOVES.length - 1), reviewOf(MOVES.length, { version: 2 }), reviewOf(MOVES.length, { labels: ["best"] }),
		reviewOf(MOVES.length, { positions: "nope" }), long, undefined, "review",
	]) {
		const refused = await post("game1", { review });
		assert.equal(refused.http, 400, JSON.stringify(review)?.slice(0, 80));
		assert.equal(refused.body.message, "Invalid review");
	}
	assert.equal(sent.length, 0);
});

test("a review is saved in its own item, the game only says reviewed; the game's expireAt is copied, never changed", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	await game("guest1", "guest1", "CHESS_AI");
	const expiries = ["game1", "guest1"].map((id) => fakeDynamo.peek("chess_db", id).expireAt);
	const review = reviewOf(MOVES.length);
	for (const id of ["game1", "guest1"]) {
		const saved = await post(id, { review });
		assert.equal(saved.http, 200);
		assert.deepEqual(saved.body.review, review);
	}
	assert.equal(sent.length, 2);
	["game1", "guest1"].forEach((id, i) => {
		const item = fakeDynamo.peek("chess_db", id);
		assert.equal(item.review, undefined);
		assert.deepEqual(item.reviewed, { BOOL: true });
		assert.deepEqual(item.expireAt, expiries[i]);
		const own = fakeDynamo.peek("chess_db", `review#${id}`);
		assert.deepEqual(JSON.parse(own.review.S), review);
		assert.deepEqual(own.expireAt, expiries[i]); // TTL TAKES BOTH TOGETHER, OR NEITHER
	});
});

test("a game read says reviewed without the review; GET answers the review, 404 when there is none", async () => {
	await game("game1", "alice", "CHESS_AI");
	assert.equal((await get("game1")).http, 404);
	const review = reviewOf(MOVES.length);
	await post("game1", { review });
	const gameData = (await db.retrieveGame("game1", true)).game_data;
	assert.deepEqual(gameData.reviewed, { BOOL: true });
	assert.equal(gameData.review, undefined);
	const read = await get("game1");
	assert.equal(read.http, 200);
	assert.deepEqual(read.body.review, review);
	assert.equal((await get("game1", { id: "alice" })).http, 403); // ONLY THE CHESS SERVER
});

test("a second save answers 200 with the first review", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	const first = reviewOf(MOVES.length);
	await post("game1", { review: first });
	const items = [fakeDynamo.peek("chess_db", "game1"), fakeDynamo.peek("chess_db", "review#game1")];
	const again = await post("game1", { review: reviewOf(MOVES.length, { white: { accuracy: 1, inaccuracy: 9, mistake: 9, blunder: 9 } }) });
	assert.equal(again.http, 200);
	assert.deepEqual(again.body.review, first);
	assert.equal(sent.length, 1); // THE READ SAW reviewed, NO SECOND WRITE
	assert.deepEqual([fakeDynamo.peek("chess_db", "game1"), fakeDynamo.peek("chess_db", "review#game1")], items);
});

test("a save that loses the race answers the review that won", async () => {
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data; // READ BEFORE THE OTHER SAVE
	const first = reviewOf(MOVES.length);
	assert.equal(await saveReview(gameData, first), true);
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length, { version: 1, labels: ["", "", ""] })), false);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "review#game1").review.S), first);
	assert.deepEqual((await post("game1", { review: reviewOf(MOVES.length) })).body.review, first);
});

test("a review saved on the game item before moves to its own item on its first read, and a save keeps it", async () => {
	await game("game1", "alice", "CHESS_AI");
	const old = reviewOf(MOVES.length);
	fakeDynamo.poke("chess_db", "game1", { review: { S: JSON.stringify(old) } });
	const gameData = (await db.retrieveGame("game1", true)).game_data;
	assert.deepEqual(gameData.reviewed, { BOOL: true }); // THE READ DOESN'T CARRY IT
	assert.equal(gameData.review, undefined);
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length)), false); // NEVER A SECOND REVIEW
	assert.deepEqual((await post("game1", { review: reviewOf(MOVES.length) })).body.review, old);
	const item = fakeDynamo.peek("chess_db", "game1");
	assert.equal(item.review, undefined);
	assert.deepEqual(item.reviewed, { BOOL: true });
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "review#game1").review.S), old);
	assert.deepEqual(await loadReview("game1"), old); // READ AGAIN FROM ITS OWN ITEM
});

test("a moved review that another read moved first is still answered", async () => {
	await game("game1", "alice", "CHESS_AI");
	const old = reviewOf(MOVES.length);
	fakeDynamo.poke("chess_db", "game1", { review: { S: JSON.stringify(old) } });
	const [a, b] = await Promise.all([loadReview("game1"), loadReview("game1")]);
	assert.deepEqual(a, old);
	assert.deepEqual(b, old);
	assert.equal(fakeDynamo.peek("chess_db", "game1").review, undefined);
});

test("erasing a player deletes their AI game's review item with the game", async () => {
	await game("game1", "alice", "CHESS_AI");
	await post("game1", { review: reviewOf(MOVES.length) });
	await db.eraseGamesOf("alice");
	assert.equal(fakeDynamo.peek("chess_db", "game1"), undefined);
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined);
});

test("a review save that meets another write at once is tried once more", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data;
	fakeDynamo.failTransactionWrite("game1", 1); // ONLY THE FIRST TRY MEETS THE OTHER WRITE
	const review = reviewOf(MOVES.length);
	assert.equal(await saveReview(gameData, review), true);
	assert.equal(sent.length, 2);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "review#game1").review.S), review);
});

test("a review save that keeps meeting other writes is tried twice, then answers not saved", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data;
	fakeDynamo.failTransactionWrite("game1");
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length)), false);
	assert.equal(sent.length, 2);
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined);
});

test("a review on the game item that can't be moved yet is still answered from the game item", async () => {
	await game("game1", "alice", "CHESS_AI");
	const old = reviewOf(MOVES.length);
	fakeDynamo.poke("chess_db", "game1", { review: { S: JSON.stringify(old) } });
	fakeDynamo.failTransactionWrite("game1");
	assert.deepEqual(await loadReview("game1"), old);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "game1").review.S), old); // LEFT FOR THE NEXT READ TO MOVE
});

test("a game that says reviewed but whose review item is gone saves the new review", async () => {
	await game("game1", "alice", "CHESS_AI");
	await post("game1", { review: reviewOf(MOVES.length) });
	await deleteReview("game1");
	assert.equal((await get("game1")).http, 404);
	const review = reviewOf(MOVES.length, { white: { accuracy: 70, inaccuracy: 1, mistake: 1, blunder: 0 } });
	const saved = await post("game1", { review });
	assert.equal(saved.http, 200);
	assert.deepEqual(saved.body.review, review);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "review#game1").review.S), review);
	assert.deepEqual(fakeDynamo.peek("chess_db", "game1").reviewed, { BOOL: true });
});

test("a review on the game item moved after its game was set to expire waits for the next read, which copies the new expireAt", async (t) => {
	await game("game1", "alice", "CHESS_AI");
	const old = reviewOf(MOVES.length);
	fakeDynamo.poke("chess_db", "game1", { review: { S: JSON.stringify(old) }, expireAt: undefined }); // READ WITH NO expireAt
	const write = DynamoDB.prototype.transactWriteItems;
	let expired = false;
	t.mock.method(DynamoDB.prototype, "transactWriteItems", async (params) => {
		if (!expired) { expired = true; fakeDynamo.poke("chess_db", "game1", { expireAt: { N: "1999999999" } }); } // A DROPPED AI GAME SET TO EXPIRE BETWEEN THE READ & THE MOVE
		return write(params);
	});
	assert.deepEqual(await loadReview("game1"), old); // ANSWERED FROM THE GAME ITEM
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined); // THE MOVE LOST, NO REVIEW ITEM WITHOUT THE EXPIRY
	assert.deepEqual(await loadReview("game1"), old);
	assert.deepEqual(fakeDynamo.peek("chess_db", "review#game1").expireAt, { N: "1999999999" });
	assert.equal(fakeDynamo.peek("chess_db", "game1").review, undefined);
});

test("an erase that stops before the game's delete leaves no review item behind it, and the next run deletes the game", async (t) => {
	await game("game1", "alice", "CHESS_AI");
	await post("game1", { review: reviewOf(MOVES.length) });
	const remove = DynamoDB.prototype.deleteItem;
	t.mock.method(DynamoDB.prototype, "deleteItem", async (params) => {
		if (params.Key.game_id?.S == "game1") { throw new Error("DynamoDB down"); }
		return remove(params);
	});
	await assert.rejects(db.eraseGamesOf("alice"), /DynamoDB down/);
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined); // NO ORPHAN: THE GAME STILL FINDS THE NEXT RUN
	t.mock.restoreAll();
	await db.eraseGamesOf("alice");
	assert.equal(fakeDynamo.peek("chess_db", "game1"), undefined);
});

test("a game set to expire after its read isn't reviewed without the expiry: the save loses, nothing is written", async () => {
	await game("game1", "alice", "CHESS_AI");
	fakeDynamo.poke("chess_db", "game1", { expireAt: undefined });
	const gameData = (await db.retrieveGame("game1", true)).game_data; // NO expireAt WHEN READ
	fakeDynamo.poke("chess_db", "game1", { expireAt: { N: "1999999999" } }); // A DROPPED AI GAME SET TO EXPIRE SINCE
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length)), false);
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined);
	assert.equal(await saveReview((await db.retrieveGame("game1", true)).game_data, reviewOf(MOVES.length)), true); // READ AGAIN, IT SAVES
	assert.deepEqual(fakeDynamo.peek("chess_db", "review#game1").expireAt, { N: "1999999999" });
});


test("a game no longer closed since its read isn't reviewed: the save loses, nothing is written", async () => {
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data; // CLOSED WHEN READ
	fakeDynamo.poke("chess_db", "game1", { state: { S: "OPEN" } });
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length)), false);
	assert.equal(fakeDynamo.peek("chess_db", "review#game1"), undefined);
	assert.equal(fakeDynamo.peek("chess_db", "game1").reviewed, undefined);
});

test("a POST whose save loses to another save landing after its read answers 200 with the review that won", async (t) => {
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data;
	const won = reviewOf(MOVES.length, { white: { accuracy: 70, inaccuracy: 1, mistake: 1, blunder: 0 } });
	const write = DynamoDB.prototype.transactWriteItems;
	let raced = false;
	let written = 0;
	t.mock.method(DynamoDB.prototype, "transactWriteItems", async (params) => {
		if (!raced) { raced = true; assert.equal(await saveReview(gameData, won), true); } // THE OTHER SAVE LANDS AFTER THE CONTROLLER'S READ, JUST BEFORE ITS WRITE
		const answer = await write(params);
		written++; // ONLY A WRITE THAT LANDED COUNTS
		return answer;
	});
	const lost = await post("game1", { review: reviewOf(MOVES.length) });
	assert.equal(raced, true);
	assert.equal(lost.http, 200);
	assert.deepEqual(lost.body.review, won);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "review#game1").review.S), won);
	assert.equal(written, 1); // ONLY THE WINNING SAVE LANDED: THE CONTROLLER'S OWN WRITE WAS REFUSED
	assert.deepEqual(fakeDynamo.peek("chess_db", "game1").reviewed, { BOOL: true });
});

test("an 80 KB review body reaches the route, a bigger one is refused (413), and other routes still take only 16 KB", async () => {
	await game("game1", "alice", "CHESS_AI");
	const big = reviewOf(MOVES.length);
	big.positions[0].best = "x".repeat(80000); // ~80 KB, UNDER REVIEW_LENGTH
	const saved = await post("game1", { review: big });
	assert.equal(saved.http, 200);
	assert.deepEqual(saved.body.review, big);
	const over = reviewOf(MOVES.length);
	over.positions[0].best = "x".repeat(140 * 1024);
	const refused = await post("game1", { review: over });
	assert.equal(refused.http, 413);
	assert.equal(refused.body.message, "Body is too large");
	assert.equal((await service.call("POST", "/games/game1/flag", { body: { review: big } })).http, 413);
});
