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
const { ANALYSIS_LIMITS } = require("../../middleware/rateLimit.js");
const { reviewQueue } = require("../../controllers/chess/chess.review.js");
const testServer = require("../helpers/server.js");
const { call, player, poke, engineWillPlay, engineWillScore, engineWillThrottle, engineCalls, dataServiceWillHandle } = testServer;
const { until } = require("../helpers/testKit.js");
const { finishedFriendGame } = require("../helpers/games.js");
const { MAX_WAITING } = require("../../utils/reviewQueue.js");

const saves = []; // { gameId, review } THE FAKE DATA SERVICE SAVED
const reads = []; // THE GAME IDS WHOSE REVIEW WAS READ (GET /games/:gameId/review)
let server, alice;

before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => {
	testServer.reset();
	alice = player("alice");
	clearAnalyses();
	saves.length = 0;
	reads.length = 0;
	fakeReviewSaves();
});

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

/**
 * @description The data service's review save & read are faked, & a game with a saved review reads reviewed, until the next reset()
 */
function fakeReviewSaves() {
	dataServiceWillHandle(/^\/games\/([^/]+)\/review$/, (url, options) => {
		const gameId = decodeURIComponent(new URL(url).pathname.split("/")[2]);
		if (options.method == "POST") {
			const { review } = JSON.parse(options.body);
			saves.push({ gameId, review });
			return json({ status: 200, review, message: "Review saved" });
		}
		reads.push(gameId);
		const saved = saves.find((save) => save.gameId == gameId);
		if (saved?.review === "unreadable") { return new Response(JSON.stringify({ status: 500, message: "Read failed" }), { status: 500 }); }
		if (saved?.review === "gone") { return new Response(JSON.stringify({ status: 404, message: "No review" }), { status: 404 }); }
		return saved ? json({ status: 200, review: saved.review }) : new Response(JSON.stringify({ status: 404, message: "No review" }), { status: 404 });
	});
	dataServiceWillHandle(/^\/games\/([^/]+)$/, async (url, options, pass) => {
		const saved = saves.find((save) => save.gameId == decodeURIComponent(new URL(url).pathname.split("/")[2]));
		const res = await pass();
		if (!saved || (options.method && options.method != "GET")) { return res; }
		const body = await res.json();
		if (body.game_data) { body.game_data.reviewed = true; } // THE GAME ONLY SAYS SO, THE REVIEW HAS ITS OWN ITEM (db.review.js)
		return json(body);
	});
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

const queueEmpty = () => until(() => !reviewQueue.size(), { every: 5 });

/**
 * @description An answer the engine holds back until release() is called
 */
function heldAnswer() {
	const { promise: wait, resolve: release } = Promise.withResolvers();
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
		assert.deepEqual(reads, [gameId]); // READ FROM ITS OWN ITEM, ONLY ONCE THE GAME SAYS reviewed
		assert.equal(reviewQueue.size(), 0);
		assert.equal(engineCalls(), asked);
	});

	test("a game that says reviewed but whose review can't be read answers 503, nothing is queued", async () => {
		const gameId = await finishedGame();
		saves.push({ gameId, review: "unreadable" });
		const response = await review(gameId);
		assert.equal(response.status, 503);
		assert.equal(response.message, "The review couldn't be made. Try again later.");
		assert.equal(reviewQueue.size(), 0);
	});

	test("a game that says reviewed but whose review item is gone is queued like a game never reviewed", async () => {
		const gameId = await finishedGame();
		saves.push({ gameId, review: "gone" });
		scoreEveryPosition();
		const response = await review(gameId);
		assert.equal(response.status, 202, response.message);
		assert.equal(response.total, 3);
		await queueEmpty();
		assert.equal(saves.length, 2); // THE NEW REVIEW WAS SAVED
		assert.equal(saves[1].gameId, gameId);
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

	test("an engine rate limit (429, an HTML page) is waited out and the review still finishes", async (t) => {
		const gameId = await finishedGame();
		const log = t.mock.method(console, "log", () => { });
		engineWillThrottle(0);
		engineWillThrottle(0);
		scoreEveryPosition();
		assert.equal((await review(gameId)).status, 202);
		await queueEmpty();
		const done = await review(gameId);
		assert.equal(done.status, 200, done.message);
		assert.equal(saves.length, 1);
		assert.equal(log.mock.calls.filter((c) => String(c.arguments[0]).startsWith("STOCKFISH FAILED")).length, 0);
	});

	test("an engine that keeps failing answers 503, saves nothing & raises the alarm once, for the retry", async (t) => {
		const gameId = await finishedGame();
		const log = t.mock.method(console, "log", () => { });
		// NOTHING QUEUED: THE ENGINE IS DOWN
		assert.equal((await review(gameId)).status, 202);
		await queueEmpty();

		const failed = await review(gameId);
		assert.equal(failed.status, 503);
		assert.equal(failed.message, "The review couldn't be made. Try again later.");
		assert.equal(saves.length, 0);
		const alarms = log.mock.calls.map((call) => String(call.arguments[0])).filter((line) => line.startsWith("STOCKFISH FAILED, NO REVIEW"));
		assert.equal(alarms.length, 1);
	});

	test("deleting the account drops the player's review: it stops before its next position and saves nothing", async () => {
		const gameId = await finishedGame();
		const held = heldAnswer();
		scoreEveryPosition(held.wait);
		assert.equal((await review(gameId)).status, 202);
		assert.equal(reviewQueue.size(), 1);

		assert.equal((await call("DELETE", "/api/user", { as: alice })).status, 200);
		held.release();
		await queueEmpty();
		assert.equal(saves.length, 0);
	});

	test("a second game from the same player is 409, not the rate limit's 429", async () => {
		const first = await finishedGame();
		const second = await finishedGame();
		const held = heldAnswer();
		scoreEveryPosition(held.wait);
		assert.equal((await review(first)).status, 202);

		const busy = await review(second);
		assert.equal(busy.status, 409);
		assert.equal(busy.message, "One review at a time");

		held.release();
		await queueEmpty();
		assert.equal((await review(first)).status, 200);
	});
});

describe("the queue between players", () => {
	test("both players of one friend game follow the same job: one job, the same done & total, and the second ask isn't a 409", async () => {
		const { gameId, white, black } = await finishedFriendGame({ moves: [["e2", "e4"], ["e7", "e5"]] });
		const first = heldAnswer();
		const second = heldAnswer();
		engineWillScore(52, { from: "e2", to: "e4", eval: 0.3, mate: null, wait: first.wait });
		engineWillScore(50, { from: "e7", to: "e5", eval: 0.2, mate: null, wait: second.wait });
		engineWillScore(51, { from: "g1", to: "f3", eval: 0.25, mate: null });

		const whiteAsks = await review(gameId, white);
		assert.equal(whiteAsks.status, 202, whiteAsks.message);
		const blackAsks = await review(gameId, black);
		assert.equal(blackAsks.status, 202, blackAsks.message); // NOT "One review at a time": IT'S THE SAME GAME
		assert.equal(reviewQueue.size(), 1);
		assert.deepEqual([blackAsks.done, blackAsks.total, blackAsks.waiting], [whiteAsks.done, whiteAsks.total, whiteAsks.waiting]);

		const asked = engineCalls();
		first.release();
		await until(() => engineCalls() > asked, { every: 5 }); // THE FIRST POSITION IS IN, THE SECOND ASKED
		const whiteAgain = await review(gameId, white);
		const blackAgain = await review(gameId, black);
		assert.equal(whiteAgain.done, 1);
		assert.deepEqual([blackAgain.status, blackAgain.done, blackAgain.total], [202, 1, 3]);
		assert.equal(reviewQueue.size(), 1);

		second.release();
		await queueEmpty();
		assert.equal((await review(gameId, black)).status, 200);
		assert.equal(saves.length, 1);
	});

	test("another player's game queued behind a running one answers 202 with waiting 1", async () => {
		const bob = player("bob");
		const alicesGame = await finishedGame();
		const bobsGame = await finishedGame(bob);
		const held = heldAnswer();
		scoreEveryPosition(held.wait);
		scoreEveryPosition(); // BOB'S, ONCE ALICE'S IS DONE

		assert.equal((await review(alicesGame)).waiting, 0);
		const behind = await review(bobsGame, bob);
		assert.equal(behind.status, 202, behind.message);
		assert.deepEqual([behind.done, behind.total, behind.waiting], [0, 3, 1]);
		assert.equal(reviewQueue.size(), 2);

		held.release();
		await queueEmpty();
		assert.equal((await review(bobsGame, bob)).status, 200);
		assert.deepEqual(saves.map((save) => save.gameId), [alicesGame, bobsGame]);
	});

	test("with MAX_WAITING games waiting behind the running one, the next player's game answers 503 Reviews are busy", async (t) => {
		t.mock.method(console, "log", () => { }); // THE WAITING JOBS FIND THE ENGINE DOWN ONCE IT'S RELEASED & FAIL ON PURPOSE: EVERY GAME ID IS NEW, SO THEIR 60 s IN THE FAILED LIST TOUCHES NO OTHER TEST
		const players = Array.from({ length: MAX_WAITING + 2 }, (_, i) => player(`reviewer${i}`));
		const games = [];
		for (const who of players) { games.push(await finishedGame(who)); } // EVERY AI MOVE BEFORE THE ENGINE IS HELD
		const held = heldAnswer();
		scoreEveryPosition(held.wait);

		for (let i = 0; i <= MAX_WAITING; i++) {
			const queued = await review(games[i], players[i]);
			assert.equal(queued.status, 202, `game ${i}: ${queued.message}`);
			assert.equal(queued.waiting, i);
		}
		assert.equal(reviewQueue.size(), MAX_WAITING + 1);

		const full = await review(games[MAX_WAITING + 1], players[MAX_WAITING + 1]);
		assert.equal(full.status, 503);
		assert.equal(full.message, "Reviews are busy. Try again later.");
		assert.equal(reviewQueue.size(), MAX_WAITING + 1);

		held.release();
		await queueEmpty();
	});
});

describe("review limits", () => {
	test("asking in a loop is cut off with a 429 about reviews, never hints", async () => {
		const gameId = await newGame();
		for (let i = 0; i < ANALYSIS_LIMITS.analysisSession.burst; i++) { assert.equal((await review(gameId)).status, 409, `request ${i}`); } // STILL GOING

		const limited = await review(gameId);
		assert.equal(limited.http, 429);
		assert.match(limited.message, /^Too many review requests. Try again in \d+ seconds?$/);
	});
});
