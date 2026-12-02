/*
 *  explorer.test.js  --  data service tests
 *	Opening Explorer cache: GET & PUT /explorer/:key, the chess server's saved Lichess answers on chess_db
 *
 */

require("../helpers/env.js");
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fakeDynamo = require("../helpers/fakeDynamo.js");
fakeDynamo.install();
const { EXPLORER_TTL, loadExplorer } = require("../../db/db.explorer.js");
const { getExplorer, putExplorer } = require("../../controllers/explorerController.js");
const { getGame } = require("../../controllers/game/index.js");

beforeEach(() => { fakeDynamo.reset(); });

const KEY = `explorer-${"a".repeat(64)}`;
const DATA = { white: 10, draws: 5, black: 3, moves: [{ san: "e4", white: 6, draws: 2, black: 1 }] };

// The controller called the way express calls it, the status set like index.js's res.json
async function call(controller, key, { body, player } = {}) {
	const res = {
		http: 200,
		status(code) { this.http = code; return this; },
		json(answer) { if (Number.isInteger(answer?.status)) { this.http = answer.status; } this.body = answer; return this; },
	};
	await controller({ method: "GET", baseUrl: "/explorer", path: `/${key}`, params: { key, gameId: key }, query: {}, body, player }, res);
	return res;
}

test("a saved answer loads back", async () => {
	const saved = await call(putExplorer, KEY, { body: { data: DATA } });
	assert.equal(saved.http, 200);
	assert.deepEqual(saved.body, { status: 200 });
	const loaded = await call(getExplorer, KEY);
	assert.equal(loaded.http, 200);
	assert.deepEqual(loaded.body, { status: 200, data: DATA });
});

test("a missing key is 404 Not cached", async () => {
	const missing = await call(getExplorer, KEY);
	assert.equal(missing.http, 404);
	assert.deepEqual(missing.body, { status: 404, message: "Not cached" });
	assert.equal(await loadExplorer(KEY), null);
});

test("an item whose expireAt has passed loads as 404", async () => {
	await call(putExplorer, KEY, { body: { data: DATA } });
	fakeDynamo.poke("chess_db", KEY, { expireAt: { N: `${Math.floor(Date.now() / 1000) - 1}` } });
	assert.equal((await call(getExplorer, KEY)).http, 404);
});

test("the saved item is the data as JSON with expireAt now + 30 days in seconds", async () => {
	assert.equal(EXPLORER_TTL, 60 * 60 * 24 * 30);
	const before = Math.floor(Date.now() / 1000);
	await call(putExplorer, KEY, { body: { data: DATA } });
	const after = Math.floor(Date.now() / 1000);
	const item = fakeDynamo.peek("chess_db", KEY);
	assert.deepEqual(Object.keys(item).sort(), ["expireAt", "explorer", "game_id"]);
	assert.equal(item.game_id.S, KEY);
	assert.deepEqual(JSON.parse(item.explorer.S), DATA);
	const expireAt = Number(item.expireAt.N);
	assert.ok(expireAt >= before + EXPLORER_TTL && expireAt <= after + EXPLORER_TTL, item.expireAt.N);
});

test("a request with a player is 403 on both routes", async () => {
	await call(putExplorer, KEY, { body: { data: DATA } });
	const player = { id: "alice" };
	const read = await call(getExplorer, KEY, { player });
	assert.equal(read.http, 403);
	assert.equal(read.body.data, undefined);
	const write = await call(putExplorer, KEY, { body: { data: { ...DATA, white: 99 } }, player });
	assert.equal(write.http, 403);
	assert.deepEqual(JSON.parse(fakeDynamo.peek("chess_db", KEY).explorer.S), DATA);
});

test("a key that isn't explorer- and 64 hex characters is 400 on both routes", async () => {
	for (const key of ["game1", "a".repeat(64), `explorer-${"A".repeat(64)}`, `explorer-${"a".repeat(63)}`, `explorer-${"a".repeat(65)}`, `explorer-${"g".repeat(64)}`, `${KEY}x`]) {
		assert.equal((await call(getExplorer, key)).http, 400, key);
		assert.equal((await call(putExplorer, key, { body: { data: DATA } })).http, 400, key);
		assert.equal(fakeDynamo.peek("chess_db", key), undefined, key);
	}
});

test("data that is a string, missing or over 8000 characters of JSON is 400", async () => {
	const big = { ...DATA, moves: [{ san: "x".repeat(8000), white: 0, draws: 0, black: 0 }] };
	for (const body of [{ data: JSON.stringify(DATA) }, {}, undefined, { data: null }, { data: [1] }, { data: big }]) {
		assert.equal((await call(putExplorer, KEY, { body })).http, 400, JSON.stringify(body)?.slice(0, 80));
	}
	assert.equal(fakeDynamo.peek("chess_db", KEY), undefined);
});

test("reading an explorer key through the game read never answers the data", async () => {
	await call(putExplorer, KEY, { body: { data: DATA } });
	for (const player of [undefined, { id: "alice" }]) {
		const res = await call(getGame, KEY, { player });
		assert.equal(res.http, 404); // NOT A GAME (db/db.games.js retrieveGame)
		assert.equal(JSON.stringify(res).includes("e4"), false);
	}
});
