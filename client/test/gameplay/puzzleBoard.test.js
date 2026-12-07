/*
 *  puzzleBoard.test.js  --  chess frontend tests
 *	The puzzle page's board (gameplay/puzzle/board.js on stubs): the opponent's first move slides in, each player move is sent and the
 *	answer slides the reply, solves, fails or puts the move back. wait and slide run at once, send is a fake
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPuzzleBoard } = require("../../src/js/gameplay/puzzle/board.js");

// SOLUTION: e8d7 (THE OPPONENT), a2e6, d7d8, f7f8 (MATE)
const PUZZLE = { id: "00sHx", fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", first: "e8d7", rating: 1760, themes: ["mateIn2"], moves: 2 };
const RATING = { before: 1500, after: 1512 };
const flush = () => new Promise((resolve) => setImmediate(resolve));

/** A puzzle board on stubs. answers: what send resolves with, in order (a function is called with its resolve to hold it) */
function board(answers = []) {
	const calls = { refreshData: 0, setMoves: [], shown: [], slid: [], sent: [], states: [], waits: [] };
	const state = { response: { status: 200 }, moveObj: null, opposingMove: false };
	const puzzles = createPuzzleBoard({
		game: state,
		playMoveSound() { },
		refreshData(response) { calls.refreshData++; return response; },
		setMoves(moves, fen) { calls.setMoves.push([moves, fen]); },
		showPosition(position) { calls.shown.push(position); },
		countStartPieces(fen) { return { fen }; },
		slide(move, onLanded) { calls.slid.push(move); onLanded(); },
		send(ply, move) {
			calls.sent.push([ply, move]);
			const answer = answers.shift();
			return typeof answer == "function" ? new Promise(answer) : Promise.resolve(answer);
		},
		onState(next) { calls.states.push(next); },
		wait(fn, ms) { calls.waits.push(ms); fn(); },
	});
	return { puzzles, state, calls };
}

/** A board with the puzzle loaded and the first move played */
function started(answers) {
	const made = board(answers);
	made.puzzles.preparePuzzle(PUZZLE);
	made.puzzles.loadPuzzleBoard();
	made.puzzles.startPuzzle();
	return made;
}

/** The player's move, picked on the board */
async function move(made, from, to) {
	made.state.moveObj = { from, to };
	made.puzzles.puzzleMove();
	await flush();
}

test("the board loads locked with the player's side at the bottom", () => {
	const { puzzles, state, calls } = board();
	puzzles.preparePuzzle(PUZZLE);
	assert.equal(puzzles.loadPuzzleBoard(), true);
	assert.equal(state.playerColor, "w");
	assert.equal(state.opponentColor, "b");
	assert.equal(state.viewColor, "w");
	assert.equal(state.opposingMove, true);
	assert.equal(state.gameOver, false);
	assert.equal(state.ai, false);
	assert.deepEqual(state.startPieceCount, { fen: PUZZLE.fen });
	assert.equal(state.response.status, 200);
	assert.deepEqual(state.response.moves, []);
	assert.equal(calls.shown.at(-1).fen, PUZZLE.fen);
	assert.equal(calls.shown.at(-1).lastMove, null);
});

test("the opponent's first move slides, then the board unlocks", () => {
	const { puzzles, state, calls } = started();
	assert.deepEqual(calls.waits, [500]);
	assert.deepEqual(calls.slid, [{ from: "e8", to: "d7" }]);
	assert.deepEqual(state.response.moves, ["Kd7"]);
	assert.deepEqual(calls.setMoves.at(-1), [["Kd7"], PUZZLE.fen]);
	assert.deepEqual(calls.shown.at(-1).lastMove, ["e8", "d7"]);
	assert.equal(state.opposingMove, false);
	assert.equal(state.playerColor, "w", "the player keeps their side");
	assert.deepEqual(calls.states, [{ kind: "play" }]);
	assert.ok(puzzles);
});

test("a right move is shown, the reply slides, the player moves again", async () => {
	let hold;
	const made = started([(resolve) => { hold = resolve; }]);
	const { state, calls } = made;
	await move(made, "a2", "e6");
	assert.deepEqual(calls.sent, [[1, { from: "a2", to: "e6" }]], "ply is the line's index before the move");
	assert.deepEqual(state.response.moves, ["Kd7", "Be6+"], "shown at once");
	assert.equal(state.opposingMove, true, "locked while the answer comes");
	hold({ status: 200, correct: true, reply: "d7d8", done: false });
	await flush();
	assert.deepEqual(calls.slid.at(-1), { from: "d7", to: "d8" });
	assert.deepEqual(state.response.moves, ["Kd7", "Be6+", "Kd8"]);
	assert.equal(state.opposingMove, false);
	assert.deepEqual(calls.states, [{ kind: "play" }, { kind: "play" }]);
});

test("the last right move is solved and the board stays locked", async () => {
	const made = started([{ status: 200, correct: true, reply: "d7d8", done: false }, { status: 200, correct: true, reply: null, done: true, rating: RATING }]);
	await move(made, "a2", "e6");
	await move(made, "f7", "f8");
	assert.deepEqual(made.calls.sent.at(-1), [3, { from: "f7", to: "f8" }]);
	assert.equal(made.state.response.moves.at(-1), "Qf8#");
	assert.equal(made.state.opposingMove, true);
	assert.deepEqual(made.calls.states.at(-1), { kind: "solved" }, "no rating is passed on");
});

test("a wrong move goes back and is failed, with no rating passed on", async () => {
	const made = started([{ status: 200, correct: false, best: "a2e6", rating: RATING }, { status: 200, correct: false, best: "a2e6" }]);
	await move(made, "a2", "b1");
	assert.deepEqual(made.state.response.moves, ["Kd7"], "the line went back");
	assert.deepEqual(made.calls.shown.at(-1).lastMove, ["e8", "d7"]);
	assert.equal(made.state.opposingMove, false);
	assert.deepEqual(made.calls.states.at(-1), { kind: "failed" });
	await move(made, "h2", "h3");
	assert.deepEqual(made.calls.sent.at(-1), [1, { from: "h2", to: "h3" }]);
	assert.deepEqual(made.calls.states.at(-1), { kind: "failed" });
});

test("a wrong move with no best (a guest) is failed with noBest, and showBest does nothing", async () => {
	const made = started([{ status: 200, correct: false }]);
	await move(made, "a2", "b1");
	assert.deepEqual(made.calls.states.at(-1), { kind: "failed", noBest: true });
	const sent = made.calls.sent.length;
	made.puzzles.showBest();
	assert.equal(made.calls.sent.length, sent);
});

test("showBest plays the listed move through send", async () => {
	const made = started([{ status: 200, correct: false, best: "a2e6", rating: RATING }, { status: 200, correct: true, reply: "d7d8", done: false }]);
	made.puzzles.showBest();
	assert.equal(made.calls.sent.length, 0, "nothing before a wrong move");
	await move(made, "a2", "b1");
	made.puzzles.showBest();
	await flush();
	assert.deepEqual(made.calls.sent.at(-1), [1, { from: "a2", to: "e6" }]);
	assert.deepEqual(made.state.response.moves, ["Kd7", "Be6+", "Kd8"]);
	assert.deepEqual(made.calls.states.at(-1), { kind: "play" });
});

test("showBest with a solution plays the move for the ply the player is on", async () => {
	const SOLUTION = ["e8d7", "a2e6", "d7d8", "f7f8"];
	const made = started([{ status: 200, correct: true, reply: "d7d8", done: false }, { status: 200, correct: true, reply: null, done: true }]);
	await move(made, "a2", "e6");
	made.puzzles.showBest(SOLUTION);
	await flush();
	assert.deepEqual(made.calls.sent.at(-1), [3, { from: "f7", to: "f8" }]);
	assert.equal(made.state.response.moves.at(-1), "Qf8#");
	assert.deepEqual(made.calls.states.at(-1), { kind: "solved", failed: true }, "a shown move is not the player's solve");
});

test("solved after a fail says so", async () => {
	const made = started([
		{ status: 200, correct: false, best: "a2e6", rating: RATING },
		{ status: 200, correct: true, reply: "d7d8", done: false },
		{ status: 200, correct: true, reply: null, done: true },
	]);
	await move(made, "a2", "b1");
	await move(made, "a2", "e6");
	await move(made, "f7", "f8");
	assert.deepEqual(made.calls.states.at(-1), { kind: "solved", failed: true });
});

test("no answer, a 503 and a 429 put the move back and don't fail the puzzle", async () => {
	const made = started([undefined, { status: 503, serverError: true }, { status: 429 }, { status: 200, correct: true, reply: "d7d8", done: false }]);
	for (const status of [undefined, 503, 429]) {
		await move(made, "a2", "e6");
		assert.deepEqual(made.state.response.moves, ["Kd7"]);
		assert.equal(made.state.opposingMove, false);
		assert.deepEqual(made.calls.states.at(-1), { kind: "error", status });
	}
	await move(made, "a2", "e6");
	assert.deepEqual(made.calls.states.at(-1), { kind: "play" }, "the same move is right once the server answers");
	assert.equal(made.calls.states.some((s) => s.kind == "failed"), false);
});

test("an illegal move is never sent", async () => {
	const made = started();
	const refreshed = made.calls.refreshData;
	await move(made, "a2", "a5");
	assert.equal(made.calls.sent.length, 0);
	assert.equal(made.calls.refreshData, refreshed + 1, "the board goes back");
	assert.equal(made.state.opposingMove, false);
	assert.deepEqual(made.state.response.moves, ["Kd7"]);
});

test("a move that lands from a slide is played a tick later", async () => {
	const made = started([{ status: 200, correct: true, reply: "d7d8", done: false }]);
	const waits = made.calls.waits.length;
	made.state.currSlide = true;
	await move(made, "a2", "e6");
	assert.equal(made.calls.waits.length, waits + 1);
	assert.deepEqual(made.calls.sent, [[1, { from: "a2", to: "e6" }]]);
});

test("an answer for the puzzle before is dropped", async () => {
	let hold;
	const made = started([(resolve) => { hold = resolve; }]);
	await move(made, "a2", "e6");
	const states = made.calls.states.length;
	made.puzzles.preparePuzzle(PUZZLE);
	hold({ status: 200, correct: true, reply: "d7d8", done: false });
	await flush();
	assert.equal(made.calls.states.length, states);
	assert.equal(made.calls.slid.length, 1, "only the first move slid");
});

test("a send that rejects, a reply that can't be played and an answer with neither a reply nor the end put the move back", async () => {
	const made = started([(resolve, reject) => reject(new Error("offline")), { status: 200, correct: true, reply: "zzzz", done: false },
		{ status: 200, correct: true, reply: "a1a8", done: false }, { status: 200, correct: true, reply: null, done: false }]);
	for (let i = 0; i < 4; i++) {
		await move(made, "a2", "e6");
		assert.deepEqual(made.state.response.moves, ["Kd7"]);
		assert.equal(made.state.opposingMove, false);
		assert.deepEqual(made.calls.states.at(-1), { kind: "error", status: undefined });
	}
});

test("a second move while one is being checked is put back and never sent", async () => {
	let answer;
	const made = started([(resolve) => { answer = resolve; }]);
	await move(made, "a2", "e6");
	await move(made, "g2", "g3");
	assert.equal(made.calls.sent.length, 1);
	assert.equal(made.state.opposingMove, true);
	answer({ status: 200, correct: true, reply: "d7d8", done: false });
	await flush();
	assert.deepEqual(made.calls.states.at(-1), { kind: "play" });
});
