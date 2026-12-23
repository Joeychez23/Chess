// WHICH FINISHED GAMES THE GAME REVIEW TAKES (gameplay/review/reviewable.js): THE REPLAY'S BUTTON, THE GAME-OVER MENU'S & HOME'S REVIEW LINKS (ISSUE 594)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { reviewable, MAX_REVIEW_PLIES } = require("../../src/js/gameplay/review/reviewable.js");
const { readSrc, runFunctions } = require("../helpers/source.js");

test("a chess game with 1 to 400 moves can be reviewed; none, too many, an aborted or a card game can't", () => {
	assert.equal(MAX_REVIEW_PLIES, 400);
	assert.equal(reviewable({ reason: "checkmate", plies: 1 }), true);
	assert.equal(reviewable({ mode: "chess", reason: "forfeit", plies: 400 }), true);
	assert.equal(reviewable({ reason: "forfeit", plies: 0 }), false);
	assert.equal(reviewable({ reason: "timeout", plies: 401 }), false);
	assert.equal(reviewable({ reason: "abort", plies: 10 }), false);
	assert.equal(reviewable({ mode: "cards", reason: "checkmate", plies: 10 }), false);
	assert.equal(reviewable({ reason: "checkmate" }), false); // NO COUNT
});

test("the replay asks reviewable with its own moves, & a repeat game over re-checks the menu's Review item", () => {
	assert.match(readSrc("js/gameplay/replay/index.js"), /reviewable\(\{ mode: response\.mode, reason: response\.reason, plies: positions\.length - 1 \}\)/);
	assert.match(readSrc("js/gameplay/menu/offers.js"), /if \(game\.gameOver\) \{ showReviewItem\(\); return; \}/); // A FRIEND'S LAST MOVE LANDING AFTER THE SOCKET'S GAME OVER IS COUNTED
});

/** The game-over menu's Review item (menu/offers.js showReviewItem) on stubs: true when it shows */
function reviewItemShown({ signedIn = true, readOnly = false, cardGame = null, reason = "checkmate", moves = 20 } = {}) {
	const optReviewBtn = { parentElement: { hidden: true } };
	const game = { SIGNED_IN: signedIn, readOnly, cardGame, result: { reason } };
	const { showReviewItem } = runFunctions(readSrc("js/gameplay/menu/offers.js"), ["replayOffered", "showReviewItem"], { game, optReviewBtn, reviewable, moveCount: () => moves });
	showReviewItem();
	return !optReviewBtn.parentElement.hidden;
}

test("the game-over menu's Review item shows with Replay, for a game the review takes", () => {
	assert.equal(reviewItemShown(), true);
	assert.equal(reviewItemShown({ signedIn: false }), false, "no Replay for a guest");
	assert.equal(reviewItemShown({ readOnly: true }), false, "no Replay on a read-only board");
	assert.equal(reviewItemShown({ cardGame: {} }), false, "no Replay for a card game");
	assert.equal(reviewItemShown({ reason: "abort" }), false);
	assert.equal(reviewItemShown({ moves: 0 }), false);
	assert.equal(reviewItemShown({ moves: 401 }), false);
});
