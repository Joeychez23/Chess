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
 * @return {[object]} result [{ status, body, headers }]
 */
async function ask(query, user) {
	const result = { status: 200, body: undefined, headers: {} };
	const res = {
		status(code) { result.status = code; return res; },
		set(name, value) { result.headers[name.toLowerCase()] = String(value); return res; },
		json(body) { result.body = body; return res; },
	};
	await getExplorer({ query, user }, res);
	return result;
}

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
