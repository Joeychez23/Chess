// WHICH FINISHED GAMES THE GAME REVIEW TAKES (gameplay/review/reviewable.js): THE REPLAY'S BUTTON, THE GAME-OVER MENU'S & HOME'S REVIEW LINKS (ISSUE 594)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { reviewable, MAX_REVIEW_PLIES } = require("../../src/js/gameplay/review/reviewable.js");
const { readSrc } = require("../helpers/source.js");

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

test("the replay, the game-over menu & Home all ask reviewable, with the moves each knows", () => {
	assert.match(readSrc("js/gameplay/replay/index.js"), /reviewable\(\{ mode: response\.mode, reason: response\.reason, plies: positions\.length - 1 \}\)/);
	const offers = readSrc("js/gameplay/menu/offers.js");
	assert.match(offers, /optReviewBtn\.parentElement\.hidden = optReplayBtn\.parentElement\.hidden \|\| !reviewable\(\{ reason: game\.result\?\.reason, plies: moveCount\(\) \}\)/);
	assert.match(offers, /if \(game\.gameOver\) \{ showReviewItem\(\); return; \}/); // A FRIEND'S LAST MOVE LANDING AFTER THE SOCKET'S GAME OVER IS COUNTED
	assert.match(readSrc("js/pages/home/index.js"), /if \(reviewable\(\{ mode: game\.mode, reason: game\.reason, plies: game\.move_count \?\? 1 \}\)\)/);
});
