/*
 *  review.test.js  --  data service tests
 *	Game Review: POST /games/:gameId/review, the chess server's finished review saved once on a closed game
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const service = require("../helpers/service.js");
const fakeDynamo = require("../helpers/fakeDynamo.js");
const db = require("../../db/index.js");
const { saveReview } = require("../../db/db.review.js");

service.useService();

const MOVES = ["e4", "e5", "Nf3"];

/**
 * @description Records the review saves (UpdateItems that set review) for one test. Keyed to db/db.review.js saveReview's UpdateExpression naming review
 * @return {[array]} sent [the saves' params, as they happen]
 */
function spyReviewSaves(t) {
	const sent = [];
	const update = DynamoDB.prototype.updateItem;
	t.mock.method(DynamoDB.prototype, "updateItem", async (params) => {
		if (/\breview\b/.test(params.UpdateExpression)) { sent.push(params); }
		return update(params);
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

test("a review is saved as a JSON string and never touches expireAt, a signed-in player's game or a guest's", async (t) => {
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
	for (const params of sent) {
		assert.equal(params.UpdateExpression, "SET review = :review");
		assert.match(params.ConditionExpression, /attribute_not_exists\(review\)/);
		assert.doesNotMatch(JSON.stringify(params), /expireAt|REMOVE/);
	}
	["game1", "guest1"].forEach((id, i) => {
		const item = fakeDynamo.peek("chess_db", id);
		assert.deepEqual(JSON.parse(item.review.S), review);
		assert.deepEqual(item.expireAt, expiries[i]);
	});
});

test("a second save answers 200 with the first review", async (t) => {
	const sent = spyReviewSaves(t);
	await game("game1", "alice", "CHESS_AI");
	const first = reviewOf(MOVES.length);
	await post("game1", { review: first });
	const item = fakeDynamo.peek("chess_db", "game1");
	const again = await post("game1", { review: reviewOf(MOVES.length, { white: { accuracy: 1, inaccuracy: 9, mistake: 9, blunder: 9 } }) });
	assert.equal(again.http, 200);
	assert.deepEqual(again.body.review, first);
	assert.equal(sent.length, 1); // THE READ FOUND IT, NO SECOND WRITE
	assert.deepEqual(fakeDynamo.peek("chess_db", "game1"), item);
});

test("a save that loses the race answers the review that won", async () => {
	await game("game1", "alice", "CHESS_AI");
	const gameData = (await db.retrieveGame("game1", true)).game_data; // READ BEFORE THE OTHER SAVE
	const first = reviewOf(MOVES.length);
	assert.equal(await saveReview(gameData, first), true);
	assert.equal(await saveReview(gameData, reviewOf(MOVES.length, { version: 1, labels: ["", "", ""] })), false);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", "game1").review.S), first);
});
