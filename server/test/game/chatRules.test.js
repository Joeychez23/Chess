/*
 *  chatRules.test.js  --  chess server tests
 *	Which games have chat, and the chat limits both services share (utils/games.js)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chatAllowed, CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, QUICK_MESSAGES, REPORT_REASONS } = require("../../utils/games.js");

const friend = { white_player_id: { S: "a" }, black_player_id: { S: "b" }, state: { S: "OPEN" } };

test("chat is for open and finished friend chess games", () => {
	assert.equal(chatAllowed(friend), true);
	assert.equal(chatAllowed({ ...friend, state: { S: "CLOSED" } }), true);
	assert.equal(chatAllowed({ ...friend, state: { S: "PENDING" } }), false);
	assert.equal(chatAllowed({ ...friend, black_player_id: { S: "CHESS_AI" } }), false);
	assert.equal(chatAllowed({ ...friend, mode: { S: "cards" } }), false);
	assert.equal(chatAllowed(undefined), false);
});

test("the chat limits", () => {
	assert.deepEqual([CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES], [200, 200]);
	assert.deepEqual(QUICK_MESSAGES, ["Good luck", "Good game", "Nice move", "Thanks"]);
	assert.deepEqual(REPORT_REASONS, ["abuse", "spam", "cheating", "other"]);
});
