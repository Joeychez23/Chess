// THE OPENING EXPLORER PANEL'S VIEW HELPERS (client/src/js/gameplay/explorer/view.js): THE MOVE ROWS & THEIR PERCENTS, THE GAME COUNTS,
// A ROW'S MOVE ON THE BOARD, WHETHER IT'S THE GAME'S OWN, WHEN TO ASK & THE BAR'S LABEL

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { explorerRows, gamesText, moveFor, sameMove, shouldAsk, barLabel } = require("../../src/js/gameplay/explorer/view.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

test("explorerRows gives whole percents that add to 100 by largest remainder", () => {
	const answer = { white: 0, draws: 0, black: 0, moves: [
		{ san: "e4", white: 1, draws: 1, black: 1 },
		{ san: "d4", white: 431551, draws: 610338, black: 326236 },
	] };
	assert.deepEqual(explorerRows(answer), [
		{ san: "e4", games: 3, white: 34, draws: 33, black: 33 },
		{ san: "d4", games: 1368125, white: 31, draws: 45, black: 24 },
	]);
});
test("explorerRows leaves out a move with no games", () => {
	const answer = { white: 1, draws: 0, black: 0, moves: [{ san: "e4", white: 1, draws: 0, black: 0 }, { san: "a3", white: 0, draws: 0, black: 0 }] };
	assert.deepEqual(explorerRows(answer).map((row) => row.san), ["e4"]);
});
test("gamesText shortens with K, M and B and never rounds past its unit", () => {
	assert.equal(gamesText(958), "958");
	assert.equal(gamesText(12400), "12.4K");
	assert.equal(gamesText(431551), "432K");
	assert.equal(gamesText(2997412), "3M");
	assert.equal(gamesText(99950), "100K");
	assert.equal(gamesText(999950), "1M");
	assert.equal(gamesText(6123000000), "6.12B");
});
test("moveFor gives the squares of a legal move and the position after it", () => {
	assert.deepEqual(moveFor(START, "e4"), { from: "e2", to: "e4", promotion: undefined, after: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" });
	assert.deepEqual(moveFor("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "O-O"), { from: "e1", to: "g1", promotion: undefined, after: "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1" });
	assert.deepEqual(moveFor("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a8=Q+"), { from: "a7", to: "a8", promotion: "q", after: "Q3k3/8/8/8/8/8/8/4K3 b - - 0 1" });
});
test("moveFor gives a promotion's piece letter", () => {
	assert.deepEqual(moveFor("k7/4P3/8/8/8/8/8/4K3 w - - 0 1", "e8=Q"), { from: "e7", to: "e8", promotion: "q", after: "k3Q3/8/8/8/8/8/8/4K3 b - - 0 1" });
});
test("moveFor gives null for an illegal move or a broken FEN", () => {
	assert.equal(moveFor(START, "e5"), null);
	assert.equal(moveFor("not a fen", "e4"), null);
});
test("a promotion is the game's own move only with the piece it promoted to", () => {
	const promoted = { from: "a7", to: "a8", promotion: "n" }, king = { from: "e8", to: "e7" };
	assert.equal(sameMove(promoted, { from: "a7", to: "a8", promotion: "n" }), true);
	assert.equal(sameMove(promoted, { from: "a7", to: "a8", promotion: "q" }), false);
	assert.equal(sameMove(king, { from: "e8", to: "e7", promotion: undefined }), true);
	assert.equal(sameMove(king, { from: "e8", to: "d7", promotion: undefined }), false);
	assert.equal(sameMove(undefined, { from: "e7", to: "e6", promotion: undefined }), false);
});
test("shouldAsk stops only after the first empty position", () => {
	assert.equal(shouldAsk(null, 30), true);
	assert.equal(shouldAsk(12, 12), true);
	assert.equal(shouldAsk(12, 13), false);
});
test("barLabel names each side's percent through t", () => {
	const { t } = makeI18n({ lang: "en", words: {} });
	assert.equal(barLabel({ white: 45, draws: 33, black: 22 }, t), "White 45%, draws 33%, Black 22%");
});
