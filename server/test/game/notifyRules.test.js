/*
 *  notifyRules.test.js  --  chess server tests
 *	When a deadline warning is due, and the notification names both services share (utils/games.js)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { deadlineWarnAt, NOTIFY_EVENTS, NOTIFY_FIELDS, PUSH_MAX_SUBSCRIPTIONS, DEADLINE_WARN_LEAD } = require("../../utils/games.js");

/**
 * @description An open friend chess game with a time limit
 * @param  {[number]} days [days per move]
 * @param  {[object]} changes [attributes to replace]
 */
function friendGame(days, changes) {
	return {
		white_player_id: { S: "a" }, black_player_id: { S: "b" }, state: { S: "OPEN" },
		start_params: { S: JSON.stringify({ days_per_move: days }) }, move_deadline: { N: "1000000" }, ...changes
	};
}

test("a 3-day friend game warns 12 hours before its deadline", () => {
	assert.equal(deadlineWarnAt(friendGame(3)), 1_000_000 - 12 * 3600);
});

test("a 1-day game warns 4 hours before, a 7-day game 24 hours before", () => {
	assert.equal(deadlineWarnAt(friendGame(1)), 1_000_000 - 4 * 3600);
	assert.equal(deadlineWarnAt(friendGame(7)), 1_000_000 - 24 * 3600);
});

test("no warning time without a deadline, for an AI game, a cards game, a pending or a closed game", () => {
	assert.equal(deadlineWarnAt(friendGame(3, { move_deadline: undefined })), null);
	assert.equal(deadlineWarnAt(friendGame(0)), null);
	assert.equal(deadlineWarnAt(friendGame(3, { black_player_id: { S: "CHESS_AI" } })), null);
	assert.equal(deadlineWarnAt(friendGame(3, { mode: { S: "cards" } })), null);
	assert.equal(deadlineWarnAt(friendGame(3, { state: { S: "PENDING" } })), null);
	assert.equal(deadlineWarnAt(friendGame(3, { state: { S: "CLOSED" } })), null);
	assert.equal(deadlineWarnAt(undefined), null);
});

test("the six notify fields are every channel with every event", () => {
	assert.deepEqual(NOTIFY_EVENTS, ["turn", "invite", "deadline"]);
	assert.deepEqual(NOTIFY_FIELDS, ["email_turn", "email_invite", "email_deadline", "push_turn", "push_invite", "push_deadline"]);
	assert.equal(PUSH_MAX_SUBSCRIPTIONS, 5);
	assert.deepEqual(DEADLINE_WARN_LEAD, { 1: 4 * 3600, 3: 12 * 3600, 7: 24 * 3600 });
});
