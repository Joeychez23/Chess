/*
 *  explorerRoute.test.js  --  chess server tests
 *	Opening Explorer (GET /api/chess/explorer)
 *  A position's games from the Lichess opening explorer, with its opening name. The instance's lookup is faked here,
 *  so nothing calls Lichess or the data service
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { getExplorer, explorer } = require("../../controllers/chess/chess.explorer.js");
const { callHandler } = require("../helpers/handler.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const SICILIAN = "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"; // 1. e4 c5
const MIDDLEGAME = "r3k2r/8/8/3q4/8/8/8/R3K2R w KQkq - 0 20"; // MADE UP, IN NO OPENING
const DATA = { white: 5, draws: 3, black: 2, moves: [{ san: "e4", white: 3, draws: 1, black: 1 }] };

const realLookup = explorer.lookup;
let lookups; // [db, fen] FOR EACH CALL
let answer; // WHAT THE FAKE LOOKUP RESOLVES

beforeEach(() => {
	lookups = [];
	answer = { state: "ok", data: DATA };
	explorer.lookup = async (db, fen) => { lookups.push([db, fen]); return answer; };
});
afterEach(() => { explorer.lookup = realLookup; });

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description Calls the handler with a fake request & response
 * @param  {[object]} query [req.query, as Express parses it]
 */
const ask = (query, user) => callHandler(getExplorer, { query, user });

/* ---------------------------------------------------------------- */
// Tests
/* ---------------------------------------------------------------- */

describe("GET /api/chess/explorer", () => {
	test("a position's games come back with its db and opening", async () => {
		const { status, body } = await ask({ fen: SICILIAN, db: "masters" });
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, db: "masters", ...DATA, opening: { eco: "B20", name: "Sicilian Defense" } });
		assert.deepEqual(lookups, [["masters", SICILIAN]]);
	});

	test("db left out asks the lichess database", async () => {
		const { status, body } = await ask({ fen: START });
		assert.equal(status, 200);
		assert.equal(body.db, "lichess");
		assert.deepEqual(lookups, [["lichess", START]]);
	});

	test("a position in no opening has a null opening", async () => {
		const { body } = await ask({ fen: MIDDLEGAME });
		assert.equal(body.opening, null);
	});

	test("a signed out request is answered", async () => {
		assert.equal((await ask({ fen: START }, undefined)).status, 200);
	});

	test("bad positions are 400 and never looked up", async () => {
		const invalid = { status: 400, message: "Invalid position" };
		for (const query of [{}, { fen: "hello" }, { fen: "a".repeat(5000) }, { fen: ["a", "b"] }, { fen: { x: "1" } }, { fen: START, db: "nope" }, { fen: START, db: ["lichess"] }]) {
			const { status, body } = await ask(query);
			assert.equal(status, 400, JSON.stringify(query).slice(0, 60));
			assert.deepEqual(body, invalid);
		}
		assert.equal(lookups.length, 0);
	});

	test("castling rights without their king & rook, and an en passant square no pawn passed, are dropped before the lookup", async () => {
		const BARE = "4k3/8/8/8/4P3/8/8/4K2R";
		for (const [sent, asked] of [
			[`${BARE} b KQkq e3 0 1`, `${BARE} b K - 0 1`], // ONLY h1's ROOK IS AT HOME, NO BLACK PAWN CAN TAKE ON e3
			["rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w KQkq - 0 1", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1"],
			["rnbqkbnr/pppp1ppp/8/3Pp3/8/8/PPP1PPPP/RNBQKBNR w KQkq e6 0 3", "rnbqkbnr/pppp1ppp/8/3Pp3/8/8/PPP1PPPP/RNBQKBNR w KQkq e6 0 3"], // REAL: KEPT
			["rnbqkbnr/pppppppp/8/3P4/8/8/PPP1PPPP/RNBQKBNR w KQkq e6 0 3", "rnbqkbnr/pppppppp/8/3P4/8/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3"],
		]) {
			lookups = [];
			assert.equal((await ask({ fen: sent })).status, 200, sent);
			assert.deepEqual(lookups, [["lichess", asked]]);
		}
	});

	test("the side that isn't moving in check, or a pawn on the last rank, is 400 and never looked up", async () => {
		for (const fen of ["4k3/8/8/8/8/8/8/4RK2 w - - 0 1", "P3k3/8/8/8/8/8/8/4K3 w - - 0 1"]) {
			const { status, body } = await ask({ fen });
			assert.equal(status, 400, fen);
			assert.deepEqual(body, { status: 400, message: "Invalid position" });
		}
		assert.equal(lookups.length, 0);
	});

	test("pieces no game can have are answered with no games and never looked up", async () => {
		for (const fen of [
			"4k3/8/8/8/P7/8/PPPPPPPP/4K3 w - - 0 1", // 9 PAWNS
			"rnbqkbnr/pppppppp/8/8/8/3Q4/PPPPPPPP/RNBQKBNR w KQkq - 0 1", // A SECOND QUEEN WITH ALL 8 PAWNS
			"4k3/pppppp2/8/8/8/nnnnn3/8/4K3 w - - 0 1", // 3 KNIGHTS TOO MANY FOR 2 MISSING PAWNS
		]) {
			const { status, body } = await ask({ fen });
			assert.equal(status, 200, fen);
			assert.deepEqual(body, { status: 200, db: "lichess", white: 0, draws: 0, black: 0, moves: [], opening: null });
		}
		assert.equal(lookups.length, 0);
	});

	test("promoted pieces the missing pawns allow are looked up", async () => {
		for (const fen of ["4k3/8/8/8/8/8/8/QQQQKQQQ w - - 0 1", "4k3/pppppp2/8/8/8/nnnn4/8/4K3 w - - 0 1"]) { await ask({ fen }); }
		assert.equal(lookups.length, 2);
	});

	test("a busy explorer is 503 with Retry-After 5", async () => {
		answer = { state: "busy" };
		const { status, body, headers } = await ask({ fen: START });
		assert.equal(status, 503);
		assert.deepEqual(body, { status: 503, message: "The opening explorer is busy. Try again in a moment." });
		assert.equal(headers["retry-after"], "5");
	});

	test("an explorer that is off is 503", async () => {
		answer = { state: "off" };
		const { status, body, headers } = await ask({ fen: START });
		assert.equal(status, 503);
		assert.deepEqual(body, { status: 503, message: "The opening explorer isn't available." });
		assert.equal(headers["retry-after"], undefined);
	});
});

test("a position over 100 characters, or one written oddly, never reaches the lookup as sent", async () => {
	const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	answer = { state: "ok", data: { white: 1, draws: 0, black: 0, moves: [], status: 500 } };
	assert.equal((await ask({ fen: START.replace(/ 1$/, ` ${"1".repeat(60)}`) })).status, 400);
	const spaced = await ask({ fen: START.replace(/ /g, "  ") });
	assert.deepEqual(lookups, [["lichess", START]]); // AS chess.js WRITES IT
	assert.equal(spaced.body.status, 200); // A CACHED ROW'S OWN status NEVER REPLACES THE ANSWER'S
});
