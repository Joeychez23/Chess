/*
 *  match.test.js  --  data service tests
 *	Matchmaking: POST /games/match, the chess server's matched pair made into an open online timed friend game
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const service = require("../helpers/service.js");
const { call, player, peek, signIn } = service;
const db = require("../../db/index.js");
const fakeDynamo = require("../helpers/fakeDynamo.js");

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => { service.reset(); signIn("alice"); signIn("bob"); });

const BLITZ = { initial: 180, increment: 2 };
const match = (body, options = {}) => call("POST", "/games/match", { body: { players: ["alice", "bob"], time_control: BLITZ, ...body }, ...options });
const stored = (response) => peek("chess_db", response.game_data.game_id);
const lastColors = (alice, bob) => {
	if (alice) { fakeDynamo.poke("user_db", "alice", { last_friend_color: { S: alice } }); }
	if (bob) { fakeDynamo.poke("user_db", "bob", { last_friend_color: { S: bob } }); }
};

test("two free players get an open online timed game", async () => {
	const matched = await match();
	assert.equal(matched.http, 200, matched.message);
	const gameId = matched.game_data.game_id;
	const item = peek("chess_db", gameId);
	assert.equal(item.state.S, "OPEN");
	assert.equal(item.online.BOOL, true);
	assert.equal(Number(item.white_ms.N), BLITZ.initial * 1000);
	assert.equal(item.inviter_id, undefined);
	assert.deepEqual(JSON.parse(item.start_params.S).time_control, BLITZ);
	assert.deepEqual([item.white_player_id.S, item.black_player_id.S].sort(), ["alice", "bob"]);
	for (const name of ["alice", "bob"]) { assert.ok(JSON.parse(peek("user_db", name).open_games.S).includes(gameId), `${name}'s open_games`); }
});

test("a player request is refused", async () => {
	assert.equal((await match({}, { as: player("alice") })).http, 403);
});

test("the same id twice, a bad id or an unknown clock is 400", async () => {
	for (const body of [
		{ players: ["alice", "alice"] }, { players: ["alice", "bad id!"] }, { players: ["alice"] }, { players: "alice" }, { players: undefined },
		{ time_control: { initial: 181, increment: 2 } }, { time_control: undefined }, { time_control: "3+2" },
	]) {
		const refused = await match(body);
		assert.equal(refused.http, 400, JSON.stringify(body));
	}
	assert.equal((await match({ players: ["alice", "nobody"] })).http, 404);
});

test("a blocked pair is 403 with blocked: true", async () => {
	fakeDynamo.poke("user_db", "bob", { friend_lists: { S: JSON.stringify({ friends: [], sent: [], received: [], blocked: ["alice"] }) } });
	const refused = await match();
	assert.equal(refused.http, 403);
	assert.equal(refused.blocked, true);
});

test("a player in a friend game is 409 and named in busy", async () => {
	signIn("carol");
	await db.initializeGame("game1", "bob", "carol", false, { names: { w: "Bob", b: "Carol" }, start_params: { color: "w" } });
	const refused = await match();
	assert.equal(refused.http, 409);
	assert.deepEqual(refused.busy, ["bob"]);
	const both = await match({ players: ["bob", "carol"] });
	assert.deepEqual(both.busy, ["bob", "carol"]);
});

test("each player gets the colour they didn't have last", async () => {
	lastColors("w", "b");
	const matched = await match();
	assert.equal(matched.http, 200, matched.message);
	assert.deepEqual([stored(matched).white_player_id.S, stored(matched).black_player_id.S], ["bob", "alice"]);
	service.reset(); signIn("alice"); signIn("bob");
	lastColors(null, "w");
	const one = await match();
	assert.equal(stored(one).black_player_id.S, "bob"); // ONLY BOB HAS A LAST COLOUR: HE GETS THE OPPOSITE
	service.reset(); signIn("alice"); signIn("bob");
	lastColors("b", null);
	const other = await match();
	assert.equal(stored(other).white_player_id.S, "alice"); // ONLY ALICE HAS ONE: SHE GETS THE OPPOSITE
});

test("the same last colour falls back to either colouring", async () => {
	lastColors("w", "w");
	const matched = await match();
	assert.equal(matched.http, 200, matched.message);
	const white = stored(matched).white_player_id.S;
	assert.ok(["alice", "bob"].includes(white));
	const black = white == "alice" ? "bob" : "alice";
	assert.equal(peek("user_db", white).last_friend_color.S, "w");
	assert.equal(peek("user_db", black).last_friend_color.S, "b");
});

test("a player without a username is named Player", async () => {
	fakeDynamo.poke("user_db", "alice", { username: { S: "alice_u" } });
	const matched = await match();
	const item = peek("chess_db", matched.game_data.game_id);
	const names = { [item.white_player_id.S]: item.white_name?.S, [item.black_player_id.S]: item.black_name?.S };
	assert.deepEqual(names, { alice: "alice_u", bob: "Player" });
});
