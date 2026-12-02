/*
 *  puzzle.test.js  --  chess server tests
 *	Puzzles (server/utils/puzzle.js)
 *  Checking a player's move against a puzzle's solution & what the browser is sent
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { publicPuzzle, checkMove } = require("../../utils/puzzle.js");

const P = { fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", moves: ["e8d7", "a2e6", "d7d8", "f7f8"] };

test("the listed move is right and comes with the reply", () => {
	assert.deepEqual(checkMove(P, 1, { from: "a2", to: "e6" }), { state: "right", reply: "d7d8", done: false });
	assert.deepEqual(checkMove(P, 3, { from: "f7", to: "f8" }), { state: "right", reply: null, done: true });
});

test("another legal move is wrong and names the listed one", () => {
	assert.deepEqual(checkMove(P, 1, { from: "g2", to: "g3" }), { state: "wrong", best: "a2e6" });
});

test("a ply that isn't the player's, or a move that isn't legal, is invalid", () => {
	for (const ply of [0, 2, 4, 5, -1, 1.5, "1", NaN]) { assert.equal(checkMove(P, ply, { from: "a2", to: "e6" }).state, "invalid"); }
	assert.equal(checkMove(P, 1, { from: "a2", to: "a8" }).state, "invalid");
	assert.equal(checkMove({ fen: P.fen, moves: ["e8e1", "a2e6"] }, 1, { from: "a2", to: "e6" }).state, "invalid");
});

test("the browser never gets the solution", () => {
	assert.deepEqual(publicPuzzle({ id: "00sHx", ...P, rating: 1760, rd: 80, themes: ["mateIn2"], url: "https://lichess.org/x" }),
		{ id: "00sHx", fen: P.fen, first: "e8d7", rating: 1760, themes: ["mateIn2"], url: "https://lichess.org/x", moves: 2 });
});

test("any checkmate counts", () => {
	// BLACK PUSHES a3-a2, THEN EITHER ROOK MATES ON THE BACK RANK; ONLY b1b8 IS LISTED
	const fen = "6k1/5ppp/8/8/8/p7/8/1R1R2K1 b - - 0 1";
	const board = new Chess(fen);
	board.move({ from: "a3", to: "a2" });
	board.move({ from: "d1", to: "d8" });
	assert.ok(board.isCheckmate());
	assert.deepEqual(checkMove({ fen, moves: ["a3a2", "b1b8"] }, 1, { from: "d1", to: "d8" }), { state: "right", reply: null, done: true });
});

test("a checkmate before the listed line ends is solved with no reply", () => {
	const fen = "6k1/5ppp/8/8/8/p7/8/1R1R2K1 b - - 0 1";
	assert.deepEqual(checkMove({ fen, moves: ["a3a2", "b1a1", "h7h6", "d1d8"] }, 1, { from: "d1", to: "d8" }), { state: "right", reply: null, done: true });
});

test("a damaged puzzle is invalid, and one invalid answer never changes the next", () => {
	const move = { from: "a2", to: "e6" };
	for (const puzzle of [null, undefined, {}, { fen: P.fen }, { fen: P.fen, moves: "e8d7 a2e6" }]) { assert.deepEqual(checkMove(puzzle, 1, move), { state: "invalid" }); }
	assert.deepEqual(checkMove({ fen: P.fen, moves: ["e8d7", "a2e6", "zzzz"] }, 1, move), { state: "invalid" }); // THE REPLY ISN'T A MOVE
	checkMove(null, 1, move).x = 1;
	assert.deepEqual(checkMove(null, 1, move), { state: "invalid" });
});

test("a promotion matches its piece", () => {
	const fen = "k7/4P3/8/8/8/8/8/4K3 b - - 0 1";
	const board = new Chess(fen);
	board.move({ from: "a8", to: "b7" });
	board.move({ from: "e7", to: "e8", promotion: "n" });
	assert.ok(!board.isCheckmate());
	const puzzle = { fen, moves: ["a8b7", "e7e8q"] };
	assert.deepEqual(checkMove(puzzle, 1, { from: "e7", to: "e8", promotion: "q" }), { state: "right", reply: null, done: true });
	assert.deepEqual(checkMove(puzzle, 1, { from: "e7", to: "e8", promotion: "n" }), { state: "wrong", best: "e7e8q" });
	assert.equal(checkMove(puzzle, 1, { from: "e7", to: "e8" }).state, "invalid");
	// A KNIGHT PROMOTION THAT MATES IS RIGHT THOUGH THE QUEEN IS LISTED
	const mateFen = "rb6/kpP4p/pp6/8/8/8/8/7K b - - 0 1";
	const mated = new Chess(mateFen);
	mated.move({ from: "h7", to: "h6" });
	mated.move({ from: "c7", to: "c8", promotion: "n" });
	assert.ok(mated.isCheckmate());
	assert.deepEqual(checkMove({ fen: mateFen, moves: ["h7h6", "c7c8q"] }, 1, { from: "c7", to: "c8", promotion: "n" }), { state: "right", reply: null, done: true });
});
