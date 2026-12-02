/*
 *  puzzles.test.js  --  data service tests
 *	Puzzles: POST /puzzles/next, GET /puzzles/:puzzleId and POST /puzzles/:puzzleId/result on puzzle_db, the puzzle rating on user_db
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

async function attempt(userId, id) {
	const { Item } = await connection.getItem({ TableName: "puzzle_db", Key: { pk: { S: `u#${userId}` }, sk: { S: id } } });
	return Item;
}

async function itemCount() {
	return (await connection.scan({ TableName: "puzzle_db" })).Count;
}

test("a signed in player gets a puzzle near their rating and it becomes their open puzzle", async () => {
	const seeded = await seed("abcd1", 1520, ["fork"]);
	await seed("far01", 2400);
	const res = await service.call("POST", "/puzzles/next", { as: alice });
	assert.equal(res.http, 200);
	assert.equal(res.rated, true);
	assert.deepEqual(res.puzzle, { id: "abcd1", fen: FEN, moves: seeded.moves, rating: 1520, rd: 80, themes: ["fork"], url: seeded.url });
	assert.deepEqual(res.puzzle_rating, { rating: 1500, rd: 350, vol: 0.06, attempts: 0 });
	assert.equal(service.peek("user_db", "alice").puzzle_open.S, "abcd1");
	assert.ok(Number((await attempt("alice", "abcd1")).at.N) > 0);
});

test("the open puzzle is served again until it has a result", async () => {
	await seed("fork1", 1500, ["fork"]);
	await seed("pin01", 1510, ["pin"]);
	const first = await service.call("POST", "/puzzles/next", { as: alice });
	const otherTheme = first.puzzle.id == "fork1" ? "pin" : "fork";
	const second = await service.call("POST", "/puzzles/next", { as: alice, body: { theme: otherTheme } });
	assert.equal(second.http, 200);
	assert.equal(second.puzzle.id, first.puzzle.id);
	assert.equal(second.rated, true);
});

test("a puzzle with an attempt is never picked again", async () => {
	for (let run = 0; run < 20; run++) {
		service.reset();
		await seed("seen1", 1500);
		await seed("fresh", 1530);
		await connection.putItem({ TableName: "puzzle_db", Item: { pk: { S: "u#alice" }, sk: { S: "seen1" }, at: { N: "1" } } });
		const res = await service.call("POST", "/puzzles/next", { as: alice });
		assert.equal(res.puzzle?.id, "fresh", `run ${run}`);
	}
});

test("a theme only gives puzzles with that theme", async () => {
	await seed("fork1", 1500, ["fork"]);
	await seed("pin01", 1510, ["pin", "middlegame"]);
	for (let run = 0; run < 10; run++) {
		const res = await service.call("POST", "/puzzles/next", { body: { theme: "pin" } });
		assert.equal(res.puzzle.id, "pin01");
	}
});

test("an unknown theme is 400", async () => {
	await seed("fork1", 1500, ["fork"]);
	for (const theme of ["bogus", "", 3, ["fork"]]) {
		const res = await service.call("POST", "/puzzles/next", { as: alice, body: { theme } });
		assert.equal(res.http, 400, JSON.stringify(theme));
		assert.equal(res.message, "Invalid theme");
	}
	assert.equal(service.peek("user_db", "alice").puzzle_open, undefined);
});

test("the nearest band with a puzzle is used", async () => {
	await seed("near1", 1720);
	const res = await service.call("POST", "/puzzles/next", { as: alice });
	assert.equal(res.http, 200);
	assert.equal(res.puzzle.id, "near1");
});

test("nothing within 200 points is 404", async () => {
	await seed("far01", 1750);
	await seed("far02", 1250);
	const res = await service.call("POST", "/puzzles/next", { as: alice });
	assert.equal(res.http, 404);
	assert.equal(res.message, "No puzzles found");
	assert.equal(service.peek("user_db", "alice").puzzle_open, undefined);
});

test("no player: a puzzle near 1500, nothing written", async () => {
	await seed("mid01", 1540);
	await seed("far01", 2000);
	const count = await itemCount();
	for (const options of [{}, { guest: "guestgame1" }]) {
		const res = await service.call("POST", "/puzzles/next", options);
		assert.equal(res.http, 200);
		assert.equal(res.puzzle.id, "mid01");
		assert.equal(res.rated, false);
		assert.equal(res.puzzle_rating, null);
	}
	assert.equal(await itemCount(), count);
});

test("a solved result raises the rating once", async () => {
	await seed("abcd1", 1500);
	const next = await service.call("POST", "/puzzles/next", { as: alice });
	const res = await service.call("POST", `/puzzles/${next.puzzle.id}/result`, { as: alice, body: { solved: true } });
	assert.equal(res.http, 200);
	assert.equal(res.counted, true);
	assert.equal(res.rating.before, 1500);
	assert.ok(res.rating.after > res.rating.before, JSON.stringify(res.rating));
	const row = service.peek("user_db", "alice");
	assert.equal(row.puzzle_attempts.N, "1");
	assert.equal(row.puzzle_rating.N, `${res.rating.after}`);
	assert.equal(row.puzzle_open, undefined);
	const again = await service.call("POST", `/puzzles/${next.puzzle.id}/result`, { as: alice, body: { solved: true } });
	assert.equal(again.http, 200);
	assert.equal(again.counted, false);
	assert.equal(again.rating, undefined);
	assert.deepEqual(service.peek("user_db", "alice"), row);
});

test("a result for a puzzle that isn't open is not counted", async () => {
	await seed("abcd1", 1500);
	await seed("other", 1510);
	service.signIn("alice");
	await connection.updateItem({ TableName: "user_db", Key: { user_id: { S: "alice" } }, UpdateExpression: "SET puzzle_open = :id", ExpressionAttributeValues: { ":id": { S: "other" } } });
	const row = service.peek("user_db", "alice");
	const res = await service.call("POST", "/puzzles/abcd1/result", { as: alice, body: { solved: false } });
	assert.equal(res.http, 200);
	assert.equal(res.counted, false);
	assert.deepEqual(service.peek("user_db", "alice"), row);
});

test("a result needs a signed in player", async () => {
	await seed("abcd1", 1500);
	assert.equal((await service.call("POST", "/puzzles/abcd1/result", { body: { solved: true } })).http, 401);
	assert.equal((await service.call("POST", "/puzzles/abcd1/result", { guest: "guestgame1", body: { solved: true } })).http, 403);
});

test("solved must be a boolean", async () => {
	await seed("abcd1", 1500);
	await service.call("POST", "/puzzles/next", { as: alice });
	for (const body of [{ solved: "true" }, { solved: 1 }, { solved: null }, {}, undefined]) {
		const res = await service.call("POST", "/puzzles/abcd1/result", { as: alice, body });
		assert.equal(res.http, 400, JSON.stringify(body));
		assert.equal(res.message, "Invalid result");
	}
	assert.equal((await service.call("POST", "/puzzles/abcd1/result", { as: alice, body: { solved: true, rating: 3000 } })).http, 400);
	assert.equal((await service.call("POST", "/puzzles/ab-cd/result", { as: alice, body: { solved: true } })).message, "Invalid puzzle");
	assert.equal(service.peek("user_db", "alice").puzzle_open.S, "abcd1");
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

/* ---------------------------------------------------------------- */
// The user row, concurrent requests & damaged items
/* ---------------------------------------------------------------- */

const db = require("../../db/index.js");

test("a pick never makes a user row: a player with no row gets 404 and nothing is written", async () => {
	await seed("abcd1", 1500);
	const count = await itemCount();
	const res = await db.nextPuzzle({ id: "ghost" });
	assert.deepEqual(res, { status: 404, message: "No puzzles found" });
	assert.equal(service.peek("user_db", "ghost"), undefined);
	assert.equal(await itemCount(), count);
});

test("a row deleted while its pick is saved is not made again, and its attempt is taken back", async () => {
	await seed("abcd1", 1500);
	service.signIn("alice");
	const count = await itemCount();
	connection.putItem = async (params) => { // DELETE MY DATA LANDS BETWEEN THE ATTEMPT AND puzzle_open
		await Object.getPrototypeOf(connection).putItem.call(connection, params);
		await connection.deleteItem({ TableName: "user_db", Key: { user_id: { S: "alice" } } });
	};
	try {
		const res = await db.nextPuzzle({ id: "alice" });
		assert.deepEqual(res, { status: 404, message: "No puzzles found" });
	} finally { delete connection.putItem; }
	assert.equal(service.peek("user_db", "alice"), undefined);
	assert.equal(await itemCount(), count);
});

test("parallel picks give one open puzzle, and every answer is that puzzle", async () => {
	for (const [id, rating] of [["pz001", 1500], ["pz002", 1510], ["pz003", 1520], ["pz004", 1530]]) { await seed(id, rating); }
	const count = await itemCount();
	service.signIn("alice");
	const answers = await Promise.all([1, 2, 3].map(() => db.nextPuzzle({ id: "alice" })));
	const open = service.peek("user_db", "alice").puzzle_open.S;
	assert.deepEqual(answers.map((res) => [res.status, res.puzzle.id, res.rated]), [[200, open, true], [200, open, true], [200, open, true]]);
	const added = await itemCount() - count; // A LOSING PICK'S ATTEMPT STAYS (IT ONLY HIDES ONE PUZZLE): TAKING IT BACK COULD TAKE THE WINNER'S
	assert.ok(added >= 1 && added <= 3, `${added} attempts`);
	assert.ok(await attempt("alice", open));
});

test("a damaged open puzzle is replaced, not a 500", async () => {
	await seed("abcd1", 1500);
	service.signIn("alice");
	await connection.putItem({ TableName: "puzzle_db", Item: { pk: { S: "p#dmg01" }, sk: { S: "p" }, fen: { S: FEN }, rating: { N: "1500" }, rd: { N: "80" } } }); // NO moves, NO url
	await connection.updateItem({ TableName: "user_db", Key: { user_id: { S: "alice" } }, UpdateExpression: "SET puzzle_open = :id", ExpressionAttributeValues: { ":id": { S: "dmg01" } } });
	const res = await service.call("POST", "/puzzles/next", { as: alice });
	assert.equal(res.http, 200);
	assert.equal(res.puzzle.id, "abcd1");
	assert.equal(service.peek("user_db", "alice").puzzle_open.S, "abcd1");
	assert.equal((await service.call("GET", "/puzzles/dmg01")).http, 404);
});

test("two results at once are counted once", async () => {
	await seed("abcd1", 1500);
	await service.call("POST", "/puzzles/next", { as: alice });
	const pending = service.peek("user_db", "alice");
	connection.getItem = async (params) => (params.TableName == "user_db" ? { Item: structuredClone(pending) } : Object.getPrototypeOf(connection).getItem.call(connection, params)); // BOTH READ THE ROW BEFORE EITHER SAVES
	let results;
	try {
		results = await Promise.all([true, false].map((solved) => db.savePuzzleResult({ id: "alice" }, "abcd1", solved)));
	} finally { delete connection.getItem; }
	assert.deepEqual(results.map((res) => res.counted).sort(), [false, true]);
	assert.equal(service.peek("user_db", "alice").puzzle_attempts.N, "1");
});
