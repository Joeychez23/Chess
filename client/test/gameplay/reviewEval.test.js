/*
 *  reviewEval.test.js  --  chess frontend tests
 *	The monitor's evaluation graph from a saved review (gameplay/analysis/index.js useReviewScores, run from the source on stubs):
 *	the review's win chances fill it whole, the server isn't asked, a new game drops them
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { plyOf, startPlyFor, trimScores } = require("../../src/js/gameplay/monitor/data.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1";

/** The analysis module's functions on stubs, with the module's state as their shared free names; asked counts server requests */
function analysis() {
	const out = { asked: 0 };
	const el = () => ({ parentElement: {}, style: {}, setAttribute() { }, classList: { toggle() { } } });
	const game = { GAME_ID: "g1", GAME_URL: "/api/chess" };
	const fns = runFunctions(readSrc("js/gameplay/analysis/index.js"), ["syncAnalysis", "boardPly", "showBar", "barUsed", "updateBar", "evalState", "watchEval", "useReviewScores"], {
		game,
		optHintBtn: el(), optEvalBarBtn: el(), evalBar: el(), evalBarFill: el(),
		plyOf, startPlyFor, trimScores,
		analyze: async (board) => { out.asked++; return { status: 200, game_board: board, winChance: 12 }; },
		showStatus() { }, t: (text) => text, MESSAGE_TIME: 0, console: { log() { } },
		board: null, barAllowed: false, barOn: false, barHidden: false, barBoard: null, watched: false,
		scores: [], scoresFor: null, startPly: 0, failed: false, local: false, review: null,
	});
	return { ...fns, game, out };
}

test("the review's win chances fill the graph whole, rounded, with no board", () => {
	const { useReviewScores, evalState } = analysis();
	useReviewScores([50, 61.4, 100]);
	assert.deepEqual(evalState(), { allowed: true, scores: [50, 61, 100], failed: false });
});

test("the review's scores stay whatever board the replay shows", () => {
	const { useReviewScores, evalState, syncAnalysis } = analysis();
	syncAnalysis({ game_board: START, state: "CLOSED" });
	useReviewScores([50, 61.4, 100]);
	syncAnalysis({ game_board: AFTER_E4, state: "CLOSED" });
	assert.deepEqual(evalState().scores, [50, 61, 100]);
});

test("with the review's scores the server is never asked & its answer doesn't replace them", async () => {
	const { useReviewScores, evalState, syncAnalysis, watchEval, out } = analysis();
	syncAnalysis({ game_board: START, state: "CLOSED" });
	await new Promise((resolve) => setImmediate(resolve));
	useReviewScores([50, 61.4, 100]);
	watchEval(true);
	syncAnalysis({ game_board: AFTER_E4, state: "CLOSED" });
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(out.asked, 0);
	assert.deepEqual(evalState().scores, [50, 61, 100]);
});

test("a new game drops the review's scores", () => {
	const { useReviewScores, evalState, syncAnalysis, game } = analysis();
	syncAnalysis({ game_board: START, state: "CLOSED" });
	useReviewScores([50, 61.4, 100]);
	game.GAME_ID = "g2";
	syncAnalysis({ game_board: START, ai: true });
	assert.deepEqual(evalState(), { allowed: true, scores: [null], failed: false });
});
