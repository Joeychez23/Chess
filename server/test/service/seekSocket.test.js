/*
 *  seekSocket.test.js  --  chess server tests
 *	Play Online Over The Socket (server/socket.js, #86)
 *  Two signed in players who seek the same clock are matched into one online game, a seek dies with its socket
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, listen } = testServer;

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const BLITZ = { initial: 180, increment: 2 };
const seek = (tab, timeControl) => new Promise((resolve) => tab.emit("seek", timeControl, resolve));
const within = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve("nothing"), ms))]);

test("two players seeking the same clock are matched into one online game", async () => {
	const alice = player("alice");
	const bob = player("bob");
	const aliceTab = await listen(alice);
	const bobTab = await listen(bob);
	assert.deepEqual(await seek(aliceTab, BLITZ), { status: 200 });
	assert.deepEqual(await seek(bobTab, BLITZ), { status: 200 });

	const matched = await within(aliceTab.heard("matched"), 3000);
	assert.equal(typeof matched.game_id, "string");
	assert.deepEqual(await within(bobTab.heard("matched"), 3000), matched);

	const game = await call("GET", `/api/chess/game/${matched.game_id}`, { as: alice });
	assert.equal(game.status, 200);
	assert.equal(game.state, "OPEN");
	assert.deepEqual(game.start_params.time_control, BLITZ);
	assert.ok(game.abort_ms > 25000 && game.abort_ms <= 30000, `abort_ms ${game.abort_ms}`);

	const again = await seek(aliceTab, BLITZ); // IN A GAME NOW
	assert.equal(again.status, 409);
	assert.equal(again.game_id, matched.game_id);
});

test("a seek with replace forfeits the open online game, the opponent wins, and the search goes on", async () => {
	const carol = player("carol"); // NOT ALICE & BOB: THE QUEUE WON'T PAIR A PAIR THAT JUST PLAYED
	const carolTab = await listen(carol);
	const daveTab = await listen(player("dave"));
	await seek(carolTab, BLITZ);
	await seek(daveTab, BLITZ);
	const matched = await within(carolTab.heard("matched"), 3000);
	await within(daveTab.heard("matched"), 3000);

	const replaced = await new Promise((resolve) => carolTab.emit("seek", BLITZ, { replace: true }, resolve));
	assert.deepEqual(replaced, { status: 200 });
	const game = await call("GET", `/api/chess/game/${matched.game_id}`, { as: carol });
	assert.equal(game.state, "CLOSED");
	assert.equal(game.reason, "forfeit");
	assert.equal(game.winner, game.opponent_color); // CAROL FORFEITED
});

test("different clocks aren't matched, an unknown clock is refused", async () => {
	const aliceTab = await listen(player("alice"));
	const bobTab = await listen(player("bob"));
	assert.deepEqual(await seek(aliceTab, { initial: 7, increment: 7 }), { status: 400 });
	await seek(aliceTab, BLITZ);
	await seek(bobTab, { initial: 300, increment: 0 });
	assert.equal(await within(aliceTab.heard("matched"), 1500), "nothing");
});

test("a seek dies with its socket", async () => {
	const aliceTab = await listen(player("alice"));
	const bobTab = await listen(player("bob"));
	await seek(aliceTab, BLITZ);
	aliceTab.disconnect();
	await new Promise((resolve) => setTimeout(resolve, 100));
	await seek(bobTab, BLITZ);
	assert.equal(await within(bobTab.heard("matched"), 1500), "nothing");
});

test("a cancelled seek isn't matched", async () => {
	const aliceTab = await listen(player("alice"));
	const bobTab = await listen(player("bob"));
	await seek(aliceTab, BLITZ);
	assert.deepEqual(await new Promise((resolve) => aliceTab.emit("cancel-seek", resolve)), { status: 200 });
	await seek(bobTab, BLITZ);
	assert.equal(await within(bobTab.heard("matched"), 1500), "nothing");
});
