/*
 *  dueWarnings.test.js  --  data service tests
 *	Due Deadline Warnings (db/db.games.js, db/db.invites.js, db/db.notify.js)
 *  A timed friend game that's going is on the due list (due & warn_at, the due-games index) at its warning time; POST /games/due/claim hands
 *  each warning out once
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek, signIn } = service;
const fakeDynamo = require("../helpers/fakeDynamo.js");
const db = require("../../db/index.js");
const { deadlineWarnAt } = require("../../utils/games.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => { service.reset(); signIn("alice"); signIn("bob"); });

const alice = player("alice");
const bob = player("bob");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const timedGame = (gameId, options = {}) => db.initializeGame(gameId, "alice", "bob", false, { names: { w: "Alice", b: "Bobby" }, start_params: { color: "w", days_per_move: 3 }, inviter_id: "alice", ...options });
const move = (who, gameId, from, to) => call("POST", `/games/${gameId}/move`, { as: who, body: { from, to } });
const claim = (now) => call("POST", "/games/due/claim", { body: { now } });
const warnAt = (gameId) => Number(peek("chess_db", gameId).warn_at.N);
const onList = (gameId) => peek("chess_db", gameId).due?.S == "friend" && !!peek("chess_db", gameId).warn_at;

/* ---------------------------------------------------------------- */
// The list
/* ---------------------------------------------------------------- */

describe("the due list", () => {
	test("a move in a timed friend game puts it on the due list at its warning time", async () => {
		await timedGame("game1");
		const moved = await move(alice, "game1", "e2", "e4");
		assert.equal(moved.http, 200, moved.message);
		const item = peek("chess_db", "game1");
		assert.equal(item.due.S, "friend");
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
		assert.equal(Number(item.warn_at.N), Number(item.move_deadline.N) - 12 * 3600);
	});

	test("accepting a timed invite puts the game on the due list", async () => {
		await timedGame("invite1", { pending: true });
		assert.equal(onList("invite1"), false); // ITS CLOCK HASN'T STARTED
		const accepted = await call("POST", "/games/invite1/accept", { as: bob });
		assert.equal(accepted.http, 200, accepted.message);
		const item = peek("chess_db", "invite1");
		assert.equal(item.due.S, "friend");
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
	});

	test("joining a timed challenge link puts the game on the due list", async () => {
		const link = await call("POST", "/games/challenge", { as: alice, body: { color: "w", days_per_move: 1 } });
		const gameId = link.game_data.game_id;
		assert.equal(onList(gameId), false);
		assert.equal((await call("POST", `/games/${gameId}/join`, { as: bob })).http, 200);
		const item = peek("chess_db", gameId);
		assert.equal(Number(item.warn_at.N), Number(item.move_deadline.N) - 4 * 3600);
	});

	test("a game with no deadline, an AI game and a cards game are never on the list", async () => {
		await db.initializeGame("untimed", "alice", "bob", false, { start_params: { color: "w" }, inviter_id: "alice" });
		await move(alice, "untimed", "e2", "e4");
		await db.initializeGame("ai1", "alice", "CHESS_AI", 3, { start_params: { color: "w", days_per_move: 3 } });
		await move(alice, "ai1", "e2", "e4");
		await db.initializeGame("cards1", "alice", "bob", false, { start_params: { color: "w", days_per_move: 3 }, cards: { state: "{}", fen: START } });
		for (const gameId of ["untimed", "ai1", "cards1"]) { assert.equal(onList(gameId), false, gameId); }
	});

	test("the game ending takes it off the list", async () => {
		for (const gameId of ["mate", "forfeit", "draw", "timeout"]) { await timedGame(gameId); assert.equal(onList(gameId), true, gameId); }
		for (const [who, from, to] of [[alice, "f2", "f3"], [bob, "e7", "e5"], [alice, "g2", "g4"], [bob, "d8", "h4"]]) { await move(who, "mate", from, to); }
		await call("POST", "/games/forfeit/forfeit", { as: alice });
		await call("POST", "/games/draw/draw", { as: alice });
		await call("POST", "/games/draw/draw", { as: bob });
		fakeDynamo.poke("chess_db", "timeout", { move_deadline: { N: `${Math.floor(Date.now() / 1000) - 10}` } });
		await call("GET", "/games/timeout", { as: alice });
		for (const gameId of ["mate", "forfeit", "draw", "timeout"]) {
			assert.equal(peek("chess_db", gameId).state.S, "CLOSED", gameId);
			assert.equal(peek("chess_db", gameId).due, undefined, gameId);
			assert.equal(peek("chess_db", gameId).warn_at, undefined, gameId);
		}
	});
});

/* ---------------------------------------------------------------- */
// Claim
/* ---------------------------------------------------------------- */

describe("claiming due warnings", () => {
	test("claim returns a game whose warning time has passed, with the side to move and the opponent's name", async () => {
		await timedGame("game1");
		const at = warnAt("game1");
		assert.deepEqual((await claim(at - 1)).games, []); // NOT YET
		assert.equal(onList("game1"), true);
		const claimed = await claim(at);
		assert.equal(claimed.http, 200, claimed.message);
		assert.deepEqual(claimed.games, [{ game_id: "game1", player_id: "alice", opponent_id: "bob", opponent_name: "Bobby", move_deadline: Number(peek("chess_db", "game1").move_deadline.N) }]);
		await move(alice, "game1", "e2", "e4");
		const black = await claim(warnAt("game1"));
		assert.deepEqual(black.games.map((game) => [game.player_id, game.opponent_id, game.opponent_name]), [["bob", "alice", "Alice"]]);
	});

	test("a claimed game is not returned again", async () => {
		await timedGame("game1");
		const at = warnAt("game1");
		assert.equal((await claim(at)).games.length, 1);
		assert.equal(onList("game1"), false);
		assert.deepEqual((await claim(at + 60)).games, []);
	});

	test("the next move puts it back with the new deadline", async () => {
		await timedGame("game1");
		await claim(warnAt("game1"));
		await move(alice, "game1", "e2", "e4");
		const item = peek("chess_db", "game1");
		assert.equal(onList("game1"), true);
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
		assert.equal((await claim(Number(item.warn_at.N))).games[0].move_deadline, Number(item.move_deadline.N));
	});

	test("a game whose deadline has already passed is taken off the list and not returned", async () => {
		await timedGame("game1");
		const deadline = Number(peek("chess_db", "game1").move_deadline.N);
		assert.deepEqual((await claim(deadline)).games, []);
		assert.equal(onList("game1"), false);
	});

	test("two claims at the same instant return the game once", async () => {
		await timedGame("game1");
		await timedGame("game2");
		const at = Math.max(warnAt("game1"), warnAt("game2"));
		const direct = await Promise.all([db.claimDueWarnings(at), db.claimDueWarnings(at)]); // BOTH READ THE INDEX BEFORE EITHER REMOVES
		assert.deepEqual(direct.flatMap((claimed) => claimed.games.map((game) => game.game_id)).sort(), ["game1", "game2"]);
		await timedGame("game3");
		const routes = await Promise.all([claim(warnAt("game3")), claim(warnAt("game3"))]);
		assert.equal(routes.flatMap((claimed) => claimed.games).length, 1);
	});

	test("claim returns at most 25", async () => {
		for (let n = 0; n < 30; n++) { await timedGame(`game${n}`); }
		const at = Math.max(...Array.from({ length: 30 }, (_, n) => warnAt(`game${n}`)));
		assert.equal((await claim(at)).games.length, 25);
		assert.equal((await claim(at)).games.length, 5);
	});

	test("claim takes a whole number of seconds and no player", async () => {
		for (const now of ["1", 1.5, -1, null]) { assert.equal((await claim(now)).http, 400, String(now)); }
		assert.equal((await call("POST", "/games/due/claim", { as: alice, body: { now: 1 } })).http, 403);
	});
});
