/*
 *  puzzleRoute.test.js  --  chess server tests
 *	Unlimited puzzles (GET /api/chess/puzzle/next, POST /api/chess/puzzle/:puzzleId/move): checked, never recorded
 *  The data service calls are faked here, so nothing reaches it
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const dataClient = require("../../dataClient.js");
const { getNextPuzzle, movePuzzle } = require("../../controllers/chess/chess.puzzle.js");
const { publicPuzzle } = require("../../utils/puzzle.js");
const { PUZZLE_LIMITS } = require("../../middleware/rateLimit.js");
const keys = require("../../../data-service/test/helpers/keys.js"); // THE TEST RUN'S SESSION KEYS

const PUZZLE = { id: "00sHx", fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", moves: ["e8d7", "a2e6", "d7d8", "f7f8"], rating: 1760, rd: 80, themes: ["mateIn2"], url: "https://lichess.org/x" };
const ALICE = { user_id: "auth0|alice" };

const real = { nextPuzzle: dataClient.nextPuzzle, loadPuzzle: dataClient.loadPuzzle, openGauntlet: dataClient.openGauntlet };
let calls; // [name, ...args] FOR EACH FAKED CALL
let answers; // WHAT EACH FAKE RESOLVES (A FUNCTION THROWS)

beforeEach(() => {
	calls = [];
	answers = {
		nextPuzzle: { status: 200, puzzle: PUZZLE },
		loadPuzzle: { status: 200, puzzle: PUZZLE },
		openGauntlet: { status: 404, message: "No open gauntlet" },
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
	test("the next puzzle comes from the asked range", async () => {
		const { status, body } = await ask(getNextPuzzle, { query: { range: "1600-1800", theme: "fork" }, user: ALICE });
		assert.equal(status, 200);
		assert.deepEqual(calls, [["nextPuzzle", "fork", 1600, 1800]]);
		assert.deepEqual(body, { status: 200, puzzle: publicPuzzle(PUZZLE) });
		assert.ok(!JSON.stringify(body).includes("a2e6"));
	});

	test("no range means 1400-1600", async () => {
		await ask(getNextPuzzle, {});
		assert.deepEqual(calls, [["nextPuzzle", undefined, 1400, 1600]]);
	});

	test("the ends of the ranges are accepted", async () => {
		await ask(getNextPuzzle, { query: { range: "600-800" } });
		await ask(getNextPuzzle, { query: { range: "2800-3000" } });
		assert.deepEqual(calls, [["nextPuzzle", undefined, 600, 800], ["nextPuzzle", undefined, 2800, 3000]]);
	});

	test("a bad range is refused here", async () => {
		for (const range of ["1400-1500", "abc", ["1400-1600"], "1500-1700", "400-600", "3000-3200", "1400-1600x", "01400-1600", "0600-0800"]) {
			const { status, body } = await ask(getNextPuzzle, { query: { range } });
			assert.equal(status, 400, JSON.stringify(range));
			assert.deepEqual(body, { status: 400, message: "Invalid range" });
		}
		assert.equal(calls.length, 0);
	});

	test("a theme that isn't text is 400", async () => {
		const bad = await ask(getNextPuzzle, { query: { theme: ["fork", "pin"] } });
		assert.equal(bad.status, 400);
		assert.deepEqual(bad.body, { status: 400, message: "Invalid theme" });
		assert.equal(calls.length, 0);
	});

	test("a 404 from the data service passes through", async () => {
		answers.nextPuzzle = { status: 404, message: "Not enough new puzzles for this range and theme. Try another." };
		const { status, body } = await ask(getNextPuzzle, { query: { theme: "fork" } });
		assert.equal(status, 404);
		assert.deepEqual(body, { status: 404, message: "Not enough new puzzles for this range and theme. Try another." });
	});

	test("a damaged puzzle from the data service is 404, not a crash", async () => {
		for (const puzzle of [null, undefined, { ...PUZZLE, moves: undefined }, { ...PUZZLE, moves: "e8d7 a2e6" }]) {
			answers.nextPuzzle = { status: 200, puzzle };
			const { status, body } = await ask(getNextPuzzle, {});
			assert.equal(status, 404, JSON.stringify(puzzle));
			assert.deepEqual(body, { status: 404, message: "No puzzles found" });
		}
	});
});

describe("POST /api/chess/puzzle/:puzzleId/move", () => {
	test("a right move answers the reply", async () => {
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, correct: true, reply: "d7d8", done: false });
		assert.deepEqual((await move({ ply: 3, from: "f7", to: "f8" }, null)).body, { status: 200, correct: true, reply: null, done: true });
	});

	test("a wrong move tells nobody the answer", async () => {
		for (const user of [ALICE, null]) {
			const { status, body } = await move({ ply: 1, from: "a3", to: "b4" }, user);
			assert.equal(status, 200);
			assert.deepEqual(body, { status: 200, correct: false });
		}
	});

	test("nothing is saved", async () => {
		await move({ ply: 1, from: "a3", to: "b4" });
		await move({ ply: 3, from: "f7", to: "f8" });
		assert.deepEqual(calls, [["openGauntlet"], ["loadPuzzle", PUZZLE.id], ["openGauntlet"], ["loadPuzzle", PUZZLE.id]]);
	});

	test("the player's own gauntlet puzzle is refused", async () => {
		answers.openGauntlet = { status: 200, gauntlet: { id: "a1b2c3d4", index: 0, boxes: [] }, puzzle: PUZZLE };
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 409);
		assert.deepEqual(body, { status: 409, message: "This puzzle is in your gauntlet" });
		assert.deepEqual(calls, [["openGauntlet"]]);

		calls = [];
		const guest = await move({ ply: 1, from: "a2", to: "e6" }, null);
		assert.equal(guest.status, 200);
		assert.deepEqual(calls, [["loadPuzzle", PUZZLE.id]]);
	});

	test("another puzzle is checked while a gauntlet is open", async () => {
		answers.openGauntlet = { status: 200, gauntlet: { id: "a1b2c3d4", index: 0, boxes: [] }, puzzle: { ...PUZZLE, id: "zzzz1" } };
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, correct: true, reply: "d7d8", done: false });
	});

	test("a failed gauntlet lookup refuses the move", async (t) => {
		t.mock.method(console, "error", () => {});
		for (const failure of [() => { throw new Error("data service down"); }, { status: 400, message: "Bad request" }]) {
			calls = [];
			answers.openGauntlet = failure;
			const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
			assert.equal(status, 503);
			assert.deepEqual(body, { status: 503, message: "Try again in a moment" });
			assert.deepEqual(calls, [["openGauntlet"]]);
		}
	});

	test("a session that ran out during the gauntlet lookup is passed on, not a 503", async () => {
		answers.openGauntlet = () => { const err = new Error("ran out"); err.name = "SessionExpired"; throw err; };
		await assert.rejects(move({ ply: 1, from: "a2", to: "e6" }), { name: "SessionExpired" });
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
		assert.ok(calls.every(([name]) => name == "loadPuzzle" || name == "openGauntlet"));
	});

	test("an unknown puzzle is 404", async () => {
		answers.loadPuzzle = { status: 404, message: "Puzzle not found" };
		const { status, body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.equal(status, 404);
		assert.deepEqual(body, { status: 404, message: "Puzzle not found" });
	});
});

describe("the wiring the routes depend on", () => {
	test("the puzzle limits", () => {
		assert.deepEqual(PUZZLE_LIMITS, { puzzleSession: { burst: 30, refillMs: 2000 }, puzzleIp: { burst: 60, refillMs: 1000 }, puzzleSite: { burst: 200, refillMs: 250 } });
	});

	test("loadPuzzle sends no player inside a signed in request, nextPuzzle and openGauntlet do", async (t) => {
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
			await dataClient.openGauntlet();
		});
		assert.deepEqual(sent, [["/puzzles/00sHx", undefined], ["/puzzles/next", token], ["/gauntlets/open", token]]);
	});
});
