// THE ENGINE'S UCI TEXT (client/src/js/gameplay/engine/uci.js): THE COMMANDS SENT TO STOCKFISH, ITS info & bestmove LINES READ BACK,
// SCORES TURNED TO WHITE'S SIDE & WRITTEN OUT, & A LINE'S MOVES IN SAN

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DEFAULT_DEPTH, LINES, setupCommands, searchCommands, parseInfo, parseBestMove, whiteScore, winChance, scoreText, pvSan } = require("../../src/js/gameplay/engine/uci.js");

const INFO = "info depth 18 seldepth 24 multipv 2 score cp 31 nodes 9 nps 9 time 9 pv e2e4 e7e5 g1f3";

test("the engine is set up for three lines & searched to depth 20 by default", () => {
	assert.equal(DEFAULT_DEPTH, 20);
	assert.equal(LINES, 3);
	assert.deepEqual(setupCommands(), ["uci", "setoption name MultiPV value 3", "isready"]);
	assert.deepEqual(searchCommands("8/8/8/8/8/8/8/K6k w - - 0 1"), ["position fen 8/8/8/8/8/8/8/K6k w - - 0 1", "go depth 20"]);
});

test("the threaded engine is set up with its threads; a search goes to the depth given, or until stopped with none", () => {
	assert.deepEqual(setupCommands(8), ["uci", "setoption name Threads value 8", "setoption name MultiPV value 3", "isready"]);
	assert.deepEqual(setupCommands(1), ["uci", "setoption name MultiPV value 3", "isready"]); // ONE THREAD IS THE ENGINE'S DEFAULT
	assert.deepEqual(searchCommands("8/8/8/8/8/8/8/K6k w - - 0 1", null), ["position fen 8/8/8/8/8/8/8/K6k w - - 0 1", "go infinite"]);
	assert.deepEqual(searchCommands("8/8/8/8/8/8/8/K6k w - - 0 1", 30), ["position fen 8/8/8/8/8/8/8/K6k w - - 0 1", "go depth 30"]);
});

test("an info line gives its line number, depth, score and moves", () => {
	assert.deepEqual(parseInfo(INFO), { multipv: 2, depth: 18, cp: 31, pv: ["e2e4", "e7e5", "g1f3"] });
});

test("an info line without multipv is line 1", () => {
	assert.equal(parseInfo("info depth 3 score cp 5 pv e2e4").multipv, 1);
});

test("a mate score is kept as mate", () => { assert.equal(parseInfo("info depth 5 score mate -3 pv a1a2").mate, -3); });

test("lines that aren't a finished score are dropped", () => {
	for (const text of ["info string NNUE", "info depth 9 currmove e2e4 currmovenumber 1", "info depth 9 score cp 10 lowerbound pv e2e4", "info depth 9 score cp 10 upperbound pv e2e4", "readyok"]) { assert.equal(parseInfo(text), null); }
});

test("bestmove is read, none included", () => {
	assert.equal(parseBestMove("bestmove e2e4 ponder e7e5"), "e2e4");
	assert.equal(parseBestMove("bestmove (none)"), null);
	assert.equal(parseBestMove(INFO), undefined);
});

test("a score is turned to White's side", () => {
	assert.deepEqual(whiteScore({ cp: 31 }, "b"), { cp: -31 });
	assert.deepEqual(whiteScore({ mate: 2 }, "b"), { mate: -2 });
	assert.deepEqual(whiteScore({ cp: 31 }, "w"), { cp: 31 });
});

test("win chance is White's share", () => {
	assert.equal(winChance({ cp: 0 }), 50);
	assert.equal(winChance({ mate: 1 }), 100);
	assert.equal(winChance({ mate: -1 }), 0);
	assert.ok(winChance({ cp: 300 }) > 70 && winChance({ cp: 300 }) < 80);
});

test("a score reads like a chess score", () => {
	assert.deepEqual([{ cp: 34 }, { cp: -120 }, { cp: 0 }, { cp: -0 }, { mate: 3 }, { mate: -2 }].map(scoreText), ["+0.34", "-1.20", "0.00", "0.00", "#3", "#-2"]);
});

test("a line is written in SAN with its first move", () => {
	const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	assert.deepEqual(pvSan(start, ["e2e4", "e7e5", "g1f3"]), { sans: ["e4", "e5", "Nf3"], first: { from: "e2", to: "e4", promotion: undefined } });
	assert.deepEqual(pvSan(start, ["e7e5"]), { sans: [], first: null });
	assert.equal(pvSan("8/P6k/8/8/8/8/8/K7 w - - 0 1", ["a7a8q"]).first.promotion, "q");
});

test("a line stops at its first illegal move & at the most moves asked for", () => {
	const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	assert.deepEqual(pvSan(start, ["e2e4", "e2e4", "g1f3"]).sans, ["e4"]);
	assert.deepEqual(pvSan(start, ["e2e4", "e7e5", "g1f3", "b8c6"], 2).sans, ["e4", "e5"]);
});
