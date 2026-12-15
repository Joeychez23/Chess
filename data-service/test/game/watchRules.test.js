/*
 *  watchRules.test.js  --  data service tests
 *	Which games can be watched (utils/games.js watchable) & the spectators start setting
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { watchable, newStartParams, startParams, WATCH_AFTER_END } = require("../../utils/games.js");

/** A friend chess game item, with anything changed */
function friendGameItem(changes = {}) {
	return {
		game_id: { S: "g1" },
		state: { S: "OPEN" },
		white_player_id: { S: "alice" },
		black_player_id: { S: "bob" },
		start_params: { S: JSON.stringify({ color: "w" }) },
		...changes,
	};
}

describe("which games can be watched", () => {
	test("a friend chess game that is going can be watched, whatever the clock says", () => {
		assert.equal(watchable(friendGameItem()), true);
		assert.equal(watchable(friendGameItem({ ended_at: { N: "0" } }), 10 ** 15), true); // AN OPEN GAME NEVER LOOKS AT ended_at
		const old = friendGameItem();
		delete old.state; // Games from before state are open
		assert.equal(watchable(old), true);
	});

	test("a finished game can be watched for 10 minutes after it ends, then never", () => {
		const now = 1_000_000_000_000;
		const endedAgo = (seconds) => friendGameItem({ state: { S: "CLOSED" }, ended_at: { N: `${now / 1000 - seconds}` } });
		assert.equal(watchable(endedAgo(9 * 60), now), true);
		assert.equal(watchable(endedAgo(10 * 60), now), true);
		assert.equal(watchable(endedAgo(10 * 60 + 1), now), false);
		assert.equal(WATCH_AFTER_END, 10 * 60);
	});

	test("a finished game with no end time can't be watched", () => {
		assert.equal(watchable(friendGameItem({ state: { S: "CLOSED" } }), 1_000_000_000_000), false);
	});

	test("an AI game, a card game, an invite and a game with spectators off can't", () => {
		assert.equal(watchable(friendGameItem({ black_player_id: { S: "CHESS_AI" } })), false);
		assert.equal(watchable(friendGameItem({ mode: { S: "cards" } })), false);
		assert.equal(watchable(friendGameItem({ state: { S: "PENDING" } })), false);
		assert.equal(watchable(friendGameItem({ start_params: { S: '{"color":"w","spectators":0}' } })), false);
	});
});

describe("the spectators start setting", () => {
	test("spectators is only saved when it's off", () => {
		assert.deepEqual(newStartParams("w", false, 3, undefined, 0), { color: "w", spectators: 0 });
		assert.deepEqual(newStartParams("w", false, 3, undefined, 1), { color: "w" });
		assert.deepEqual(newStartParams("w", false, 3, undefined, undefined), { color: "w" });
	});

	test("a game's saved settings keep spectators off", () => {
		assert.equal(startParams({ start_params: { S: '{"color":"w","spectators":0}' } }).spectators, 0);
	});
});

test("start_params saved as JSON null reads as the defaults, it doesn't throw", () => {
	const item = friendGameItem({ start_params: { S: "null" } });
	assert.deepEqual(startParams(item), startParams(friendGameItem({ start_params: undefined })));
	assert.equal(watchable(item), true);
});
