/*
 *  liveGames.test.js  --  data service tests
 *	Spectating: the live-games index (db/db.watch.js retrieveLiveGames, the live & live_at updateGame & closeGame save) & GET /games/live
 *  A watchable friend game joins the list with its first move, every move puts it on top, any ending takes it off
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek } = service;
const fakeDynamo = require("../helpers/fakeDynamo.js");
const db = require("../../db/index.js");
const { LIVE_FIELDS } = require("../../db/db.watch.js");
const fs = require("node:fs");
const path = require("node:path");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => service.reset());

const alice = player("alice");
const bob = player("bob");
const carol = player("carol");

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

const friendGame = (gameId, white, black, params) => db.initializeGame(gameId, white, black, false, {
	names: { w: white, b: black }, start_params: { color: "w", ...params }, inviter_id: white,
});
const move = (gameId, as, from, to) => call("POST", `/games/${gameId}/move`, { as, body: { from, to } });
const live = async () => (await db.retrieveLiveGames()).games;
const notLive = (gameId) => {
	const item = peek("chess_db", gameId);
	assert.equal(item.live, undefined, gameId);
	assert.equal(item.live_at, undefined, gameId);
};
const ended = (gameId) => assert.match(peek("chess_db", gameId).ended_at?.N ?? "", /^\d+$/, gameId); // EPOCH SECONDS

/* ---------------------------------------------------------------- */
// Joining & Leaving
/* ---------------------------------------------------------------- */

describe("the live list", () => {
	test("a watchable game joins the list with its first move", async () => {
		await friendGame("game1", "alice", "bob");
		assert.deepEqual(await live(), []);
		await move("game1", alice, "e2", "e4");
		assert.deepEqual(await live(), [{ game_id: "game1", white_name: "alice", black_name: "bob" }]);
		const item = peek("chess_db", "game1");
		assert.equal(item.live.S, "friend");
		assert.ok(Math.abs(Number(item.live_at.N) - Date.now() / 1000) <= 5, item.live_at.N);
	});

	test("a later move moves it to the top", async () => {
		await friendGame("game1", "alice", "bob");
		await friendGame("game2", "carol", "dave");
		await move("game1", alice, "e2", "e4");
		await move("game2", carol, "e2", "e4");
		const now = Math.floor(Date.now() / 1000);
		fakeDynamo.poke("chess_db", "game1", { live_at: { N: `${now - 100}` } }); // GAME 1 MOVED LONGEST AGO
		fakeDynamo.poke("chess_db", "game2", { live_at: { N: `${now - 50}` } });
		assert.deepEqual((await live()).map((game) => game.game_id), ["game2", "game1"]);
		await move("game1", bob, "e7", "e5");
		assert.deepEqual((await live()).map((game) => game.game_id), ["game1", "game2"]);
	});

	test("a game with spectators off, an AI game and a card game never join", async () => {
		await friendGame("off1", "alice", "bob", { spectators: 0 });
		await move("off1", alice, "e2", "e4");
		await db.initializeGame("ai1", "carol", "CHESS_AI", 3, { start_params: { color: "w" } });
		await move("ai1", carol, "e2", "e4");
		const cards = (await db.initializeGame("cards1", "dave", "CHESS_AI", 3, { start_params: { color: "w" }, cards: { state: "{}" } })).game_data;
		await db.updateGame(cards, false);
		assert.deepEqual(await live(), []);
		for (const gameId of ["off1", "ai1", "cards1"]) { notLive(gameId); }
	});

	test("every ending takes it off and saves when it ended", async () => {
		// A MATING MOVE (FOOL'S MATE)
		await friendGame("mate1", "alice", "bob");
		await move("mate1", alice, "f2", "f3");
		await move("mate1", bob, "e7", "e5");
		await move("mate1", alice, "g2", "g4");
		assert.equal(peek("chess_db", "mate1").live.S, "friend");
		const mated = (await move("mate1", bob, "d8", "h4")).game_data;
		assert.equal(mated.reason, "checkmate");
		assert.equal(typeof mated.ended_at, "number"); // THE ANSWER TO THE ENDING MOVE CARRIES IT TOO
		notLive("mate1");
		ended("mate1");

		// A FORFEIT
		await friendGame("forfeit1", "alice", "bob");
		await move("forfeit1", alice, "e2", "e4");
		await call("POST", "/games/forfeit1/forfeit", { as: bob });
		notLive("forfeit1");
		ended("forfeit1");

		// AN AGREED DRAW
		await friendGame("draw1", "alice", "bob");
		await move("draw1", alice, "e2", "e4");
		await call("POST", "/games/draw1/draw", { as: alice });
		const drawn = (await call("POST", "/games/draw1/draw", { as: bob })).game_data;
		assert.equal(drawn.reason, "agreement");
		assert.equal(typeof drawn.ended_at, "number");
		notLive("draw1");
		ended("draw1");

		// A TIMEOUT
		await friendGame("time1", "alice", "bob", { days_per_move: 1 });
		await move("time1", alice, "e2", "e4");
		assert.equal(peek("chess_db", "time1").live.S, "friend");
		fakeDynamo.poke("chess_db", "time1", { move_deadline: { N: `${Math.floor(Date.now() / 1000) - 60}` } });
		assert.equal((await db.retrieveGame("time1")).timed_out, true);
		notLive("time1");
		ended("time1");
		assert.deepEqual(await live(), []);
	});

	test("at most 50, and nothing but names and the game id", async () => {
		for (let i = 0; i < 51; i++) {
			await friendGame(`game${i}`, `white${i}`, `black${i}`);
			fakeDynamo.poke("chess_db", `game${i}`, { live: { S: "friend" }, live_at: { N: `${1000 + i}` } });
		}
		const games = await live();
		assert.equal(games.length, 50);
		assert.equal(games[0].game_id, "game50"); // NEWEST FIRST
		for (const game of games) { assert.deepEqual(Object.keys(game).sort(), ["black_name", "game_id", "white_name"]); }
	});

	test("a missing name is null", async () => {
		await db.initializeGame("game1", "alice", "bob", false, { names: { w: "alice" }, start_params: { color: "w" }, inviter_id: "alice" });
		await move("game1", alice, "e2", "e4");
		assert.deepEqual(await live(), [{ game_id: "game1", white_name: "alice", black_name: null }]);
	});

	test("GET /games/live answers before the /:gameId routes", async () => {
		await friendGame("game1", "alice", "bob");
		await move("game1", alice, "e2", "e4");
		const response = await call("GET", "/games/live", { as: carol });
		assert.equal(response.http, 200, response.message);
		assert.deepEqual(response.games, [{ game_id: "game1", white_name: "alice", black_name: "bob" }]);
		assert.equal((await call("GET", "/games/live")).http, 401);
	});
});

/* ---------------------------------------------------------------- */
// Overdue Games
/* ---------------------------------------------------------------- */

describe("overdue games", () => {
	const secondsAgo = (seconds) => `${Math.floor(Date.now() / 1000) - seconds}`;

	test("a game whose move deadline passed is left off the list", async () => {
		await friendGame("game1", "alice", "bob", { days_per_move: 1 });
		await move("game1", alice, "e2", "e4");
		fakeDynamo.poke("chess_db", "game1", { move_deadline: { N: secondsAgo(1) } });
		assert.deepEqual(await live(), []);
	});

	test("a game past its abort time is left off the list", async () => {
		await friendGame("game1", "alice", "bob");
		await move("game1", alice, "e2", "e4");
		fakeDynamo.poke("chess_db", "game1", { abort_at: { N: `${Date.now() - 1000}` } }); // abort_at IS EPOCH ms (abortAt in utils/games.js)
		assert.deepEqual(await live(), []);
	});

	test("a timed game past its flag is left off the list", async () => {
		await friendGame("game1", "alice", "bob", { time_control: { initial: 60, increment: 0 } });
		await move("game1", alice, "e2", "e4");
		assert.ok(peek("chess_db", "game1").turn_started_at, "the clock started");
		fakeDynamo.poke("chess_db", "game1", { turn_started_at: { N: `${Date.now() - 60000}` }, white_ms: { N: "1000" }, black_ms: { N: "1000" } }); // LAG CAP IS 500 MS
		assert.deepEqual(await live(), []);
	});

	test("an overdue game has no Watch button", async () => {
		await friendGame("game1", "alice", "bob", { days_per_move: 1 });
		await move("game1", alice, "e2", "e4");
		const aliceRow = { user_id: { S: "alice" }, open_games: { S: JSON.stringify(["game1"]) } };
		assert.equal((await db.watchGameIds([aliceRow], "carol")).alice, "game1"); // WATCHABLE BEFORE ITS DEADLINE
		fakeDynamo.poke("chess_db", "game1", { move_deadline: { N: secondsAgo(1) } });
		const ids = await db.watchGameIds([aliceRow], "carol");
		assert.equal(ids.alice, null);
	});

	test("the live-games index projects every field the live list reads", () => {
		const tf = fs.readFileSync(path.join(__dirname, "../../../terraform/modules/dynamodb/main.tf"), "utf8");
		const block = tf.match(/name\s*=\s*"live-games"[^}]*?non_key_attributes\s*=\s*\[([^\]]*)\]/); // [^}]: STAYS INSIDE THE live-games BLOCK
		assert.ok(block, "live-games index with non_key_attributes");
		const projected = [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
		assert.ok(Array.isArray(LIVE_FIELDS), "LIVE_FIELDS");
		// Both ways: a field the index stores but the list doesn't read (a player id) fails too
		assert.deepEqual([...projected].sort(), LIVE_FIELDS.filter((f) => f !== "game_id").sort());
	});
});
