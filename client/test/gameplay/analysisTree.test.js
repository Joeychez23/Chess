/*
 *  analysisTree.test.js  --  chess frontend tests
 *	The analysis board's side lines (#574): the tree a line runs through (gameplay/freeboard/tree.js, line.js), a PGN's side lines read
 *	into it, its rows (freeboard/treeRows.js) & the board stepping into & out of a side line (freeboard/board.js on stubs)
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { newLine, lineFromMoves, playMove, readInput, sans, startFen, linePgn } = require("../../src/js/gameplay/freeboard/line.js");
const { settle, lineTo, mainLine } = require("../../src/js/gameplay/freeboard/tree.js");
const { treeRows } = require("../../src/js/gameplay/freeboard/treeRows.js");
const { createFreeBoard } = require("../../src/js/gameplay/freeboard/board.js");
const { buildPositions } = require("../../src/js/gameplay/replay/positions.js");

const at = (line, index) => settle({ positions: line.positions, index });
const main = (line) => sans({ positions: mainLine(line.positions[0]) });
/** The tree as nested SAN: ["e4", ["d4", "d5"], "e5"]: a side line sits after the move it stands in for, as in a PGN */
function shape(from) {
	const [first, ...others] = from.children;
	return first ? [first.move.san, ...others.map((side) => [side.move.san, ...shape(side)]), ...shape(first)] : [];
}
const tree = (line) => shape(line.positions[0]);
/** The rows as text: "1. e4 e5", and side lines as "  1... c5 2. Nf3", two spaces a level; a move that isn't on the line is in brackets */
const text = (line) => treeRows(line).map((row) => (row.level ? "  ".repeat(row.level) : `${row.number}. `)
	+ row.cells.map((cell) => (cell.position && cell.ply === null ? `[${cell.text}]` : cell.text)).join(" ").trim());

describe("a line and its side lines", () => {
	test("a new move from the middle starts a side line and keeps the main one", () => {
		const before = lineFromMoves(["e4", "e5", "Nf3"], undefined, 1);
		const line = playMove(before, { from: "c7", to: "c5" });
		assert.deepEqual([sans(line), line.index], [["e4", "c5"], 2]);
		assert.deepEqual(tree(line), ["e4", "e5", ["c5"], "Nf3"]);
		assert.deepEqual(tree(before), ["e4", "e5", "Nf3"], "the old line is not changed in place");
	});

	test("a move at the end of any line goes on with it; a move played there before is only stepped into", () => {
		let line = playMove(lineFromMoves(["e4", "e5", "Nf3"], undefined, 1), { from: "c7", to: "c5" });
		line = playMove(line, { from: "g1", to: "f3" });
		assert.deepEqual(tree(line), ["e4", "e5", ["c5", "Nf3"], "Nf3"]);
		const again = playMove(at(line, 1), { from: "c7", to: "c5" });
		assert.deepEqual([sans(again), again.index], [["e4", "c5", "Nf3"], 2]);
		assert.deepEqual(tree(again), tree(line));
		const back = playMove(at(line, 1), { from: "e7", to: "e5" });
		assert.deepEqual([sans(back), back.index], [["e4", "e5", "Nf3"], 2]);
	});

	test("stepping back out of a side line puts the main moves after it, inside it nothing changes", () => {
		let line = playMove(lineFromMoves(["e4", "e5", "Nf3"], undefined, 1), { from: "c7", to: "c5" });
		line = playMove(line, { from: "g1", to: "f3" });
		assert.deepEqual(sans(at(line, 2)), ["e4", "c5", "Nf3"]);
		assert.equal(at(line, 2).positions, line.positions, "the same positions: nothing to draw again");
		assert.deepEqual([sans(at(line, 1)), at(line, 1).index], [["e4", "e5", "Nf3"], 1]);
		assert.deepEqual(sans(at(line, 0)), ["e4", "e5", "Nf3"]);
	});

	test("a side line of a side line is left for the one it came from", () => {
		const { line } = readInput("1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Bc4");
		const c3 = line.positions[1].children[1].children[1];
		const inner = lineTo(line, c3);
		assert.deepEqual([sans(inner), inner.index], [["e4", "c5", "c3", "d5"], 3]);
		assert.deepEqual(sans(at(inner, 2)), ["e4", "c5", "Nf3", "d6"]);
		assert.deepEqual(sans(at(inner, 1)), ["e4", "e5", "Bc4"]);
	});

	test("the pieces of a side line face as in a game that went that way", () => {
		const line = playMove(playMove(lineFromMoves(["Nf3", "Nf6", "Ng1"], undefined, 1), { from: "b8", to: "c6" }), { from: "f3", to: "g1" });
		assert.deepEqual(line.positions.map((p) => p.facing), buildPositions(["Nf3", "Nc6", "Ng1"]).map((p) => p.facing));
	});

	test("the exported PGN is the main line, from inside a side line too", () => {
		const line = playMove(lineFromMoves(["f3", "e5", "g4", "Qh4#"], undefined, 1), { from: "c7", to: "c5" });
		assert.ok(linePgn(line, "x").endsWith("1. f3 e5 2. g4 Qh4# 0-1"));
	});
});

describe("a PGN's side lines", () => {
	const read = (pgn) => readInput(pgn).line;

	test("are read at every depth, the board opens at the main line's end", () => {
		const line = read("1. e4 e5 (1... c5 2. Nf3 (2. c3 d5 3. exd5) (2. Nc3) 2... d6) (1... e6) 2. Nf3 Nc6 1-0");
		assert.deepEqual(tree(line), ["e4", "e5", ["c5", "Nf3", ["c3", "d5", "exd5"], ["Nc3"], "d6"], ["e6"], "Nf3", "Nc6"]);
		assert.deepEqual([sans(line), line.index], [["e4", "e5", "Nf3", "Nc6"], 4]);
	});

	test("headers, comments, marks and numbers in them are not moves", () => {
		const line = read('[Event "Cup (final) 1. d4"]\n[Site "x"]\n\n1.e4! {best (1. d4 d5)} e5?! $1 (1...c5!? $14 {the Sicilian :)} 2.Nf3) ; also (1... e6)\n2.Nf3 *');
		assert.deepEqual(tree(line), ["e4", "e5", ["c5", "Nf3"], "Nf3"]);
	});

	test("a comment before, after or instead of a side line doesn't stop the PGN from loading", () => {
		const line = read("1. e4 e5 ({first} 1... c5) {then} 2. Nf3 ({nothing here}) $1 2... Nc6 (2... d6) {[%eval 0.3]} *");
		assert.deepEqual(tree(line), ["e4", "e5", ["c5"], "Nf3", "Nc6", ["d6"]]);
		assert.deepEqual(readInput("1. e4 {never closed"), { error: "invalid" });
	});

	test("a side line stops at a move that isn't legal, the rest is still read", () => {
		const line = read("1. e4 e5 (1... c5 2. Ke5 d6 (2... e6) 3. d4) 2. Nf3 (2. Nc3 Nf6) 2... Nc6");
		assert.deepEqual(tree(line), ["e4", "e5", ["c5"], "Nf3", ["Nc3", "Nf6"], "Nc6"]);
	});

	test("castling written with zeros is a move, a 0-1 result is not", () => {
		const line = read("1. e4 e5 2. Nf3 Nf6 3. Bc4 Bc5 4. 0-0 (4. d3 0-0 5. 0-0+ d6) 0-0 5. d3 d6 6. Nc3 (6. a3 a6) 6... Nc6 0-1");
		assert.deepEqual(tree(line).slice(6), ["O-O", ["d3", "O-O", "O-O", "d6"], "O-O", "d3", "d6", "Nc3", ["a3", "a6"], "Nc6"]);
	});

	test("a side line that repeats the last move and goes on doesn't make the game longer", () => {
		const line = read("1. e4 e5 2. Nf3 Nc6 (2... Nc6 3. Bb5 a6) (2... d6 3. d4) 1-0");
		assert.deepEqual(tree(line), ["e4", "e5", "Nf3", "Nc6", ["d6", "d4"]]);
	});

	test("a header's value is read as chess.js does, up to the next quote", () => {
		assert.deepEqual(tree(read('[Site "C:\\"]\n[White "a) b"]\n\n1. e4 e5 (1... c5)')), ["e4", "e5", ["c5"]]);
	});

	test("the same move twice is one line", () => {
		assert.deepEqual(tree(read("1. e4 e5 (1... c5 2. Nf3) (1... c5 2. Nc3) (1... e5 2. d4) 2. Nf3")), ["e4", "e5", ["c5", "Nf3", ["Nc3"]], "Nf3", ["d4"]]);
	});

	test("from a set position, castling and a promotion", () => {
		const line = read('[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K2R w K - 0 1"]\n\n1. O-O (1. a8=Q+ Kd7) 1... Kd7 *');
		assert.deepEqual(tree(line), ["O-O", ["a8=Q+", "Kd7"], "Kd7"]);
		assert.equal(startFen(line), "4k3/P7/8/8/8/8/8/4K2R w K - 0 1");
	});
});

describe("the move list's rows", () => {
	test("a side line is under the pair it leaves, numbered, White's before Black's", () => {
		const { line } = readInput("1. e4 (1. d4 d5 2. c4) e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3");
		assert.deepEqual(text(line), ["1. e4 e5", "  [1. d4] [d5] [2. c4]", "  [1... c5] [2. Nf3] [d6]", "    [2. c3] [d5]", "2. Nf3"]);
	});

	test("the moves on the line shown have a ply, the others their position", () => {
		const { line } = readInput("1. e4 e5 (1... c5 2. Nf3) 2. Bc4");
		const side = lineTo(line, line.positions[1].children[1]);
		assert.deepEqual(text(side), ["1. e4 [e5]", "  1... c5 2. Nf3", "2. [Bc4]"]);
		const [, second] = treeRows(side);
		assert.deepEqual(second.cells.map((cell) => cell.ply), [2, 3]);
		assert.equal(treeRows(side)[0].cells[1].position, line.positions[2]);
	});

	test("Black to move first leaves White's cell blank; no moves, no rows", () => {
		const line = playMove(at(lineFromMoves(["Kd7"], "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30"), 0), { from: "e8", to: "e7" });
		assert.deepEqual(text(line), ["30. … [Kd7]", "  30... Ke7"]);
		assert.deepEqual(treeRows(newLine()), []);
	});
});

describe("the board in a side line", () => {
	/** The free board on a stub stepper: step(index) is the bar, shown the positions the stepper was given last */
	function board(pgn) {
		let stepped = null;
		const stepper = { positions: [], index: 0, puts: 0 };
		const put = (positions, index) => { Object.assign(stepper, { positions, index, puts: stepper.puts + 1 }); stepped(index); };
		const lists = [];
		const game = {};
		const free = createFreeBoard({
			game, playMoveSound() { }, refreshData() { }, setMoves(moves, fen, rows) { lists.push({ moves, rows }); }, startSteps: put, setLine: put,
			onStep(handler) { stepped = handler; }, showPosition() { }, countStartPieces: () => ({}), say() { },
		});
		const { line } = readInput(pgn);
		free.prepareFreeBoard({ line });
		free.loadFreeBoard();
		free.startFreeBoard({ line });
		const changes = [];
		free.onLineChange((next) => changes.push(next.index));
		return { free, game, stepper, lists, changes, line, step: (index) => { stepper.index = index; stepped(index); } };
	}

	test("a pick in the list steps in; Back past its start steps out, and Forward follows the main line", () => {
		const { free, game, stepper, lists, changes, line, step } = board("1. e4 e5 (1... c5 2. Nf3) 2. Bc4 Nc6");
		free.showMove(line.positions[1].children[1]);
		assert.deepEqual([sans(free.currentLine()), free.currentLine().index], [["e4", "c5", "Nf3"], 2]);
		assert.deepEqual(lists.at(-1).moves, ["e4", "c5", "Nf3"]);
		assert.deepEqual(game.response.moves, ["e4", "c5", "Nf3"]);
		const puts = stepper.puts;
		step(3);
		assert.equal(stepper.puts, puts, "a step inside it gives the stepper nothing new");
		step(1);
		assert.deepEqual(sans(stepper), ["e4", "e5", "Bc4", "Nc6"], "the bar's Forward & Last now go along the main line");
		assert.equal(stepper.index, 1);
		assert.deepEqual(changes, [2, 3, 1], "each step is told once");
		assert.deepEqual(lists.at(-1).moves, ["e4", "e5", "Bc4", "Nc6"]);
	});

	test("a move played from the middle keeps the main line in the list", () => {
		const { free, lists, step } = board("1. e4 e5 2. Nf3");
		step(1);
		free.playLineMove({ from: "c7", to: "c5" });
		assert.deepEqual(lists.at(-1).rows.map((row) => row.cells.map((cell) => cell.text).join(" ").trim()), ["e4 e5", "1... c5", "Nf3"]);
		assert.deepEqual(main(free.currentLine()), ["e4", "e5", "Nf3"]);
	});
});
