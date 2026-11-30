/*
 *  watchSocket.test.js  --  chess server tests
 *	Spectating over Socket.IO (server/socket.js watch-game, #104)
 *  A spectator's tab joins the game's watch room ("watch:<game_id>") & hears its events without the players' ids, every game that can't be
 *  watched is refused, a spectator never looks like a player coming or going, everyone hears how many are watching, and a tab is in one game at a time
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, named, listen, poke } = testServer;

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); }); // CLOSES THE LAST TEST'S TABS TOO
beforeEach(() => testServer.reset());

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const move = (who, gameId, from, to) => call("PUT", `/api/chess/game/${gameId}`, { as: who, body: { move: [from, to] } });

/**
 * @description One player invites another (the inviter plays white), the other accepts
 * @param  {[string]} white [the inviter's name, e.g. "alice"]
 * @param  {[string]} black [e.g. "bob"]
 * @param  {[object]} extra [more invite fields ({ spectators: 0 })]
 * @return {[object]} game [{ gameId, white, black }, players from player()]
 */
async function friendGame(white = "alice", black = "bob", extra = {}) {
	const [w, b] = [player(white), player(black)];
	await named(w);
	const invite = await call("POST", "/api/chess/invite", { as: w, body: { opponent_username: await named(b), start_color: "w", ...extra } });
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: b, body: {} })).status, 200);
	return { gameId: invite.game_id, white: w, black: b };
}

/**
 * @description Resolves once the tab's latest "watchers" event for the game says count, fails after a second
 */
async function counted(tab, gameId, count) {
	for (let i = 0; i < 100; i++) {
		const last = tab.events.filter(({ event, data }) => event == "watchers" && data.game_id == gameId).pop();
		if (last?.data.count === count) { return; }
		await wait(10);
	}
	assert.fail(`the count never became ${count}: ${JSON.stringify(tab.events.filter(({ event }) => event == "watchers"))}`);
}

const presence = (tab) => tab.events.filter(({ event }) => event == "player-left" || event == "player-back");

describe("watch-game", () => {
	test("a spectator joins the room and hears the moves", async () => {
		const { gameId, white } = await friendGame();
		const carol = await listen(player("carol"));
		const joined = await carol.watch(gameId);
		assert.equal(joined.status, 200);
		assert.equal(joined.state, "OPEN");
		assert.equal(joined.watchers, 1);
		assert.equal((await move(white, gameId, "e2", "e4")).status, 200);
		assert.equal((await carol.heard("move")).game_id, gameId);
	});

	test("a spectator's events carry no player id", async () => {
		const { gameId, white, black } = await friendGame();
		await listen(white, gameId);
		const bobs = await listen(black, gameId);
		const carol = await listen(player("carol"));
		await carol.watch(gameId);
		await move(white, gameId, "e2", "e4");
		const seen = await carol.heard("move");
		assert.equal(seen.game_id, gameId);
		assert.ok(!("player_id" in seen));
		assert.equal((await bobs.heard("move")).player_id, "alice");
	});

	test("a timeout's game-over reaches spectators", async () => {
		const { gameId, white } = await friendGame("alice", "bob", { days_per_move: 1 });
		const carol = await listen(player("carol"));
		await carol.watch(gameId);
		poke("chess_db", gameId, { move_deadline: { N: String(Math.floor(Date.now() / 1000) - 1) } });
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: white })).state, "CLOSED");
		const over = await carol.heard("game-over");
		assert.deepEqual(over, { game_id: gameId, winner: "b", reason: over.reason });
	});

	test("a game that can't be watched is refused", async () => {
		const { gameId: offId, white } = await friendGame("alice", "bob", { spectators: 0 });
		const ai = await call("POST", "/api/chess/game", { as: white, body: { start_color: "w", ai_level: 3 } });
		const carol = await listen(player("carol"));
		assert.equal((await carol.watch(offId)).status, 403);
		assert.equal((await carol.watch(ai.game_id)).status, 403);
		assert.equal((await carol.watch("no-such-game")).status, 404);
		assert.equal((await carol.watch(42)).status, 400);
	});

	test("a player of the game is told to play it", async () => {
		const { gameId, white } = await friendGame();
		const answer = await (await listen(white)).watch(gameId);
		assert.deepEqual(answer, { status: 409, message: "You're playing this game" });
	});

	test("a spectator coming and going never looks like a player", async () => {
		const { gameId, white, black } = await friendGame();
		const alices = await listen(white, gameId);
		const bobs = await listen(black, gameId);
		const before = [presence(alices).length, presence(bobs).length]; // ALICE HEARD BOB JOIN
		const carol = await listen(player("carol"));
		await carol.watch(gameId);
		carol.disconnect();
		await wait(100);
		assert.deepEqual([presence(alices).length, presence(bobs).length], before);
	});

	test("everyone in the room hears the count", async () => {
		const { gameId, white } = await friendGame();
		const alices = await listen(white, gameId);
		const carol = player("carol");
		const carols = [await listen(carol), await listen(carol)];
		await carols[0].watch(gameId);
		await counted(alices, gameId, 1);
		assert.equal((await carols[1].watch(gameId)).watchers, 1);
		const daves = await listen(player("dave"));
		await daves.watch(gameId);
		await counted(alices, gameId, 2);
		await counted(carols[0], gameId, 2);
		carols.forEach((tab) => tab.disconnect());
		await counted(alices, gameId, 1);
		await counted(daves, gameId, 1);
	});

	test("a player joining late gets the count", async () => {
		const { gameId, black } = await friendGame();
		await (await listen(player("carol"))).watch(gameId);
		const bobs = await listen(black);
		assert.equal((await bobs.join(gameId)).watchers, 1);
	});

	test("a spectator who then joins their own game stops counting", async () => {
		const first = await friendGame("alice", "bob");
		const second = await friendGame("carol", "dave");
		const alices = await listen(first.white, first.gameId);
		const daves = await listen(second.black, second.gameId);
		const carols = await listen(second.white);
		await carols.watch(first.gameId);
		await counted(alices, first.gameId, 1);
		assert.equal((await carols.join(second.gameId)).status, 200);
		await counted(alices, first.gameId, 0);
		carols.disconnect();
		assert.equal((await daves.heard("player-left")).game_id, second.gameId);
	});

	test("a player who goes to watch another game leaves their own", async () => {
		const first = await friendGame("alice", "bob");
		const second = await friendGame("carol", "dave");
		const alices = await listen(first.white, first.gameId);
		const bobs = await listen(first.black, first.gameId);
		assert.equal((await alices.watch(second.gameId)).status, 200);
		assert.equal((await bobs.heard("player-left")).player_id, "alice");
		await move(first.black, first.gameId, "e2", "e4").catch(() => null);
		await move(second.white, second.gameId, "e2", "e4");
		assert.equal((await alices.heard("move")).game_id, second.gameId);
		assert.ok(!alices.events.some(({ event, data }) => event == "move" && data.game_id == first.gameId));
	});

	test("watch-game shares the join limit", async () => {
		const { gameId } = await friendGame();
		const carol = await listen(player("carol"));
		const answers = [];
		for (let i = 0; i < 6; i++) { answers.push((await carol.watch(gameId)).status); }
		assert.deepEqual(answers, [200, 200, 200, 200, 200, 429]);
	});
});
