/*
 *  abortStrikes.test.js  --  chess server tests
 *	Abort Strikes (utils/abortStrikes.js, #578)
 *  The wait before the next seek after letting a matched game abort, and what clears it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createAbortStrikes, ABORT_WAIT_MS, ABORT_WAIT_MAX_MS, ABORT_FORGET_MS } = require("../../utils/abortStrikes.js");

const WHITE_TO_MOVE = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const BLACK_TO_MOVE = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const game = (id, board = WHITE_TO_MOVE, extra = {}) => ({ game_id: id, state: "OPEN", game_board: board, white_player_id: "alice", black_player_id: "bob", online: true, ...extra });

function strikesAt() {
	const clock = { t: 1000000 };
	return { clock, strikes: createAbortStrikes({ now: () => clock.t }) };
}

test("an abort makes the side to move wait, never the opponent", () => {
	const { strikes } = strikesAt();
	strikes.aborted(game("g1"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS);
	assert.equal(strikes.waitMs("bob"), 0);
	strikes.aborted(game("g2", BLACK_TO_MOVE));
	assert.equal(strikes.waitMs("bob"), ABORT_WAIT_MS);
});

test("the wait counts down, doubles with each abort and stops at the most", () => {
	const { clock, strikes } = strikesAt();
	strikes.aborted(game("g1"));
	clock.t += 10000;
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS - 10000);
	clock.t += ABORT_WAIT_MS;
	assert.equal(strikes.waitMs("alice"), 0);
	strikes.aborted(game("g2"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS * 2);
	strikes.aborted(game("g3"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS * 4);
	for (let n = 4; n < 12; n++) { strikes.aborted(game(`g${n}`)); }
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MAX_MS);
});

test("the same aborted game told twice counts once", () => {
	const { strikes } = strikesAt();
	strikes.aborted(game("g1"));
	strikes.aborted(game("g1"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS);
});

test("a matched game past both first moves clears both players, one still waiting for a first move clears nobody", () => {
	const { strikes } = strikesAt();
	strikes.aborted(game("g1"));
	strikes.aborted(game("g2", BLACK_TO_MOVE));
	strikes.pastFirstMoves(game("g3", BLACK_TO_MOVE, { abort_at: 5 })); // WHITE MOVED, BLACK CAN STILL LET IT ABORT
	strikes.pastFirstMoves(game("g3", WHITE_TO_MOVE, { online: undefined })); // A FRIEND GAME
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS);
	strikes.pastFirstMoves(game("g3"));
	assert.equal(strikes.waitMs("alice"), 0);
	assert.equal(strikes.waitMs("bob"), 0);
	strikes.aborted(game("g4"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS); // STARTS OVER
});

test("strikes are forgotten an hour after the last one", () => {
	const { clock, strikes } = strikesAt();
	strikes.aborted(game("g1"));
	strikes.aborted(game("g2"));
	clock.t += ABORT_FORGET_MS;
	assert.equal(strikes.waitMs("alice"), 0);
	strikes.aborted(game("g3"));
	assert.equal(strikes.waitMs("alice"), ABORT_WAIT_MS);
});
