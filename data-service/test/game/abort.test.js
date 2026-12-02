/*
 *  abort.test.js  --  data service tests
 *	The abort rule for matched online games: 30 s to make the first move, a read past it closes the game as a draw by abort
 *  that counts on no record & no rating
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek, signIn } = service;
const db = require("../../db/index.js");
const { ABORT_MS } = require("../../utils/games.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => { service.reset(); signIn("alice"); signIn("bob"); });

const alice = player("alice");
const bob = player("bob");

const BLITZ = { initial: 180, increment: 2 };
const onlineGame = (gameId = "game1", online = true) => db.initializeGame(gameId, "alice", "bob", false, { names: { w: "Alice", b: "Bob" }, start_params: { color: "w", takebacks: 0, time_control: BLITZ }, online });
const move = (who, from, to) => call("POST", "/games/game1/move", { as: who, body: { from, to } });
const stored = (gameId = "game1") => peek("chess_db", gameId);

/** Mocks Date.now from the real time now: at(ms) moves it that many ms past the start */
function mockTime(t) {
	const T = Date.now();
	let now = T;
	t.mock.method(Date, "now", () => now);
	return { T, at: (offset) => { now = T + offset; } };
}

test("an online game starts with abort_at 30 s out", async () => {
	const now = Date.now();
	assert.equal((await onlineGame()).status, 200);
	const item = stored();
	assert.equal(item.online.BOOL, true);
	const abortAt = Number(item.abort_at.N);
	assert.ok(abortAt >= now + 29900 && abortAt <= now + 30100 + (Date.now() - now), `abort_at ${abortAt - now} ms out`);
});

test("a friend game has no abort_at", async () => {
	assert.equal((await onlineGame("game1", false)).status, 200);
	assert.equal(stored().abort_at, undefined);
	assert.equal(stored().online, undefined);
});

test("white's first move gives black a new 30 s", async (t) => {
	const { T, at } = mockTime(t);
	await onlineGame();
	at(10000);
	const first = await move(alice, "e2", "e4");
	assert.equal(first.http, 200, first.message);
	assert.equal(Number(stored().abort_at.N), T + 10000 + ABORT_MS);
});

test("black's first move removes abort_at", async () => {
	await onlineGame();
	assert.equal((await move(alice, "e2", "e4")).http, 200);
	const second = await move(bob, "e7", "e5");
	assert.equal(second.http, 200, second.message);
	assert.equal(stored().abort_at, undefined);
	assert.equal(stored().online.BOOL, true);
});

test("a read past abort_at closes the game as aborted", async (t) => {
	const { at } = mockTime(t);
	await onlineGame();
	at(ABORT_MS - 1);
	const early = await call("GET", "/games/game1", { as: alice });
	assert.deepEqual([early.game_data.state, early.timed_out], ["OPEN", undefined]);
	at(ABORT_MS);
	const late = await call("GET", "/games/game1", { as: alice });
	assert.deepEqual([late.game_data.state, late.game_data.winner, late.game_data.reason, late.timed_out], ["CLOSED", "draw", "abort", true]);
	assert.equal(stored().abort_at, undefined);
});

test("an aborted game changes no record and no rating", async (t) => {
	const { at } = mockTime(t);
	await onlineGame();
	assert.equal((await move(alice, "e2", "e4")).http, 200);
	const withoutLists = (row) => { const { open_games, closed_games, requested_games, ...rest } = row; return rest; };
	const before = { alice: withoutLists(peek("user_db", "alice")), bob: withoutLists(peek("user_db", "bob")) };
	at(ABORT_MS);
	const late = await call("GET", "/games/game1", { as: bob });
	assert.equal(late.game_data.reason, "abort");
	for (const name of ["alice", "bob"]) {
		const row = peek("user_db", name);
		assert.deepEqual(withoutLists(row), before[name], `${name}'s rating & record`);
		assert.deepEqual(JSON.parse(row.closed_games.S), ["game1"]);
		assert.deepEqual(JSON.parse(row.open_games.S), []);
	}
	assert.equal(stored().ratings, undefined);
});

test("a move saved before the abort close keeps the game going", async (t) => {
	const { at } = mockTime(t);
	await onlineGame();
	const stale = (await db.retrieveGame("game1", true)).game_data;
	at(5000);
	assert.equal((await move(alice, "e2", "e4")).http, 200);
	const closed = await db.closeGame(stale, "draw", "abort");
	assert.equal(closed.status, 409);
	assert.equal(stored().state.S, "OPEN");
});

test("a player's game list aborts an online game nobody moved in", async (t) => {
	const { at } = mockTime(t);
	await onlineGame();
	at(ABORT_MS);
	const userData = await db.pruneOpenGames((await db.retrieveUser("alice")).user_data);
	assert.deepEqual(userData.timed_out_games?.map((game) => game.game_id.S), ["game1"]);
	assert.equal(userData.friend_game_id, null);
	assert.deepEqual([stored().state.S, stored().reason.S], ["CLOSED", "abort"]);
});

test("the abort is taken before the flag", async (t) => {
	const { at } = mockTime(t);
	await db.initializeGame("game1", "alice", "bob", false, { names: { w: "Alice", b: "Bob" }, start_params: { color: "w", takebacks: 0, time_control: { initial: 60, increment: 0 } }, online: true });
	assert.equal((await move(alice, "e2", "e4")).http, 200);
	at(61000); // BOTH DUE: THE ABORT AT 30 S, BLACK'S FLAG AT 60.5 S
	const late = await call("GET", "/games/game1", { as: alice });
	assert.deepEqual([late.game_data.winner, late.game_data.reason], ["draw", "abort"]);
});

test("a move that ends the game removes abort_at", async () => {
	await db.initializeGame("game1", "alice", "bob", false, { names: { w: "Alice", b: "Bob" }, start_params: { color: "w", takebacks: 0, time_control: BLITZ, fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1" }, online: true });
	const mate = await move(alice, "a1", "a8");
	assert.equal(mate.http, 200, mate.message);
	assert.deepEqual([stored().state.S, stored().reason.S], ["CLOSED", "checkmate"]);
	assert.equal(stored().abort_at, undefined);
});

test("a read of a game another read already aborted still says it timed out", async (t) => {
	const { at } = mockTime(t);
	await onlineGame();
	const stale = (await db.retrieveGame("game1", true)).game_data;
	at(ABORT_MS);
	assert.equal((await call("GET", "/games/game1", { as: bob })).game_data.reason, "abort");
	const late = await db.closeOverdueGame(stale);
	assert.deepEqual([late.game_data.state.S, late.game_data.reason.S, late.timed_out], ["CLOSED", "abort", true]);
});
