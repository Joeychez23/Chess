/*
 *  reviewRoute.test.js  --  chess server tests
 *	Game Review (POST /api/chess/game/:gameId/review)
 *  A finished game's saved review, or the game queued for one & its progress. The data service's save is faked here:
 *  a saved review comes back on the game's next read, parsed like moves
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { clearAnalyses } = require("../../utils/ai.js");
const config = require("../../config");
const { reviewQueue } = require("../../controllers/chess/chess.review.js");
const testServer = require("../helpers/server.js");
const { call, player, poke, engineWillPlay, engineWillScore, engineCalls } = testServer;

const alice = player("alice");
const saves = []; // { gameId, review } THE FAKE DATA SERVICE SAVED
let server;
let standIn;

before(async () => {
	server = await testServer.start();
	standIn = globalThis.fetch;
	globalThis.fetch = fakeReviewSaves;
});
after(() => { globalThis.fetch = standIn; server.close(); });
beforeEach(() => { testServer.reset(); clearAnalyses(); saves.length = 0; });

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description The helper's fetch, with the data service's review save faked & a saved review added to the game's reads
 */
async function fakeReviewSaves(url, options = {}) {
	if (!String(url).startsWith(config.dataServiceUrl)) { return standIn(url, options); }
	const { pathname } = new URL(url);
	const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
	const saving = pathname.match(/^\/games\/([^/]+)\/review$/);
	if (saving && options.method == "POST") {
		const { review } = JSON.parse(options.body);
		saves.push({ gameId: decodeURIComponent(saving[1]), review });
		return json({ status: 200, review, message: "Review saved" });
	}
	const reading = pathname.match(/^\/games\/([^/]+)$/);
	const saved = reading && saves.find((save) => save.gameId == decodeURIComponent(reading[1]));
	const res = await standIn(url, options);
	if (!saved || (options.method && options.method != "GET")) { return res; }
	const body = await res.json();
	if (body.game_data) { body.game_data.review = saved.review; } // THE DATA SERVICE'S gameItem PARSES review LIKE moves
	return json(body);
}

const newGame = async (as = alice) => (await call("POST", "/api/chess/game", { as, body: { start_color: "w" } })).game_id;
const review = (gameId, as = alice) => call("POST", `/api/chess/game/${gameId}/review`, { as });

/**
 * @description A finished AI game: 1. e4 e5, then the player forfeits
 */
async function finishedGame(as = alice) {
	const gameId = await newGame(as);
	assert.equal((await call("PUT", `/api/chess/game/${gameId}`, { as, body: { move: ["e2", "e4"] } })).status, 200);
	engineWillPlay("e7", "e5");
	assert.equal((await call("POST", `/api/chess/game/${gameId}/ai-move`, { as })).status, 200);
	assert.equal((await call("POST", `/api/chess/game/${gameId}/forfeit`, { as })).state, "CLOSED");
	return gameId;
}

// ONE LEGAL ANSWER FOR EACH POSITION OF 1. e4 e5
const scoreEveryPosition = (wait) => {
	engineWillScore(52, { from: "e2", to: "e4", eval: 0.3, mate: null, wait });
	engineWillScore(50, { from: "e7", to: "e5", eval: 0.2, mate: null });
	engineWillScore(51, { from: "g1", to: "f3", eval: 0.25, mate: null });
};

const queueEmpty = async () => { while (reviewQueue.size()) { await new Promise((resolve) => setTimeout(resolve, 5)); } };

/**
 * @description An answer the engine holds back until release() is called
 */
function heldAnswer() {
	let release;
	const wait = new Promise((resolve) => { release = resolve; });
	return { wait, release };
}

/* ---------------------------------------------------------------- */
// Refusals
/* ---------------------------------------------------------------- */

describe("refusals", () => {
	test("signed out is 401, a stranger 403, a game still going 409, a cards game refused", async () => {
		const gameId = await finishedGame();
		const signedOut = await call("POST", `/api/chess/game/${gameId}/review`);
		assert.equal(signedOut.status, 401);
		assert.equal(signedOut.message, "NOT SIGNED IN");
		assert.equal((await review(gameId, player("carol"))).status, 403);

		const going = await newGame(player("dave"));
		const stillGoing = await review(going, player("dave"));
		assert.equal(stillGoing.status, 409);
		assert.equal(stillGoing.message, "This game is still going");

		poke("chess_db", gameId, { mode: { S: "cards" } });
		const cards = await review(gameId);
		assert.equal(cards.status, 400);
		assert.equal(cards.message, "Use the Chess Cards routes");
		assert.equal(engineCalls(), 1); // ONLY THE AI'S e5
		assert.equal(reviewQueue.size(), 0);
	});

	test("a game with no moves or more than 400 is 400", async () => {
		const gameId = await newGame();
		await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice });
		const empty = await review(gameId);
		assert.equal(empty.status, 400);
		assert.equal(empty.message, "This game can't be reviewed");

		const knights = ["Nf3", "Nf6", "Ng1", "Ng8"];
		poke("chess_db", gameId, { moves: { S: JSON.stringify(Array.from({ length: 404 }, (_, i) => knights[i % 4])) } });
		const long = await review(gameId);
		assert.equal(long.status, 400);
		assert.equal(long.message, "This game can't be reviewed");

		poke("chess_db", gameId, { moves: { S: JSON.stringify(["e4", "e4"]) } });
		assert.equal((await review(gameId)).status, 400); // A MOVE THAT CAN'T BE PLAYED
		assert.equal(reviewQueue.size(), 0);
	});
});

/* ---------------------------------------------------------------- */
// Reviews
/* ---------------------------------------------------------------- */

describe("reviews", () => {
	test("a saved review answers 200 without touching the queue", async () => {
		const gameId = await finishedGame();
		const saved = { version: 1, positions: [], labels: [], white: {}, black: {} };
		saves.push({ gameId, review: saved });
		const asked = engineCalls();

		const response = await review(gameId);
		assert.equal(response.status, 200);
		assert.deepEqual(response.review, saved);
		assert.equal(reviewQueue.size(), 0);
		assert.equal(engineCalls(), asked);
	});

	test("the first ask answers 202 with done, total and waiting; when the engine has answered every position the next ask answers 200 and the review was saved once", async () => {
		const gameId = await finishedGame();
		scoreEveryPosition();

		const first = await review(gameId);
		assert.equal(first.status, 202, first.message);
		assert.equal(first.done, 0);
		assert.equal(first.total, 3);
		assert.equal(first.waiting, 0);

		await queueEmpty();
		const next = await review(gameId);
		assert.equal(next.status, 200, next.message);
		assert.equal(next.review.version, 1);
		assert.deepEqual(next.review.positions.map((position) => position.best), ["e2e4", "e7e5", "g1f3"]);
		assert.equal(next.review.labels.length, 2);
		assert.equal(saves.length, 1);
		assert.equal(saves[0].gameId, gameId);
		assert.deepEqual(saves[0].review, next.review);
	});

	test("an engine that keeps failing answers 503 and saves nothing", async () => {
		const gameId = await finishedGame();
		// NOTHING QUEUED: THE ENGINE IS DOWN
		assert.equal((await review(gameId)).status, 202);
		await queueEmpty();

		const failed = await review(gameId);
		assert.equal(failed.status, 503);
		assert.equal(failed.message, "The review couldn't be made. Try again later.");
		assert.equal(saves.length, 0);
	});

	test("a second game from the same player is 429", async () => {
		const first = await finishedGame();
		const second = await finishedGame();
		const held = heldAnswer();
		scoreEveryPosition(held.wait);
		assert.equal((await review(first)).status, 202);

		const busy = await review(second);
		assert.equal(busy.status, 429);
		assert.equal(busy.message, "One review at a time");

		held.release();
		await queueEmpty();
		assert.equal((await review(first)).status, 200);
	});
});
