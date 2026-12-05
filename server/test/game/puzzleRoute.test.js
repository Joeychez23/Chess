/*
 *  puzzleRoute.test.js  --  chess server tests
 *	Puzzles (GET /api/chess/puzzle/next, POST /api/chess/puzzle/:puzzleId/move) & the puzzle rating Home and the profile get
 *  The data service calls are faked here, so nothing reaches it
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const dataClient = require("../../dataClient.js");
const { getNextPuzzle, movePuzzle, puzzleSummary, readPuzzleRating } = require("../../controllers/chess/chess.puzzle.js");
const { PUZZLE_LIMITS } = require("../../middleware/rateLimit.js");
const keys = require("../../../data-service/test/helpers/keys.js"); // THE TEST RUN'S SESSION KEYS

const PUZZLE = { id: "00sHx", fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", moves: ["e8d7", "a2e6", "d7d8", "f7f8"], rating: 1760, rd: 80, themes: ["mateIn2"], url: "https://lichess.org/x" };
const ALICE = { user_id: "auth0|alice" };

const real = { nextPuzzle: dataClient.nextPuzzle, loadPuzzle: dataClient.loadPuzzle, savePuzzleResult: dataClient.savePuzzleResult };
let calls; // [name, ...args] FOR EACH FAKED CALL
let answers; // WHAT EACH FAKE RESOLVES (A FUNCTION THROWS)

beforeEach(() => {
	calls = [];
	answers = {
		nextPuzzle: { status: 200, puzzle: PUZZLE, rated: true, puzzle_rating: { rating: 1520, rd: 200, vol: 0.06, attempts: 3 } },
		loadPuzzle: { status: 200, puzzle: PUZZLE },
		savePuzzleResult: { status: 200, counted: true, rating: { before: 1520, after: 1540 } },
	};
	for (const name of Object.keys(real)) {
		dataClient[name] = async (...args) => {
			calls.push([name, ...args]);
			if (typeof answers[name] == "function") { return answers[name](); }
			return answers[name];
		};
	}
});
afterEach(() => { Object.assign(dataClient, real); });

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description Calls a handler with a fake request & response
 * @param  {[function]} handler
 * @param  {[object]} req [{ query, params, body, user }]
 * @return {[object]} result [{ status, body }]
 */
async function ask(handler, req) {
	const result = { status: 200, body: undefined };
	const res = {
		status(code) { result.status = code; return res; },
		json(body) { result.body = body; return res; },
	};
	await handler({ query: {}, params: {}, user: null, ...req }, res);
	return result;
}

const move = (body, user = ALICE, puzzleId = PUZZLE.id) => ask(movePuzzle, { params: { puzzleId }, body, user });

/* ---------------------------------------------------------------- */
// Tests
/* ---------------------------------------------------------------- */

describe("GET /api/chess/puzzle/next", () => {
	test("next sends the puzzle without its solution", async () => {
		const { status, body } = await ask(getNextPuzzle, { user: ALICE });
		assert.equal(status, 200);
		assert.equal(body.puzzle.first, "e8d7");
		assert.ok(!Array.isArray(body.puzzle.moves));
		assert.equal(body.puzzle.rd, undefined);
		assert.ok(!JSON.stringify(body).includes("a2e6"));
		assert.deepEqual(body, { status: 200, puzzle: body.puzzle, rated: true, puzzle_rating: { rating: 1520, provisional: true, attempts: 3 } });
	});

	test("next passes the theme on and a 404 through", async () => {
		answers.nextPuzzle = { status: 404, message: "No puzzles found" };
		const { status, body } = await ask(getNextPuzzle, { query: { theme: "fork" } });
		assert.equal(status, 404);
		assert.deepEqual(body, { status: 404, message: "No puzzles found" });
		assert.deepEqual(calls, [["nextPuzzle", "fork"]]);
	});

	test("a guest gets a null puzzle rating, and a theme that isn't text is 400", async () => {
		answers.nextPuzzle = { status: 200, puzzle: PUZZLE, rated: false, puzzle_rating: null };
		const { body } = await ask(getNextPuzzle, {});
		assert.equal(body.puzzle_rating, null);
		assert.equal(body.rated, false);
		const bad = await ask(getNextPuzzle, { query: { theme: ["fork", "pin"] } });
		assert.equal(bad.status, 400);
		assert.deepEqual(bad.body, { status: 400, message: "Invalid theme" });
		assert.deepEqual(calls, [["nextPuzzle", undefined]]);
	});

	test("a damaged puzzle from the data service is 404, not a crash", async () => {
		for (const puzzle of [null, undefined, { ...PUZZLE, moves: undefined }, { ...PUZZLE, moves: "e8d7 a2e6" }]) {
			answers.nextPuzzle = { status: 200, puzzle, rated: false, puzzle_rating: null };
			const { status, body } = await ask(getNextPuzzle, {});
			assert.equal(status, 404, JSON.stringify(puzzle));
			assert.deepEqual(body, { status: 404, message: "No puzzles found" });
		}
	});
});

describe("POST /api/chess/puzzle/:puzzleId/move", () => {
	test("a right move sends the reply and saves nothing until the last", async () => {
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, correct: true, reply: "d7d8", done: false });
		assert.deepEqual(calls, [["loadPuzzle", PUZZLE.id]]);
	});

	test("the last right move of a signed in player saves solved and sends the rating change", async () => {
		const { body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.deepEqual(body, { status: 200, correct: true, reply: null, done: true, rating: { before: 1520, after: 1540 } });
		assert.deepEqual(calls[1], ["savePuzzleResult", PUZZLE.id, true]);
	});

	test("a wrong move of a signed in player saves failed and sends best", async () => {
		answers.savePuzzleResult = { status: 200, counted: true, rating: { before: 1520, after: 1505 } };
		const { body } = await move({ ply: 1, from: "a3", to: "b4" });
		assert.deepEqual(body, { status: 200, correct: false, best: "a2e6", rating: { before: 1520, after: 1505 } });
		assert.deepEqual(calls[1], ["savePuzzleResult", PUZZLE.id, false]);
	});

	test("a guest's moves are checked and never saved, and a wrong one isn't sent best", async () => {
		assert.deepEqual((await move({ ply: 1, from: "a3", to: "b4" }, null)).body, { status: 200, correct: false });
		assert.deepEqual((await move({ ply: 3, from: "f7", to: "f8" }, null)).body, { status: 200, correct: true, reply: null, done: true });
		assert.deepEqual(calls.map(([name]) => name), ["loadPuzzle", "loadPuzzle"]);
	});

	test("a result that wasn't counted leaves rating out", async () => {
		answers.savePuzzleResult = { status: 200, counted: false };
		const { body } = await move({ ply: 1, from: "a3", to: "b4" });
		assert.deepEqual(body, { status: 200, correct: false, best: "a2e6" });
	});

	test("a result that fails to save still answers the move", async () => {
		answers.savePuzzleResult = () => { throw new Error("data service down"); };
		const { status, body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, correct: true, reply: null, done: true });
	});

	test("the rating change sends only before and after", async () => {
		answers.savePuzzleResult = { status: 200, counted: true, rating: { before: 1520, after: 1540, rd: 190, vol: 0.06 } };
		const { body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.deepEqual(body.rating, { before: 1520, after: 1540 });
	});

	test("a wrong move whose result can't be saved is logged and never sends the listed move", async (t) => {
		const logged = t.mock.method(console, "error", () => {});
		answers.savePuzzleResult = { status: 400, message: "Invalid result" };
		const { status, body } = await move({ ply: 1, from: "a3", to: "b4" });
		assert.equal(status, 503); // THE PUZZLE IS STILL OPEN: WITH best IT COULD BE SOLVED & RATED LATER
		assert.deepEqual(body, { status: 503, message: "Try again in a moment" });
		assert.equal(logged.mock.callCount(), 1);
		assert.match(logged.mock.calls[0].arguments[0], /00sHx.*400 Invalid result/);
	});

	test("bad ids and bodies are 400 and nothing is loaded", async () => {
		for (const puzzleId of ["../x", "abcdefghi", "abc", ""]) {
			const { status, body } = await move({ ply: 1, from: "a2", to: "e6" }, ALICE, puzzleId);
			assert.equal(status, 400, puzzleId);
			assert.deepEqual(body, { status: 400, message: "Invalid puzzle" });
		}
		const good = { ply: 1, from: "a2", to: "e6" };
		for (const bad of [{ ...good, ply: "1" }, { ...good, ply: 2 }, { ...good, ply: -1 }, { ...good, ply: 1.5 }, { ...good, from: "z9" }, { ...good, to: ["e6"] },
			{ ...good, promotion: "k" }, [good], null, undefined, "ply=1"]) {
			const { status, body } = await move(bad);
			assert.equal(status, 400, JSON.stringify(bad));
			assert.deepEqual(body, { status: 400, message: "Invalid move" });
		}
		assert.equal(calls.length, 0);
	});

	test("a move the puzzle can't take is 400", async () => {
		for (const body of [{ ply: 1, from: "a2", to: "a1" }, { ply: 5, from: "a2", to: "e6" }]) {
			assert.deepEqual((await move(body)).body, { status: 400, message: "Invalid move" });
		}
		assert.ok(calls.every(([name]) => name == "loadPuzzle"));
	});

	test("an unknown puzzle is 404", async () => {
		answers.loadPuzzle = { status: 404, message: "Puzzle not found" };
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 404);
		assert.deepEqual(body, { status: 404, message: "Puzzle not found" });
	});
});

describe("the puzzle rating Home and the profile show", () => {
	test("a row without puzzle fields starts at 1500, provisional", () => {
		assert.deepEqual(puzzleSummary(readPuzzleRating(null)), { rating: 1500, provisional: true, attempts: 0 });
		assert.deepEqual(puzzleSummary(undefined), { rating: 1500, provisional: true, attempts: 0 });
	});

	test("a row's puzzle fields are read, and an RD of 110 or less is settled", () => {
		const row = { puzzle_rating: 1612, puzzle_rd: 110, puzzle_vol: 0.06, puzzle_attempts: 40 }; // PLAIN, AS THE DATA SERVICE SENDS IT (its utils/plainBody.js)
		assert.deepEqual(puzzleSummary(readPuzzleRating(row)), { rating: 1612, provisional: false, attempts: 40 });
		assert.deepEqual(puzzleSummary({ rating: 1400, rd: 111, attempts: 9 }), { rating: 1400, provisional: true, attempts: 9 });
	});

	test("a missing, non-number or non-finite field, or an RD or volatility of 0 or less, is the start value", () => {
		assert.deepEqual(readPuzzleRating({ puzzle_rating: "1612", puzzle_rd: 0, puzzle_vol: -0.1, puzzle_attempts: Infinity }), { rating: 1500, rd: 350, vol: 0.06, attempts: 0 });
		assert.deepEqual(readPuzzleRating({ puzzle_rating: { N: "1612" }, puzzle_rd: NaN, puzzle_vol: null }), { rating: 1500, rd: 350, vol: 0.06, attempts: 0 });
		assert.deepEqual(puzzleSummary({ rating: NaN, rd: -5, vol: 0, attempts: "3" }), { rating: 1500, provisional: true, attempts: 0 });
		assert.deepEqual(puzzleSummary({ rating: 1650, rd: 60, attempts: 0 }), { rating: 1650, provisional: false, attempts: 0 });
	});
});

describe("the wiring the routes depend on", () => {
	test("the puzzle limits", () => {
		assert.deepEqual(PUZZLE_LIMITS, { puzzleSession: { burst: 30, refillMs: 2000 }, puzzleIp: { burst: 60, refillMs: 1000 }, puzzleSite: { burst: 200, refillMs: 250 } });
	});

	test("loadPuzzle sends no player inside a signed in request, the other two do", async (t) => {
		Object.assign(dataClient, real); // THE REAL CALLS, ONLY fetch IS FAKED
		const sent = [];
		t.mock.method(globalThis, "fetch", async (url, options) => {
			sent.push([new URL(url).pathname, options.headers["X-Player-Token"]]);
			return new Response(JSON.stringify({ status: 200 }), { status: 200, headers: { "Content-Type": "application/json" } });
		});
		const token = keys.sessionToken(ALICE);
		await dataClient.withRequest({ cookies: { access_token: token } }, async () => {
			await dataClient.loadPuzzle("00sHx");
			await dataClient.nextPuzzle();
			await dataClient.savePuzzleResult("00sHx", true);
		});
		assert.deepEqual(sent, [["/puzzles/00sHx", undefined], ["/puzzles/next", token], ["/puzzles/00sHx/result", token]]);
	});
});
