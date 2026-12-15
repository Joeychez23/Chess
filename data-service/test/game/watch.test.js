/*
 *  watch.test.js  --  data service tests
 *	Spectating: GET /games/:gameId/watch (controllers/game/game.watch.js) & the spectators setting on invites & challenge links
 *  Any signed in player may read a friend game that can be watched, every other game answers one refusal
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke } = service;
const db = require("../../db/index.js");
const { friendGame } = require("../helpers/games.js");

useService();

const { alice, bob, carol } = players;

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

const watch = (gameId) => call("GET", `/games/${gameId}/watch`, { as: carol });
const savedParams = (gameId) => JSON.parse(peek("chess_db", gameId).start_params.S);

/* ---------------------------------------------------------------- */
// Watch
/* ---------------------------------------------------------------- */

describe("watching a game", () => {
	test("a signed-in player who isn't in a friend game can read it", async () => {
		await friendGame("game1");
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		const response = await watch("game1");
		assert.equal(response.http, 200);
		assert.equal(response.game_data.game_id, "game1");
		assert.deepEqual(response.game_data.moves, ["e4"]);
		assert.deepEqual(response.ratings, { alice: { rating: 1500, rated_games: 0 }, bob: { rating: 1500, rated_games: 0 } }); // THE NAMES BY THE CLOCKS
	});

	test("a finished game can be watched for 10 minutes after it ends, then never", async () => {
		await friendGame("game1");
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		await call("POST", "/games/game1/forfeit", { as: bob });
		const justOver = await watch("game1");
		assert.equal(justOver.http, 200); // A SPECTATOR WHO WAS WATCHING STILL SEES THE RESULT
		assert.equal(justOver.game_data.state, "CLOSED");

		poke("chess_db", "game1", { ended_at: { N: `${Math.floor(Date.now() / 1000) - 11 * 60}` } });
		const later = await watch("game1");
		assert.equal(later.http, 403);
		assert.equal(later.message, "This game can't be watched");
		assert.equal(later.game_data, undefined);
	});

	test("no player gets nothing", async () => {
		await friendGame("game1");
		assert.equal((await call("GET", "/games/game1/watch")).http, 401);
	});

	test("an AI game, a card game, an invite and a game with spectators off answer the same refusal", async () => {
		await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w" } });
		await db.initializeGame("cards1", "alice", "CHESS_AI", 3, { start_params: { color: "w" }, cards: { state: "{}" } });
		await friendGame("invite1", "alice", "bob", { pending: true });
		await friendGame("off1", "alice", "bob", { params: { spectators: 0 } });
		for (const gameId of ["ai1", "cards1", "invite1", "off1"]) {
			const response = await watch(gameId);
			assert.equal(response.http, 403, gameId);
			assert.equal(response.message, "This game can't be watched", gameId);
			assert.equal(response.game_data, undefined, gameId);
		}
	});

	test("a read that closes an overdue game says it timed out, refused or not", async () => {
		const past = { move_deadline: { N: `${Math.floor(Date.now() / 1000) - 10}` } }; // PAST ITS MOVE DEADLINE
		await friendGame("game1", "alice", "bob", { params: { days_per_move: 1 } });
		poke("chess_db", "game1", past);
		const read = await watch("game1");
		assert.deepEqual([read.http, read.timed_out, read.game_data.state, read.game_data.reason], [200, true, "CLOSED", "timeout"]);

		await friendGame("off1", "alice", "bob", { params: { days_per_move: 1, spectators: 0 } });
		poke("chess_db", "off1", past);
		const refused = await watch("off1");
		assert.deepEqual([refused.http, refused.timed_out, refused.closed_game.game_id, refused.closed_game.reason], [403, true, "off1", "timeout"]);
		assert.equal(refused.game_data, undefined); // THE CHESS SERVER TELLS BOTH PLAYERS, THE SPECTATOR STILL SEES NOTHING
	});

	test("a game that isn't there answers as a read of it does", async () => {
		const read = await call("GET", "/games/missing", { as: carol });
		assert.deepEqual(await watch("missing"), read);
		assert.equal(read.http, 404);
	});
});

/* ---------------------------------------------------------------- */
// Spectators Setting
/* ---------------------------------------------------------------- */

describe("the spectators setting", () => {
	test("an invite or a challenge can turn spectators off", async () => {
		for (const path of ["/games/invite", "/games/challenge"]) {
			const body = path == "/games/invite" ? { opponent_id: "bob" } : {};
			const off = await call("POST", path, { as: alice, body: { ...body, spectators: 0 } });
			assert.equal(off.http, 200, off.message);
			assert.equal(savedParams(off.game_data.game_id).spectators, 0, path);
			for (const spectators of [1, undefined]) {
				const on = await call("POST", path, { as: alice, body: { ...body, spectators } });
				assert.equal(on.http, 200, on.message);
				assert.ok(!("spectators" in savedParams(on.game_data.game_id)), path);
			}
			const bad = await call("POST", path, { as: alice, body: { ...body, spectators: "no" } });
			assert.equal(bad.http, 400, path);
			assert.equal(bad.message, "Invalid spectators", path);
		}
	});

	test("a rematch of a game with spectators off is off too", async () => {
		const created = (await friendGame("game1", "alice", "bob", { params: { spectators: 0 } })).game_data;
		await db.closeGame(created, "w", "forfeit");
		await call("POST", "/games/game1/rematch", { as: alice });
		const second = await call("POST", "/games/game1/rematch", { as: bob });
		assert.equal(second.status, 200, second.message);
		assert.equal((await watch(second.new_game_id)).http, 403);
	});
});
