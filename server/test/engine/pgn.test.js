/*
 *  pgn.test.js  --  chess server tests
 *	PGN Export (GET /api/chess/game/:gameId/pgn, server/utils/pgn.js)
 *  Real requests to the API, with the tables in memory (data-service/test/helpers/fakeDynamo.js). Each file is read back with chess.js
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const config = require("../../config.js");
const { buildPgn } = require("../../utils/pgn.js");
const testServer = require("../helpers/server.js");
const { friendGame, move } = require("../helpers/games.js");
const { call, player, engineWillPlay } = testServer;

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

const SET_POSITION = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
const TODAY = () => new Date().toISOString().slice(0, 10).replace(/-/g, ".");

function readPgn(pgn) {
	const chess = new Chess();
	chess.loadPgn(pgn); // THROWS WHEN A READER COULDN'T OPEN THE FILE
	return { headers: chess.getHeaders(), moves: chess.history(), fen: chess.fen() };
}

/**
 * @description A friend game (alice white, bob black) after the moves, played in turn from white
 */
async function gameAfter(moves) {
	const { gameId, white: alice, black: bob } = await friendGame();
	for (let i = 0; i < moves.length; i++) { await move(gameId, i % 2 == 0 ? alice : bob, ...moves[i]); }
	return { gameId, alice, bob };
}

describe("GET /game/:gameId/pgn", () => {
	test("a friend game still going: both names, the moves, today's date & no result yet", async () => {
		const { gameId, alice } = await gameAfter([["e2", "e4"], ["e7", "e5"]]);
		const response = await call("GET", `/api/chess/game/${gameId}/pgn`, { as: alice });
		assert.equal(response.status, 200);
		assert.equal(response.filename, "Alice-vs-Bob.pgn");

		const { headers, moves } = readPgn(response.pgn);
		assert.deepEqual(moves, ["e4", "e5"]);
		assert.equal(headers.Event, "Friend Game");
		assert.equal(headers.Site, config.clientUrl);
		assert.equal(headers.Date, TODAY());
		assert.deepEqual([headers.White, headers.Black, headers.Result, headers.Termination], ["Alice", "Bob", "*", "unterminated"]);
	});

	test("a forfeit: the winner's result & the reason, the same file for both players", async () => {
		const { gameId, alice, bob } = await gameAfter([["e2", "e4"], ["e7", "e5"]]);
		await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: bob });

		const forAlice = await call("GET", `/api/chess/game/${gameId}/pgn`, { as: alice });
		const { headers } = readPgn(forAlice.pgn);
		assert.deepEqual([headers.Result, headers.Termination], ["1-0", "forfeit"]);
		assert.match(forAlice.pgn, /1\. e4 e5 1-0$/);
		assert.equal((await call("GET", `/api/chess/game/${gameId}/pgn`, { as: bob })).pgn, forAlice.pgn);
	});

	test("a guest's AI game: Stockfish at the game's level & the guest", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w", ai_level: 1600 } });
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		engineWillPlay("e7", "e5");
		await call("POST", "/api/chess/game/guest1/ai-move");

		const response = await call("GET", "/api/chess/game/guest1/pgn");
		assert.equal(response.filename, "Guest-vs-Stockfish_level_1600.pgn");
		const { headers, moves } = readPgn(response.pgn);
		assert.deepEqual([headers.Event, headers.White, headers.Black], ["AI Game", "Guest", "Stockfish level 1600"]);
		assert.deepEqual(moves, ["e4", "e5"]);
	});

	test("a signed in player's AI game uses their screenname, on the side they play", async () => {
		const alice = player("alice");
		const created = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "b", ai_level: 1100 } });
		const { headers } = readPgn((await call("GET", `/api/chess/game/${created.game_id}/pgn`, { as: alice })).pgn);
		assert.deepEqual([headers.White, headers.Black], ["Stockfish level 1100", "Alice"]);
	});

	test("a set position replays from its FEN & says so in the headers", async () => {
		await call("POST", "/api/chess/game", { body: { game_id: "guest1", start_color: "w", start_fen: SET_POSITION } });
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });

		const { headers, moves } = readPgn((await call("GET", "/api/chess/game/guest1/pgn")).pgn);
		assert.equal(headers.SetUp, "1");
		assert.equal(headers.FEN, SET_POSITION);
		assert.deepEqual(moves, ["e4"]);
	});

	test("only a player in the game gets it", async () => {
		const { gameId } = await gameAfter([]);
		assert.equal((await call("GET", `/api/chess/game/${gameId}/pgn`, { as: player("carol") })).http, 403);
		assert.equal((await call("GET", `/api/chess/game/${gameId}/pgn`)).http, 401);
	});

	test("a game that doesn't exist has no file", async () => {
		const response = await call("GET", "/api/chess/game/nope/pgn", { as: player("alice") });
		assert.equal(response.pgn, undefined);
		assert.notEqual(response.status, 200);
	});
});

describe("buildPgn", () => {
	const friendData = (fields) => ({
		game_id: "game1",
		white_player_id: "alice",
		black_player_id: "bob",
		moves: [],
		...fields,
	});
	const build = (fields) => buildPgn(friendData(fields), { site: "https://chess.test/" });

	test("a saved move that can't be replayed throws, instead of writing a broken file", () => {
		assert.throws(() => build({ moves: ["e4", "Ke5"] }));
	});

	test("an older game has no date", () => {
		assert.equal(readPgn(build({}).pgn).headers.Date, "????.??.??");
		assert.equal(readPgn(build({ created_at: "2026-03-09T23:59:59.000Z" }).pgn).headers.Date, "2026.03.09");
	});

	test("every result", () => {
		const result = (winner) => readPgn(build({ state: "CLOSED", winner, reason: "stalemate" }).pgn).headers.Result;
		assert.deepEqual([result("w"), result("b"), result("draw")], ["1-0", "0-1", "1/2-1/2"]);
	});

	test("an aborted game has no result, with no moves or only White's first: it was abandoned, not drawn", () => {
		for (const moves of [[], ["e4"]]) {
			const { headers } = readPgn(build({ state: "CLOSED", winner: "draw", reason: "abort", moves }).pgn);
			assert.deepEqual([headers.Result, headers.Termination], ["*", "abandoned"]);
		}
	});

	test("a name can't break the file, its header or the file name", () => {
		const { pgn, filename } = build({ white_name: 'Al "the\\ace"\n[Result "1-0"]', black_name: "../../Bób" });
		const { headers } = readPgn(pgn);
		assert.equal(headers.White, "Al 'theace' [Result '1-0']");
		assert.equal(headers.Result, "*");
		assert.equal(filename, "Al_theace_Result_1-0-vs-Bób.pgn");
	});

	test("a friend game with no saved names is unknown, the file is named for the colors", () => {
		const { pgn, filename } = build({});
		const { headers } = readPgn(pgn);
		assert.deepEqual([headers.White, headers.Black], ["?", "?"]);
		assert.equal(filename, "white-vs-black.pgn");
	});
});
