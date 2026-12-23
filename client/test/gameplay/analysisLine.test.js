// THE ANALYSIS BOARD'S LINE (client/src/js/gameplay/freeboard/line.js): MOVES PLAYED FROM ANY POSITION OF IT, UNDO/REDO BY ITS INDEX,
// & A FEN OR A PGN READ AS ITS START

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newLine, lineFromMoves, playMove, readInput, sans, startFen, isOver, linePgn } = require("../../src/js/gameplay/freeboard/line.js");

test("a move is added and the board moves on", () => {
	const line = playMove(newLine(), { from: "e2", to: "e4" });
	assert.equal(line.index, 1);
	assert.equal(line.positions[1].move.san, "e4");
});
test("a move from the middle leaves the moves after it", () => {
	let line = lineFromMoves(["e4", "e5", "Nf3"]);
	line = playMove({ ...line, index: 1 }, { from: "d7", to: "d5" });
	assert.deepEqual(sans(line), ["e4", "d5"]);
});
test("the move that is already next only steps forward", () => {
	const line = playMove({ ...lineFromMoves(["e4", "e5"]), index: 0 }, { from: "e2", to: "e4" });
	assert.deepEqual(sans(line), ["e4", "e5"]);
	assert.equal(line.index, 1);
});
test("a move that isn't legal changes nothing", () => { assert.equal(playMove(newLine(), { from: "e2", to: "e5" }), null); });
test("a promotion keeps its piece", () => {
	const line = playMove(newLine("8/P6k/8/8/8/8/8/K7 w - - 0 1"), { from: "a7", to: "a8", promotion: "n" });
	assert.equal(line.positions[1].move.san, "a8=N");
});
test("a FEN is read, with or without its clocks", () => {
	assert.equal(startFen(readInput("8/P6k/8/8/8/8/8/K7 w - -").line), "8/P6k/8/8/8/8/8/K7 w - - 0 1");
});
test("a PGN is read from its own start position", () => {
	const { line } = readInput('[SetUp "1"]\n[FEN "8/P6k/8/8/8/8/8/K7 w - - 0 1"]\n\n1. a8=Q *');
	assert.deepEqual(sans(line), ["a8=Q"]);
});
test("positions that can't be played from are refused", () => {
	for (const fen of ["4k3/8/8/8/8/8/4R3/4K3 w - - 0 1", // WHITE TO MOVE WHILE BLACK IS IN CHECK
		"P3k3/8/8/8/8/8/8/4K3 w - - 0 1", "8/8/8/8/8/8/8/4K3 w - - 0 1", "not a position"]) {
		assert.deepEqual(readInput(fen), { error: "invalid" });
	}
});
test("empty and oversized input are refused", () => {
	assert.deepEqual(readInput("  "), { error: "empty" });
	assert.deepEqual(readInput("1. e4 ".repeat(5000)), { error: "tooLong" });
});
test("a game opens at the move asked for", () => { assert.equal(lineFromMoves(["e4", "e5", "Nf3"], undefined, 2).index, 2); });
test("a finished position is over", () => { assert.equal(isOver(lineFromMoves(["f3", "e5", "g4", "Qh4#"])), true); });
test("positions that are already over still load", () => {
	const mate = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
	assert.equal(isOver(readInput(mate).line), true);
	assert.doesNotThrow(() => newLine(mate));
	assert.equal(isOver(readInput("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").line), true); // STALEMATE
	assert.equal(isOver(readInput("8/8/8/8/8/8/k7/2K5 w - - 0 1").line), true); // KING AGAINST KING
	assert.equal(isOver(readInput(`[SetUp "1"]\n[FEN "${mate}"]\n\n*`).line), true);
});
test("an odd ply opens at a real position", () => {
	const moves = ["e4", "e5", "Nf3"];
	assert.equal(lineFromMoves(moves, undefined, NaN).index, 3);
	assert.equal(lineFromMoves(moves, undefined, 1.7).index, 1);
	assert.equal(lineFromMoves(moves, undefined, -3).index, 0);
	assert.equal(lineFromMoves(moves, undefined, 99).index, 3);
});

test("an en passant square no pawn just passed is dropped, a real one is kept", () => {
	const bogus = "r1b2bn1/3np1p1/p2pk3/1Pp5/4pPPr/N2P2R1/PqP2K2/R1B2BN1 b - d3 1 19"; // A WHITE PAWN STANDS ON d3
	assert.equal(startFen(readInput(bogus).line).split(" ")[3], "-");
	assert.equal(playMove(readInput(bogus).line, { from: "b2", to: "c1" }).positions[1].fen.split(" ")[0].split("/")[4], "4pPPr"); // RANK 4 UNTOUCHED
	const real = "rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3";
	assert.equal(startFen(readInput(real).line).split(" ")[3], "e3");
	assert.equal(playMove(readInput(real).line, { from: "d4", to: "e3" }).positions[1].move.san, "dxe3");
});

test("a castling right without its king and rook at home is dropped", () => {
	assert.equal(startFen(readInput("4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1").line).split(" ")[2], "K");
	assert.equal(startFen(readInput("r3k2r/8/8/8/8/8/8/R2K3R w KQkq - 0 1").line).split(" ")[2], "kq");
	assert.equal(playMove(readInput("4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1").line, { from: "e1", to: "c1" }), null);
	assert.equal(playMove(readInput("4k3/8/8/8/8/8/8/4K2R w KQkq - 0 1").line, { from: "e1", to: "g1" }).positions[1].move.san, "O-O");
});

test("a position past the fifty-move count is not over", () => {
	assert.equal(isOver(readInput("4k3/8/8/8/8/8/4P3/4K3 w - - 120 80").line), false);
});

test("the line as a PGN loads back whole, whichever position is shown", () => {
	const line = lineFromMoves(["e4", "e5", "Nf3", "Nc6"], undefined, 1);
	const pgn = linePgn(line, "https://chess.example");
	assert.match(pgn, /\[Event "Analysis"\]\n\[Site "https:\/\/chess\.example"\]\n\[Date "\d{4}\.\d\d\.\d\d"\]/);
	assert.match(pgn, /\[White "\?"\]\n\[Black "\?"\]\n\[Result "\*"\]/);
	assert.ok(!pgn.includes("SetUp"), "the standard start needs no FEN header");
	assert.ok(pgn.endsWith("1. e4 e5 2. Nf3 Nc6 *"));
	assert.deepEqual(readInput(pgn).line.positions, line.positions);
});

test("a line from a set position, black to move, keeps its start in the PGN", () => {
	const line = lineFromMoves(["Kd7", "e4"], "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30");
	const pgn = linePgn(line, "x");
	assert.match(pgn, /\[SetUp "1"\]\n\[FEN "4k3\/8\/8\/8\/8\/8\/4P3\/4K3 b - - 0 30"\]/);
	assert.deepEqual(readInput(pgn).line.positions, line.positions);
	const still = linePgn(newLine("4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"), "x"); // NO MOVES YET
	assert.equal(startFen(readInput(still).line), "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30");
});

test("the PGN's result is the line's last position's: a mate, a stalemate, or none yet", () => {
	const result = (line) => /\[Result "(.*)"\]/.exec(linePgn(line, "x"))[1];
	assert.equal(result(lineFromMoves(["f3", "e5", "g4", "Qh4#"], undefined, 1)), "0-1");
	assert.equal(result(lineFromMoves(["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"])), "1-0");
	assert.equal(result(lineFromMoves(["Qb6"], "k7/8/2K5/8/8/8/8/1Q6 w - - 0 1")), "1/2-1/2");
	assert.equal(result(newLine()), "*");
});
