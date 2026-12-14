/*
 *  clock.test.js  --  chess server tests
 *	Timed Games (#85)
 *  Every game response carries the clocks, the invite & the challenge link pass the time control on, and a move the data service
 *  ended on time answers "Game is over" & tells both players
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { clock, gameState } = require("../../controllers/chess/chess.shapers.js");
const { saveMove } = require("../../dataClient.js");
const notifications = require("../../utils/notify/index.js");
const { call, player, named, peek, listen, dataServiceWillAnswer, recordDataService } = testServer;
const { friendGame, move } = require("../helpers/games.js");

const BLACK_TO_MOVE = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";
const BLITZ = { initial: 180, increment: 2 };

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

describe("clock()", () => {
	test("clock() is null for an untimed game", () => {
		assert.equal(clock({ state: "OPEN", game_board: BLACK_TO_MOVE }), null);
	});

	test("clock() counts the running side down to the response", () => {
		const gameData = { state: "OPEN", game_board: BLACK_TO_MOVE, white_ms: 60000, black_ms: 50000, turn_started_at: 1000, clock_now: 4000 };
		assert.deepEqual(clock(gameData), { white_ms: 60000, black_ms: 47000, running: "b" });
	});

	test("clock() never goes below zero and stops on a closed game", () => {
		const open = { state: "OPEN", game_board: BLACK_TO_MOVE, white_ms: 60000, black_ms: 2000, turn_started_at: 1000, clock_now: 9000 };
		assert.deepEqual(clock(open), { white_ms: 60000, black_ms: 0, running: "b" });
		assert.deepEqual(clock({ ...open, state: "CLOSED" }), { white_ms: 60000, black_ms: 2000, running: null });
	});

	test("clock() keeps a clock at zero: white lost on time", () => {
		const flagged = { state: "CLOSED", reason: "timeout", winner: "b", game_board: BLACK_TO_MOVE.replace(" b ", " w "), white_ms: 0, black_ms: 120000 };
		assert.deepEqual(clock(flagged), { white_ms: 0, black_ms: 120000, running: null });
		const open = { state: "OPEN", game_board: BLACK_TO_MOVE, white_ms: 0, black_ms: 5000, turn_started_at: 1000, clock_now: 2000 };
		assert.deepEqual(clock(open), { white_ms: 0, black_ms: 4000, running: "b" });
	});

	test("clock() never adds time when clock_now is before turn_started_at, and stays a number without clock_now", () => {
		const open = { state: "OPEN", game_board: BLACK_TO_MOVE, white_ms: 60000, black_ms: 1000, turn_started_at: 5000, clock_now: 4000 };
		assert.deepEqual(clock(open), { white_ms: 60000, black_ms: 1000, running: "b" });
		delete open.clock_now;
		assert.deepEqual(clock(open), { white_ms: 60000, black_ms: 1000, running: "b" });
	});

	test("clock() isn't running before the first move", () => {
		assert.deepEqual(clock({ state: "OPEN", game_board: BLACK_TO_MOVE, white_ms: 60000, black_ms: 60000, clock_now: 4000 }), { white_ms: 60000, black_ms: 60000, running: null });
	});
});

describe("timed friend games", () => {
	let alice, bob;
	beforeEach(async () => { alice = player("alice"); bob = player("bob"); await named(alice); });

	const invite = async (body = {}) => call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w", time_control: BLITZ, ...body } });
	const timedGame = async (white = alice, black = bob, inviteBody = { time_control: BLITZ }) => (await friendGame({ white, black, invite: inviteBody, expectAccepted: true })).gameId; // SAME ARGUMENTS AS clockLag's, ALICE IS WHITE
	// THE GAME AS THE DATA SERVICE CLOSES IT ON TIME: BLACK'S FLAG FELL
	const closedOnTime = (gameId) => {
		const item = peek("chess_db", gameId);
		return { game_id: gameId, white_player_id: item.white_player_id.S, black_player_id: item.black_player_id.S, state: "CLOSED", winner: "w", reason: "timeout", white_ms: 180000, black_ms: 0 };
	};

	test("GET /game/:id, the move response and the watch response all carry clock", async () => {
		const gameId = await timedGame();
		assert.deepEqual((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).clock, { white_ms: 180000, black_ms: 180000, running: null });
		const moved = await move(gameId, alice, "e2", "e4");
		assert.equal(moved.status, 200);
		assert.equal(moved.clock.running, "b");
		assert.equal(moved.clock.white_ms, 180000); // THE FIRST MOVE STARTS THE CLOCK & COSTS NOTHING
		assert.ok(moved.clock.black_ms <= 180000 && moved.clock.black_ms > 170000);
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: bob })).clock.running, "b");
		const watched = await call("GET", `/api/chess/game/${gameId}/watch`, { as: player("carol") });
		assert.equal(watched.http, 200);
		assert.equal(watched.clock.running, "b");
	});

	test("an invite forwards time_control to the data service; start_params comes back with it", async () => {
		const sent = await invite();
		assert.equal(Number(peek("chess_db", sent.game_id).white_ms.N), 180000);
		assert.deepEqual((await call("GET", `/api/chess/game/${sent.game_id}`, { as: alice })).start_params.time_control, BLITZ);
		const link = await call("POST", "/api/chess/challenge", { as: player("dave"), body: { start_color: "w", time_control: BLITZ } });
		assert.equal(Number(peek("chess_db", link.game_id).black_ms.N), 180000);
		assert.deepEqual(JSON.parse(peek("chess_db", link.game_id).start_params.S).time_control, BLITZ);
	});

	test("a move the data service flagged answers 409 Game is over and tells both players", async (t) => {
		const gameId = await timedGame();
		await move(gameId, alice, "e2", "e4");
		const aliceTab = await listen(alice, gameId);
		const turns = [];
		t.mock.method(notifications, "notify", async (event) => { turns.push(event); });
		// THE DATA SERVICE'S ANSWER TO A MOVE AFTER THE FLAG, NO WALL-CLOCK TIME: THE READ IN FRONT FINDS THE GAME OPEN
		const closed = closedOnTime(gameId);
		dataServiceWillAnswer(`/games/${gameId}/move`, 200, `Closed game id: ${gameId}`, { game_data: closed, timed_out: true });
		const late = await move(gameId, bob, "e7", "e5");
		assert.equal(late.http, 409);
		assert.equal(late.message, "Game is over");
		assert.deepEqual(await aliceTab.heard("game-over"), { game_id: gameId, winner: "w", reason: "timeout" });
		assert.equal(aliceTab.events.some((seen) => seen.event == "move"), false);
		assert.deepEqual(turns, []);
		aliceTab.disconnect();
	});

	test("a move whose own read closed the game on time, answered with the game and closed_game, tells both players once", async () => {
		const gameId = await timedGame();
		await move(gameId, alice, "e2", "e4");
		const aliceTab = await listen(alice, gameId);
		const closed = closedOnTime(gameId);
		dataServiceWillAnswer(`/games/${gameId}/move`, 200, `Closed game id: ${gameId}`, { game_data: closed, timed_out: true, closed_game: closed });
		const late = await move(gameId, bob, "e7", "e5");
		assert.deepEqual([late.http, late.message], [409, "Game is over"]);
		assert.deepEqual(await aliceTab.heard("game-over"), { game_id: gameId, winner: "w", reason: "timeout" });
		await call("GET", `/api/chess/game/${gameId}`, { as: alice }); // A ROUND TRIP, SO A SECOND game-over WOULD HAVE ARRIVED
		assert.equal(aliceTab.events.filter((seen) => seen.event == "game-over").length, 1);
		aliceTab.disconnect();
	});

	test("a draw accept the data service closed on time answers 409 Game is over and tells both players the game timed out", async () => {
		const gameId = await timedGame();
		await move(gameId, alice, "e2", "e4");
		const aliceTab = await listen(alice, gameId);
		const closed = closedOnTime(gameId);
		dataServiceWillAnswer(`/games/${gameId}/draw`, 200, `Closed game id: ${gameId}`, { game_data: closed, timed_out: true });
		const accepted = await call("POST", `/api/chess/game/${gameId}/draw`, { as: bob, body: {} });
		assert.deepEqual([accepted.http, accepted.message], [409, "Game is over"]);
		assert.deepEqual(await aliceTab.heard("game-over"), { game_id: gameId, winner: "w", reason: "timeout" });
		assert.equal(aliceTab.events.some((seen) => seen.event == "game-over" && seen.data?.reason == "agreement"), false);
		aliceTab.disconnect();
	});

	test("a draw accept refused because its own read closed the game on time tells both players once", async () => {
		const gameId = await timedGame();
		await move(gameId, alice, "e2", "e4");
		const aliceTab = await listen(alice, gameId);
		const closed = closedOnTime(gameId);
		dataServiceWillAnswer(`/games/${gameId}/draw`, 409, "Game is already over", { timed_out: true, closed_game: closed });
		const accepted = await call("POST", `/api/chess/game/${gameId}/draw`, { as: bob, body: {} });
		assert.equal(accepted.http, 409);
		assert.equal("closed_game" in accepted, false);
		assert.deepEqual(await aliceTab.heard("game-over"), { game_id: gameId, winner: "w", reason: "timeout" });
		assert.equal(aliceTab.events.filter((seen) => seen.event == "game-over").length, 1);
		aliceTab.disconnect();
	});
});

test("saveMove sends lag_ms only when there is some", async () => {
	const bodies = await recordDataService("/move", async () => {
		await saveMove("no-such-game", ["e2", "e4"], undefined, 0);
		await saveMove("no-such-game", ["e2", "e4"], undefined, 120);
	});
	assert.equal("lag_ms" in bodies[0], false);
	assert.equal(bodies[1].lag_ms, 120);
});

test("abort_ms is the time left for an online game's first move, null without one", () => {
	const online = { state: "OPEN", game_board: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", white_player_id: "a", black_player_id: "b", white_ms: 60000, black_ms: 60000, clock_now: 1000, abort_at: 31000 };
	assert.equal(gameState(online).abort_ms, 30000);
	assert.equal(gameState({ ...online, clock_now: 40000 }).abort_ms, 0);
	const { abort_at, ...friendly } = online;
	assert.equal(gameState(friendly).abort_ms, null);
	assert.equal(gameState({ ...online, state: "CLOSED" }).abort_ms, null);
});
