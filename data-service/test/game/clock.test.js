/*
 *  clock.test.js  --  data service tests
 *	Timed Games (#85): the clocks saved with the move, a game lost on time on a late move or on any read, & a time control on invites,
 *  challenge links & rematches
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { useService, players, call, peek, poke } = service;
const db = require("../../db/index.js");
const { validateMove } = require("../../utils/validate.js");
const { clockAfterMove } = require("../../utils/games.js");
const dbClient = require("../../db/db.client.js");
const { BLITZ, mockTime } = require("../helpers/games.js");

useService({ signedIn: ["alice", "bob"] });

const { alice, bob } = players;

const FULL = 180000;
const timedGame = (gameId, options = {}) => db.initializeGame(gameId, "alice", "bob", false, { names: { w: "Alice", b: "Bob" }, start_params: { color: "w", takebacks: 0, time_control: BLITZ }, inviter_id: "alice", ...options });
const untimedGame = (gameId, startParams) => db.initializeGame(gameId, "alice", "bob", false, { names: { w: "Alice", b: "Bob" }, start_params: startParams || { color: "w" }, inviter_id: "alice" });
const move = (who, gameId, from, to, lag) => call("POST", `/games/${gameId}/move`, { as: who, body: lag === undefined ? { from, to } : { from, to, lag_ms: lag } });
const stored = (gameId) => peek("chess_db", gameId);

/**
 * @description A timed game where white moved at T: black's clock is running, it flags at T + FULL
 */
async function blackToMove(t, gameId = "game1", options) {
	const time = mockTime(t);
	await timedGame(gameId, options);
	const first = await move(alice, gameId, "e2", "e4");
	assert.equal(first.http, 200, first.message);
	return time;
}

/* ---------------------------------------------------------------- */
// Starting a timed game
/* ---------------------------------------------------------------- */

describe("a time control", () => {
	test("an invite with a time control makes a game with both clocks full and stopped", async () => {
		const invite = await call("POST", "/games/invite", { as: alice, body: { opponent_id: "bob", color: "w", time_control: BLITZ } });
		assert.equal(invite.http, 200, invite.message);
		const item = stored(invite.game_data.game_id);
		assert.equal(item.white_ms.N, "180000");
		assert.equal(item.black_ms.N, "180000");
		assert.equal(item.turn_started_at, undefined);
		assert.equal(item.move_deadline, undefined);
		const params = JSON.parse(item.start_params.S);
		assert.deepEqual(params.time_control, BLITZ);
		assert.equal(params.takebacks, 0);

		const link = await call("POST", "/games/challenge", { as: bob, body: { color: "w", time_control: { initial: 60, increment: 0 } } });
		assert.equal(link.http, 200, link.message);
		assert.equal(stored(link.game_data.game_id).white_ms.N, "60000"); // A CHALLENGE LINK TAKES ONE TOO
	});

	test("a time control that isn't a preset is refused", async () => {
		for (const time_control of [{ initial: 181, increment: 2 }, "3+2", { initial: 180 }, null]) {
			const invite = await call("POST", "/games/invite", { as: alice, body: { opponent_id: "bob", time_control } });
			assert.deepEqual([invite.http, invite.message], [400, "Invalid time control"]);
		}
		const link = await call("POST", "/games/challenge", { as: alice, body: { time_control: { initial: 7, increment: 0 } } });
		assert.deepEqual([link.http, link.message], [400, "Invalid time control"]);
	});

	test("a time control with days per move is refused", async () => {
		const invite = await call("POST", "/games/invite", { as: alice, body: { opponent_id: "bob", time_control: BLITZ, days_per_move: 3 } });
		assert.deepEqual([invite.http, invite.message], [400, "Pick one time limit"]);
		const link = await call("POST", "/games/challenge", { as: alice, body: { time_control: BLITZ, days_per_move: 1 } });
		assert.deepEqual([link.http, link.message], [400, "Pick one time limit"]);
	});
});

/* ---------------------------------------------------------------- */
// Moves
/* ---------------------------------------------------------------- */

describe("the clock on a move", () => {
	test("the first move starts the clock, the second pays for its time", async (t) => {
		const { T, at } = await blackToMove(t);
		let item = stored("game1");
		assert.equal(Number(item.turn_started_at.N), T);
		assert.deepEqual([item.white_ms.N, item.black_ms.N], ["180000", "180000"]);

		at(4000);
		const second = await move(bob, "game1", "e7", "e5");
		assert.equal(second.http, 200, second.message);
		item = stored("game1");
		assert.equal(Number(item.black_ms.N), FULL - 4000 + 2000);
		assert.equal(Number(item.white_ms.N), FULL);
		assert.equal(Number(item.turn_started_at.N), T + 4000);
	});

	test("clocks and move land in one write: a lost board race changes neither", async (t) => {
		const { T, at } = await blackToMove(t);
		at(4000);
		const read = async (to) => {
			const gameData = (await db.retrieveGame("game1", true)).game_data;
			const prevBoard = gameData.game_board.S;
			const clock = clockAfterMove(gameData, Date.now(), 0);
			const validated = await validateMove({ game_id: "game1", player_id: "bob", move: ["e7", to] }, gameData);
			return { gameData: validated.game_data, prevBoard, clock };
		};
		const first = await read("e5");
		at(6000);
		const second = await read("e6"); // THE SAME BOARD, READ BEFORE THE FIRST SAVED
		assert.equal((await db.updateGame(first.gameData, first.prevBoard, null, false, false, first.clock)).status, 200);
		const winner = stored("game1");
		assert.equal((await db.updateGame(second.gameData, second.prevBoard, null, false, false, second.clock)).status, 409);
		const item = stored("game1");
		assert.deepEqual([item.white_ms, item.black_ms, item.turn_started_at, item.game_board], [winner.white_ms, winner.black_ms, winner.turn_started_at, winner.game_board]);
		assert.equal(Number(item.turn_started_at.N), T + 4000);
	});

	test("a move after the flag loses on time and the board is unchanged", async (t) => {
		const { at } = await blackToMove(t);
		const board = stored("game1").game_board.S;
		at(FULL + 300);
		const late = await move(bob, "game1", "e7", "e5", 100);
		assert.equal(late.http, 200, late.message);
		assert.equal(late.timed_out, true);
		const item = stored("game1");
		assert.equal(item.state.S, "CLOSED");
		assert.equal(item.reason.S, "timeout");
		assert.equal(item.winner.S, "w");
		assert.equal(item.game_board.S, board);
		assert.equal(item.black_ms.N, "0");
		assert.equal(item.turn_started_at, undefined);
	});

	test("the same late move counts when lag covers it", async (t) => {
		const { at } = await blackToMove(t);
		const board = stored("game1").game_board.S;
		at(FULL + 300);
		const late = await move(bob, "game1", "e7", "e5", 400);
		assert.equal(late.http, 200, late.message);
		const item = stored("game1");
		assert.equal(item.state.S, "OPEN");
		assert.notEqual(item.game_board.S, board);
		assert.equal(Number(item.black_ms.N), 100 + 2000);
	});

	/**
	 * @description Runs change on the stored game just before the late move's close on time writes, the way a timer, a read or another tab gets in first
	 */
	// KEYED TO db/ CLOSING ON TIME: ITS ":flagged_ms" VALUE NAME, AND updateGame CALLING dbClient.updateOrConflict THROUGH THE MODULE OBJECT
	const beforeFlagClose = (t, change) => {
		const updateOrConflict = dbClient.updateOrConflict;
		t.mock.method(dbClient, "updateOrConflict", (params, message) => {
			if (params.ExpressionAttributeValues?.[":flagged_ms"]) { change(); }
			return updateOrConflict(params, message);
		});
	};

	test("a late move whose close on time lost to another close is refused: Game is over", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 300); // Inside the read's wait past the flag: only the move's own close on time can close it
		beforeFlagClose(t, () => poke("chess_db", "game1", { state: { S: "CLOSED" }, winner: { S: "w" }, reason: { S: "forfeit" } }));
		const late = await move(bob, "game1", "e7", "e5");
		assert.deepEqual([late.http, late.message, late.timed_out], [409, "Game is over", undefined]);
	});

	test("a late move whose close on time lost to another close on time still says the game timed out", async (t) => {
		const { at } = await blackToMove(t);
		const board = stored("game1").game_board.S;
		at(FULL + 300);
		beforeFlagClose(t, () => poke("chess_db", "game1", { state: { S: "CLOSED" }, winner: { S: "w" }, reason: { S: "timeout" } }));
		const late = await move(bob, "game1", "e7", "e5");
		assert.deepEqual([late.http, late.timed_out, stored("game1").game_board.S], [200, true, board]); // BOTH PLAYERS ARE TOLD, THE MOVE ISN'T PLAYED
	});

	test("a late move whose close on time lost to another move is refused: Board changed", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 300); // Inside the read's wait past the flag: only the move's own close on time can close it
		beforeFlagClose(t, () => poke("chess_db", "game1", { turn_started_at: { N: String(Date.now()) } }));
		const late = await move(bob, "game1", "e7", "e5");
		assert.deepEqual([late.http, late.message, late.timed_out], [409, "Board changed before the move saved", undefined]);
		assert.equal(stored("game1").state.S, "OPEN");
	});

	test("lag_ms is clamped", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 300); // INSIDE THE READ'S WINDOW, SO saveMove JUDGES IT
		const late = await move(bob, "game1", "e7", "e5", 60000);
		assert.equal(late.http, 200, late.message);
		assert.equal(Number(stored("game1").black_ms.N), 200 + 2000); // 500 GIVEN BACK, NOT 60000
		assert.equal(Number(stored("game1").black_lag_ms.N), 1000 - 500 + 100); // THE BUDGET LEFT IS SAVED WITH THE MOVE
		assert.equal(stored("game1").white_lag_ms, undefined);
	});

	test("a lag that isn't a number is refused", async () => {
		await timedGame("game1");
		const before = stored("game1");
		const sent = await move(alice, "game1", "e2", "e4", "500");
		assert.equal(sent.http, 400);
		assert.deepEqual(stored("game1"), before);
	});

	test("a move that ends the game stops the clock", async (t) => {
		const { at } = mockTime(t);
		await timedGame("game1");
		const moves = [[alice, "f2", "f3"], [bob, "e7", "e5"], [alice, "g2", "g4"], [bob, "d8", "h4"]];
		for (let i = 0; i < moves.length; i++) {
			at(i * 1000);
			const [who, from, to] = moves[i];
			assert.equal((await move(who, "game1", from, to)).http, 200);
		}
		const item = stored("game1");
		assert.equal(item.state.S, "CLOSED");
		assert.equal(item.reason.S, "checkmate");
		assert.equal(item.turn_started_at, undefined);
		assert.equal(Number(item.white_ms.N), FULL - 1000 + 2000); // ITS FIRST MOVE WAS FREE, THE SECOND TOOK 1s
		assert.equal(Number(item.black_ms.N), FULL - 1000 + 2000 - 1000 + 2000); // TWO MOVES OF 1s EACH, THE MATE'S TIME SAVED TOO
	});
});

/* ---------------------------------------------------------------- */
// Reads
/* ---------------------------------------------------------------- */

describe("the flag on a read", () => {
	test("a read after the flag closes the game (a deploy lost the timer)", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 499);
		const early = await call("GET", "/games/game1", { as: alice });
		assert.equal(early.game_data.state, "OPEN");
		assert.equal(early.timed_out, undefined);
		at(FULL + 500);
		const late = await call("GET", "/games/game1", { as: alice });
		assert.equal(late.game_data.state, "CLOSED");
		assert.equal(late.game_data.reason, "timeout");
		assert.equal(late.timed_out, true);
	});

	test("a player's game list closes their flagged game", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 500);
		const userData = await db.pruneOpenGames((await db.retrieveUser("alice")).user_data);
		assert.deepEqual(userData.timed_out_games.map((game) => game.game_id.S), ["game1"]);
		assert.equal(stored("game1").reason.S, "timeout");
	});

	test("out of time against a lone king is a draw", async (t) => {
		const { at } = await blackToMove(t, "game1", { start_params: { color: "w", takebacks: 0, time_control: BLITZ, fen: "4k3/4p3/8/8/8/8/4P3/4K3 w - - 0 1" } });
		at(FULL + 500); // BLACK FLAGS, WHITE HAS A PAWN: WHITE WINS
		assert.equal((await call("GET", "/games/game1", { as: alice })).game_data.winner, "w");

		const time = mockTime(t);
		await timedGame("game2", { start_params: { color: "w", takebacks: 0, time_control: BLITZ, fen: "4k3/4p3/8/8/8/8/8/4K3 w - - 0 1" } });
		assert.equal((await move(alice, "game2", "e1", "e2")).http, 200);
		time.at(FULL + 500); // BLACK FLAGS AGAINST A LONE KING
		const read = await call("GET", "/games/game2", { as: alice });
		assert.equal(read.game_data.winner, "draw");
		assert.equal(read.game_data.reason, "timeout");
	});

	test("a forfeit stops the clock", async (t) => {
		await blackToMove(t);
		const forfeit = await call("POST", "/games/game1/forfeit", { as: alice });
		assert.equal(forfeit.http, 200, forfeit.message);
		assert.equal(stored("game1").turn_started_at, undefined);
		assert.equal(stored("game1").reason.S, "forfeit");
	});

	test("POST /games/:id/flag closes a flagged game and needs no player", async (t) => {
		const { at } = await blackToMove(t);
		const before = stored("game1");
		const early = await call("POST", "/games/game1/flag");
		assert.equal(early.http, 200, early.message);
		assert.equal(early.game_data.state, "OPEN");
		assert.deepEqual(stored("game1"), before);

		assert.equal((await call("POST", "/games/game1/flag", { as: alice })).http, 403); // NOT FOR A PLAYER
		at(FULL + 500);
		assert.equal((await call("POST", "/games/game1/flag", { unsigned: true })).http, 401); // ONLY THE CHESS SERVER
		assert.equal(stored("game1").state.S, "OPEN");

		const flagged = await call("POST", "/games/game1/flag");
		assert.equal(flagged.http, 200, flagged.message);
		assert.equal(flagged.timed_out, true);
		assert.equal(flagged.game_data.reason, "timeout");
	});

	test("a move whose own read closes the game on time says it timed out", async (t) => {
		const { at } = await blackToMove(t);
		at(FULL + 520); // PAST THE READ'S WAIT: THE MOVE ROUTE'S READ CLOSES IT, NOT saveMove
		const late = await move(bob, "game1", "e7", "e5");
		assert.deepEqual([late.http, late.timed_out, late.game_data.reason], [200, true, "timeout"]);
		assert.equal(stored("game1").reason.S, "timeout");
	});

	test("every timed game response carries clock_now; an untimed one has none", async (t) => {
		const { T } = await blackToMove(t);
		assert.equal((await call("GET", "/games/game1", { as: alice })).game_data.clock_now, T);
		assert.equal(stored("game1").clock_now, undefined); // NEVER STORED
		await untimedGame("game2");
		assert.equal((await call("GET", "/games/game2", { as: alice })).game_data.clock_now, undefined);
		assert.equal((await move(alice, "game2", "e2", "e4")).game_data.clock_now, undefined);
	});
});

/* ---------------------------------------------------------------- */
// Draws & forfeits on a running clock
/* ---------------------------------------------------------------- */

describe("a draw or a forfeit on a running clock", () => {
	const draw = (who, gameId = "game1") => call("POST", `/games/${gameId}/draw`, { as: who });

	test("a draw accepted after the flag closes the game on time", async (t) => {
		const { at } = await blackToMove(t);
		at(1000);
		assert.equal((await draw(alice)).offered, true);
		at(FULL + 300); // INSIDE THE READ'S WAIT PAST THE FLAG: ONLY THE FLAG ITSELF COUNTS FOR A DRAW
		const accepted = await draw(bob);
		assert.equal(accepted.http, 200, accepted.message);
		assert.equal(accepted.timed_out, true);
		const item = stored("game1");
		assert.deepEqual([item.state.S, item.reason.S, item.winner.S, item.black_ms.N], ["CLOSED", "timeout", "w", "0"]);
	});

	test("a draw accepted after the read's wait is refused and says the read closed the game on time", async (t) => {
		const { at } = await blackToMove(t);
		at(1000);
		assert.equal((await draw(alice)).offered, true);
		at(FULL + 520); // PAST THE READ'S WAIT: THE ROUTE'S OWN READ CLOSES IT, SO THE ACCEPT IS REFUSED
		const accepted = await draw(bob);
		assert.deepEqual([accepted.http, accepted.timed_out, accepted.closed_game.reason, accepted.closed_game.game_id], [409, true, "timeout", "game1"]);
		assert.equal(stored("game1").reason.S, "timeout");
	});

	test("a draw accepted after the flag against a lone king is a draw on time", async (t) => {
		const { at } = mockTime(t);
		await timedGame("game1", { start_params: { color: "w", takebacks: 0, time_control: BLITZ, fen: "4k3/4p3/8/8/8/8/8/4K3 w - - 0 1" } });
		assert.equal((await move(alice, "game1", "e1", "e2")).http, 200); // BLACK'S CLOCK RUNS AGAINST A LONE KING
		at(1000);
		assert.equal((await draw(alice)).offered, true);
		at(FULL);
		const accepted = await draw(bob);
		assert.equal(accepted.timed_out, true);
		assert.deepEqual([stored("game1").reason.S, stored("game1").winner.S], ["timeout", "draw"]);
	});

	test("a draw accepted before the flag stands, and the side to move's clock is charged for its turn", async (t) => {
		const { at } = await blackToMove(t);
		at(1000);
		assert.equal((await draw(alice)).offered, true);
		at(FULL - 1);
		const accepted = await draw(bob);
		assert.equal(accepted.http, 200, accepted.message);
		assert.equal(accepted.timed_out, undefined);
		const item = stored("game1");
		assert.deepEqual([item.reason.S, item.winner.S, item.black_ms.N, item.white_ms.N], ["agreement", "draw", "1", "180000"]);
		assert.equal(accepted.game_data.black_ms, 1);
	});

	test("a forfeit charges the side to move's clock for its turn; a clock that never started is untouched", async (t) => {
		const { at } = await blackToMove(t);
		at(60000);
		assert.equal((await call("POST", "/games/game1/forfeit", { as: alice })).http, 200);
		assert.deepEqual([stored("game1").black_ms.N, stored("game1").white_ms.N], ["120000", "180000"]);

		await timedGame("game2");
		assert.equal((await call("POST", "/games/game2/forfeit", { as: bob })).http, 200);
		assert.deepEqual([stored("game2").white_ms.N, stored("game2").black_ms.N], ["180000", "180000"]);
	});

	test("a forfeit that loses to a move saved since its read reads again and charges the new side to move", async (t) => {
		const { at } = await blackToMove(t);
		at(60000);
		// BLACK'S e5 SAVES BETWEEN THE FORFEIT'S READ & ITS CLOSE: 30s ON BLACK'S CLOCK, WHITE'S TURN STARTED 10s AGO
		const updateOrConflict = dbClient.updateOrConflict;
		let moved = false;
		t.mock.method(dbClient, "updateOrConflict", (params, message) => {
			if (params.ExpressionAttributeValues?.[":flagged_ms"] && !moved) {
				moved = true;
				poke("chess_db", "game1", { game_board: { S: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2" }, black_ms: { N: "150000" }, turn_started_at: { N: String(Date.now() - 10000) } });
			}
			return updateOrConflict(params, message);
		});
		const forfeit = await call("POST", "/games/game1/forfeit", { as: alice });
		assert.equal(forfeit.http, 200, forfeit.message);
		const item = stored("game1");
		assert.deepEqual([item.reason.S, item.winner.S, item.black_ms.N, item.white_ms.N], ["forfeit", "b", "150000", "170000"]);
	});
});

/* ---------------------------------------------------------------- */
// Rematch & the games without a clock
/* ---------------------------------------------------------------- */

describe("rematches and untimed games", () => {
	test("a rematch keeps the time control and starts with full clocks", async (t) => {
		const { at } = await blackToMove(t);
		at(5000);
		assert.equal((await move(bob, "game1", "e7", "e5")).http, 200);
		assert.equal((await call("POST", "/games/game1/forfeit", { as: alice })).http, 200);
		await call("POST", "/games/game1/rematch", { as: alice });
		const rematch = await call("POST", "/games/game1/rematch", { as: bob });
		assert.equal(rematch.http, 200, rematch.message);
		const item = stored(rematch.new_game_id);
		assert.deepEqual(JSON.parse(item.start_params.S).time_control, BLITZ);
		assert.deepEqual([item.white_ms.N, item.black_ms.N], ["180000", "180000"]);
		assert.equal(item.turn_started_at, undefined);
	});

	test("a daily game still times out on its move_deadline, an untimed game saves moves with no clock fields", async () => {
		await untimedGame("daily", { color: "w", days_per_move: 1 });
		assert.equal((await move(alice, "daily", "e2", "e4")).http, 200);
		assert.ok(stored("daily").move_deadline);
		poke("chess_db", "daily", { move_deadline: { N: `${Math.floor(Date.now() / 1000) - 10}` } });
		const read = await call("GET", "/games/daily", { as: alice });
		assert.equal(read.timed_out, true);
		assert.equal(read.game_data.reason, "timeout");
		assert.equal(stored("daily").reason.S, "timeout");

		await untimedGame("plain");
		assert.equal((await move(alice, "plain", "e2", "e4")).http, 200);
		const item = stored("plain");
		for (const field of ["white_ms", "black_ms", "turn_started_at", "move_deadline"]) { assert.equal(item[field], undefined, field); }
	});
});
