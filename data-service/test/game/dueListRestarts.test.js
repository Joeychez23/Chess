/*
 *  dueListRestarts.test.js  --  data service tests
 *	Due List Restarts (db/db.games.js)
 *  A timed friend game whose clock starts again without a plain move, a rematch or an accepted takeback, is put on the due list (due & warn_at)
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke } = service;
const db = require("../../db/index.js");
const { deadlineWarnAt } = require("../../utils/games.js");
const { friendGame } = require("../helpers/games.js");

useService();

const { alice, bob } = players;

const timed = { days_per_move: 3 };
const claim = (now) => call("POST", "/games/due/claim", { body: { now } });
const onList = (gameId) => peek("chess_db", gameId).due?.S == "friend" && !!peek("chess_db", gameId).warn_at;

describe("due list restarts", () => {
	test("a rematch of a timed friend game starts on the due list at its warning time", async () => {
		const created = (await friendGame("game1", "alice", "bob", { params: timed })).game_data;
		await db.closeGame(created, "w", "forfeit");
		assert.equal(onList("game1"), false); // THE ENDED GAME IS OFF THE LIST
		await call("POST", "/games/game1/rematch", { as: alice });
		const rematch = await call("POST", "/games/game1/rematch", { as: bob });
		assert.equal(rematch.status, 200, rematch.message);
		const item = peek("chess_db", rematch.new_game_id);
		assert.equal(item.due.S, "friend");
		assert.ok(item.move_deadline);
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
	});

	test("an accepted takeback puts a claimed timed game back on the due list", async () => {
		await friendGame("game1", "alice", "bob", { params: timed });
		assert.equal((await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } })).http, 200);
		assert.equal((await claim(Number(peek("chess_db", "game1").warn_at.N))).games.length, 1);
		assert.equal(onList("game1"), false); // CLAIMED: OFF THE LIST UNTIL THE CLOCK STARTS AGAIN
		assert.equal((await call("POST", "/games/game1/takeback", { as: alice })).requested, true);
		const accepted = await call("POST", "/games/game1/takeback", { as: bob });
		assert.equal(accepted.http, 200, accepted.message);
		const item = peek("chess_db", "game1");
		assert.equal(item.takeback_count.N, "1");
		assert.equal(onList("game1"), true);
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
	});

	test("an accepted takeback in a timed game still on the list keeps it there", async () => {
		await friendGame("game1", "alice", "bob", { params: timed });
		await call("POST", "/games/game1/move", { as: alice, body: { from: "e2", to: "e4" } });
		await call("POST", "/games/game1/takeback", { as: alice });
		poke("chess_db", "game1", { warn_at: { N: "1" } }); // A MARKER: THE TAKEBACK MUST WRITE warn_at AGAIN, NOT JUST LEAVE IT
		assert.equal((await call("POST", "/games/game1/takeback", { as: bob })).http, 200);
		const item = peek("chess_db", "game1");
		assert.equal(onList("game1"), true);
		assert.notEqual(item.warn_at.N, "1");
		assert.equal(Number(item.warn_at.N), deadlineWarnAt(item));
	});
});
