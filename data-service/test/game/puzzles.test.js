/*
 *  puzzles.test.js  --  data service tests
 *	Puzzles: POST /puzzles/next (unlimited, a random puzzle of a range) and GET /puzzles/:puzzleId on puzzle_db
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { puzzleItems } = require("../../utils/puzzleData.js");
const { connection } = require("../../db/db.client.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => { service.reset(); });

const alice = service.player("alice");
const FEN = "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

// Writes a puzzle's items the way scripts/importPuzzles.js does
async function seed(id, rating, themes = []) {
	const puzzle = { id, fen: FEN, moves: ["f3e5", "c6e5"], rating, rd: 80, themes, url: `https://lichess.org/training/${id}` };
	for (const Item of puzzleItems(puzzle)) { await connection.putItem({ TableName: "puzzle_db", Item }); }
	return puzzle;
}

async function itemCount() {
	return (await connection.scan({ TableName: "puzzle_db" })).Count;
}

const RANGE = { min: 1400, max: 1600 };

test("a puzzle comes from the asked range", async () => {
	const seeded = await seed("abcd1", 1520, ["fork"]);
	await seed("far01", 2400);
	await seed("edge1", 1600); // THE NEXT RANGE'S FIRST BAND
	await seed("edge2", 1399); // THE RANGE BELOW'S LAST BAND
	for (let run = 0; run < 10; run++) {
		const res = await service.call("POST", "/puzzles/next", { as: alice, body: RANGE });
		assert.equal(res.http, 200);
		assert.deepEqual(res.puzzle, { id: "abcd1", fen: FEN, moves: seeded.moves, rating: 1520, rd: 80, themes: ["fork"], url: seeded.url });
		assert.ok(!("rated" in res) && !("puzzle_rating" in res), JSON.stringify(res));
	}
});

test("every band of the range can be picked", async () => {
	await seed("low01", 1400);
	await seed("top01", 1599);
	const seen = new Set();
	for (let run = 0; run < 40; run++) { seen.add((await service.call("POST", "/puzzles/next", { body: RANGE })).puzzle.id); }
	assert.deepEqual([...seen].sort(), ["low01", "top01"]);
});

test("nobody signed in gets one too", async () => {
	await seed("abcd1", 1520);
	for (const options of [{}, { guest: "guestgame1" }]) {
		const res = await service.call("POST", "/puzzles/next", { ...options, body: RANGE });
		assert.equal(res.http, 200);
		assert.equal(res.puzzle.id, "abcd1");
	}
});

test("a theme narrows it", async () => {
	await seed("fork1", 1500, ["fork"]);
	await seed("pin01", 1510, ["pin", "middlegame"]);
	for (let run = 0; run < 10; run++) {
		const res = await service.call("POST", "/puzzles/next", { as: alice, body: { ...RANGE, theme: "fork" } });
		assert.equal(res.puzzle.id, "fork1");
	}
});

test("a player's own open gauntlet puzzles are never served as unlimited", async () => {
	await seed("abcd1", 1420);
	await seed("abcd2", 1520);
	service.signIn("alice");
	const { poke } = require("../helpers/fakeDynamo.js");
	poke("user_db", "alice", { gauntlet_open: { S: JSON.stringify({ id: "0a1b2c3d", ids: ["abcd1"], boxes: [], index: 0 }) } });
	for (let run = 0; run < 10; run++) {
		assert.equal((await service.call("POST", "/puzzles/next", { as: alice, body: RANGE })).puzzle.id, "abcd2");
	}
	assert.ok(["abcd1", "abcd2"].includes((await service.call("POST", "/puzzles/next", { body: RANGE })).puzzle.id)); // NOBODY: NO GAUNTLET TO SKIP
});

test("nothing is saved", async () => {
	await seed("abcd1", 1520);
	service.signIn("alice");
	const count = await itemCount();
	const row = service.peek("user_db", "alice");
	const res = await service.call("POST", "/puzzles/next", { as: alice, body: RANGE });
	assert.equal(res.puzzle.id, "abcd1");
	assert.equal(await itemCount(), count);
	assert.deepEqual(service.peek("user_db", "alice"), row);
	assert.equal(row.puzzle_open, undefined);
	assert.equal(row.gauntlet_open, undefined);
});

test("an empty range answers 404", async () => {
	await seed("abcd1", 1520);
	const res = await service.call("POST", "/puzzles/next", { as: alice, body: { min: 2600, max: 2800 } });
	assert.equal(res.http, 404);
	assert.equal(res.message, "No puzzles found");
});

test("a damaged puzzle is passed over, not a 500", async () => {
	await seed("dmg01", 1500);
	await connection.putItem({ TableName: "puzzle_db", Item: { pk: { S: "p#dmg01" }, sk: { S: "p" }, fen: { S: FEN }, rating: { N: "1500" }, rd: { N: "80" } } }); // NO moves, NO url
	const res = await service.call("POST", "/puzzles/next", { body: RANGE });
	assert.equal(res.http, 404);
	await seed("good1", 1500);
	assert.equal((await service.call("POST", "/puzzles/next", { body: RANGE })).puzzle.id, "good1");
});

test("a bad range is refused", async () => {
	await seed("abcd1", 1520);
	for (const body of [{ min: 1400, max: 1500 }, {}, undefined, { min: "1400", max: "1600" }, { min: 1300, max: 1500 }, { min: 3000, max: 3200 }]) {
		const res = await service.call("POST", "/puzzles/next", { as: alice, body });
		assert.equal(res.http, 400, JSON.stringify(body));
		assert.equal(res.message, "Invalid range");
	}
	for (const theme of ["nope", "", 3, ["fork"]]) {
		const res = await service.call("POST", "/puzzles/next", { as: alice, body: { ...RANGE, theme } });
		assert.equal(res.http, 400, JSON.stringify(theme));
		assert.equal(res.message, "Invalid theme");
	}
	assert.equal((await service.call("POST", "/puzzles/next", { body: { ...RANGE, rating: 1500 } })).http, 400);
});

test("the result route is gone", async () => {
	await seed("abcd1", 1520);
	const res = await service.call("POST", "/puzzles/abcd1/result", { as: alice, body: { solved: true } });
	assert.equal(res.http, 404);
});

test("GET /puzzles/:id is refused for a player", async () => {
	await seed("abcd1", 1500);
	const res = await service.call("GET", "/puzzles/abcd1", { as: alice });
	assert.equal(res.http, 403);
	assert.equal(res.puzzle, undefined);
	const served = await service.call("GET", "/puzzles/abcd1");
	assert.equal(served.http, 200);
	assert.equal(served.puzzle.id, "abcd1");
	assert.equal(served.puzzle.rating, 1500);
});

test("an id that isn't one is 400", async () => {
	for (const id of ["abc", "abcdefghi", "ab_cd", "ab%20cd"]) {
		const res = await service.call("GET", `/puzzles/${id}`);
		assert.equal(res.http, 400, id);
		assert.equal(res.message, "Invalid puzzle");
	}
});

test("an unknown id is 404", async () => {
	const res = await service.call("GET", "/puzzles/zzzz99");
	assert.equal(res.http, 404);
	assert.equal(res.message, "Puzzle not found");
});
