/*
 *  openGameSummary.test.js  --  chess server tests
 *	Home's Open games box draws each open game's board, so an open game's summary carries the board & the piece-facing lists
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { gameSummary, openGameSummary } = require("../../controllers/chess/chess.shapers.js");

const BOARD = "rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP1BPPP/R1BQK2R b KQkq - 1 6";
const GAME = {
	game_id: "g1",
	white_player_id: "alice",
	black_player_id: "CHESS_AI",
	ai_level: 1900,
	game_board: BOARD,
	start_params: JSON.stringify({ color: "w" }),
};

test("an open game's summary adds its board and piece facing to the list summary", () => {
	const item = { ...GAME, w_knight: "[1]", b_knight: "[2]", w_piece: "[3]", b_piece: "[4]" };
	assert.deepEqual(openGameSummary(item, "alice"), {
		...gameSummary(item, "alice"),
		game_board: BOARD, w_knight: "[1]", b_knight: "[2]", w_piece: "[3]", b_piece: "[4]",
	});
});

test("a game saved before facing lists keeps them undefined", () => {
	const summary = openGameSummary(GAME, "alice");
	assert.equal(summary.game_board, BOARD);
	for (const key of ["w_knight", "b_knight", "w_piece", "b_piece"]) {
		assert.ok(key in summary, key);
		assert.equal(summary[key], undefined, key);
	}
});
