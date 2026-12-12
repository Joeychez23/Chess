/*
 *  games.js  --  data service tests
 *	Game Helpers
 *  The games, lists & checks the route tests share: a friend game made straight in the tables, a player's game list,
 *  a request that must be refused & change nothing, and Date.now mocked for the timed-game tests
 *
 */

const assert = require("node:assert/strict");
const { call, peek, signIn } = require("./service.js");
const db = require("../../db/index.js");

const BLITZ = { initial: 180, increment: 2 }; // 3+2

/**
 * @description A friend game made straight in the tables (white invited black), white to move
 * @param  {[object]} options [{ pending: an invite not yet accepted, names: { w, b } (default the ids), params: more start_params }]
 * @return {[object]} result [initializeGame's { status, game_data }]
 */
const friendGame = (gameId, white = "alice", black = "bob", { pending, names = { w: white, b: black }, params } = {}) =>
	db.initializeGame(gameId, white, black, false, { names, pending, start_params: { color: "w", ...params }, inviter_id: white });

/**
 * @description One of a player's stored game lists
 * @param  {[string]} name ["open_games", "requested_games" or "closed_games"]
 * @return {[array]} list [empty when they have no row]
 */
const list = (userId, name) => JSON.parse(peek("user_db", userId)?.[name]?.S || "[]");

/**
 * @description Makes a request that must be refused & checks the items named didn't change (or weren't made)
 * @param  {[array]} items [[table, key], ...]
 * @return {[object]} response
 */
async function refused(items, method, path, options, http) {
	if (options?.as) { signIn(options.as.id); } // THE LOGIN THAT MADE THEIR ROW CAME BEFORE, ONLY THIS REQUEST MUST CHANGE NOTHING
	const before = items.map(([table, key]) => peek(table, key));
	const response = await call(method, path, options);
	assert.equal(response.http, http, response.message);
	assert.deepEqual(items.map(([table, key]) => peek(table, key)), before, "a stored item changed");
	return response;
}

/**
 * @description Mocks Date.now for one test, from the real time now: at(ms) moves the clock to that many ms past the start
 * @return {[object]} clock [{ T: the start, at(offset) }]
 */
function mockTime(t) {
	const T = Date.now();
	let now = T;
	t.mock.method(Date, "now", () => now);
	return { T, at: (offset) => { now = T + offset; } };
}

module.exports = { BLITZ, friendGame, list, refused, mockTime };
