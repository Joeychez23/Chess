/*
 *  clockLag.test.js  --  chess server tests
 *	Lag on the socket (#128)
 *  A player's socket in a timed game is pinged ("rtt") on join & every LAG_EVERY ms. playerLag is their smallest round trip in that game's
 *  room, capped at LAG_CAP_MS, & moveGame sends it with the move so the data service gives it back on the clock
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { playerLag } = require("../../socket.js");
const { call, player, named, listen, dataServiceWillWait } = testServer;
const { Server } = require("socket.io");

const BLITZ = { initial: 180, increment: 2 };

let server;
let io; // THE SERVER'S Socket.IO, CAUGHT WHEN start() ATTACHES IT, SO A TEST CAN SET A SERVER SOCKET'S rttMs
const attach = Server.prototype.attach;
Server.prototype.attach = function (...args) { io = this; return attach.apply(this, args); };
before(async () => { server = await testServer.start(); Server.prototype.attach = attach; });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pings = (tab) => tab.events.filter(({ event }) => event == "rtt").map(({ data }) => data); // NO DATA: onAny'S FIRST ARGUMENT IS THE ACK
async function nextPing(tab, count) { // WAITS FOR THE count-TH PING, 1 SECOND AT MOST
	for (let waited = 0; pings(tab).length < count; waited += 5) {
		if (waited >= 1000) { throw new Error(`no ping ${count}`); }
		await wait(5);
	}
	return pings(tab)[count - 1];
}
const lagTimers = new Set(); // THE LAG_EVERY (10 s) INTERVALS STILL SET
const { setInterval: realSetInterval, clearInterval: realClearInterval } = globalThis;
globalThis.setInterval = (fn, ms, ...args) => { const timer = realSetInterval(fn, ms, ...args); if (ms == 10000) { lagTimers.add(timer); } return timer; };
globalThis.clearInterval = (timer) => { lagTimers.delete(timer); return realClearInterval(timer); };
async function answer(tab, afterMs, count = 1) { // ANSWERS THE count-TH PING afterMs LATER, THEN LETS THE SERVER READ IT
	const ack = await nextPing(tab, count);
	await wait(afterMs);
	ack();
	await wait(30);
}

/**
 * @description Alice (white) invites Bob, Bob accepts
 * @param  {[object]} body [extra invite fields, time_control]
 * @return {[object]} game [{ gameId, alice, bob }]
 */
async function friendGame(alice, bob, body = { time_control: BLITZ }) {
	await named(alice);
	const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w", ...body } });
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} })).status, 200);
	return invite.game_id;
}

test("playerLag is 0 before anything is measured", async () => {
	const alice = player("alice");
	const gameId = await friendGame(alice, player("bob"));
	assert.equal(playerLag(gameId, alice.user.user_id.split("auth0|")[1]), 0); // NO SOCKET
	await listen(alice, gameId); // PINGED, NOT ANSWERED YET
	assert.equal(playerLag(gameId, alice.user.user_id.split("auth0|")[1]), 0);
});

test("playerLag is the player's smallest round trip in that game's room, capped at 500", async () => {
	const alice = player("alice");
	const aliceId = alice.user.user_id.split("auth0|")[1];
	const gameId = await friendGame(alice, player("bob"));
	const slow = await listen(alice, gameId);
	const fast = await listen(alice, gameId);
	await Promise.all([answer(slow, 300), answer(fast, 80)]);
	const lag = playerLag(gameId, aliceId);
	assert.ok(lag >= 80 && lag < 300, `lag ${lag}`);
	assert.ok(Number.isInteger(lag));
	fast.disconnect();
	await wait(30);
	assert.ok(playerLag(gameId, aliceId) >= 300);

	const carol = player("carol");
	const carolGame = await friendGame(carol, player("dave"));
	await answer(await listen(carol, carolGame), 900);
	assert.equal(playerLag(carolGame, carol.user.user_id.split("auth0|")[1]), 500);
});

test("another game's socket and the opponent's socket don't count", async () => {
	const alice = player("alice");
	const bob = player("bob");
	const aliceId = alice.user.user_id.split("auth0|")[1];
	const first = await friendGame(alice, bob);
	const alices = await listen(alice, first);
	const bobs = await listen(bob, first);
	await Promise.all([answer(alices, 150), answer(bobs, 0)]);
	assert.equal((await call("POST", `/api/chess/game/${first}/forfeit`, { as: bob })).status, 200); // ONE OPEN FRIEND GAME AT A TIME; THE TABS STAY IN first'S ROOM
	const second = await friendGame(alice, player("dave"));
	await answer(await listen(alice, second), 0);
	assert.ok(playerLag(first, aliceId) >= 150);
	assert.ok(playerLag(first, bob.user.user_id.split("auth0|")[1]) < 150);
});

test("a ping that isn't answered keeps the last measurement", async () => {
	const alice = player("alice");
	const aliceId = alice.user.user_id.split("auth0|")[1];
	const gameId = await friendGame(alice, player("bob"));
	const tab = await listen(alice, gameId);
	await answer(tab, 100);
	const measured = playerLag(gameId, aliceId);
	assert.ok(measured >= 100);
	assert.equal((await tab.join(gameId)).status, 200); // JOINING AGAIN PINGS AT ONCE
	await nextPing(tab, 2); // NEVER ANSWERED
	await wait(2100); // PAST THE PING'S TIMEOUT
	assert.equal(playerLag(gameId, aliceId), measured);
});

test("an untimed game's socket is never pinged", async () => {
	const alice = player("alice");
	const gameId = await friendGame(alice, player("bob"), {});
	const tab = await listen(alice, gameId);
	await wait(50);
	assert.deepEqual(pings(tab), []);
});

test("moveGame sends the mover's lag with the move", async () => {
	const alice = player("alice");
	const gameId = await friendGame(alice, player("bob"));
	await answer(await listen(alice, gameId), 120);
	const bodies = [];
	const fetch = globalThis.fetch;
	globalThis.fetch = (url, options) => { if (String(url).endsWith("/move")) { bodies.push(JSON.parse(options.body)); } return fetch(url, options); };
	try {
		assert.equal((await call("PUT", `/api/chess/game/${gameId}`, { as: alice, body: { move: ["e2", "e4"] } })).status, 200);
	} finally { globalThis.fetch = fetch; }
	assert.equal(bodies.length, 1);
	assert.ok(bodies[0].lag_ms >= 120 && bodies[0].lag_ms <= 500, `lag_ms ${bodies[0].lag_ms}`);
});

test("playerLag is a whole number from 0 to 500 whatever the socket holds, 0 for anything that isn't a finite number", async () => {
	const alice = player("alice");
	const aliceId = alice.user.user_id.split("auth0|")[1];
	const gameId = await friendGame(alice, player("bob"));
	await listen(alice, gameId);
	const [socketId] = io.sockets.adapter.rooms.get(`game:${gameId}`);
	const socket = io.sockets.sockets.get(socketId);
	const cases = [[-5, 0], [-0.4, 0], [0.5, 1], [120.4, 120], [1e9, 500], [NaN, 0], ["120", 0], [Infinity, 0], [null, 0], [undefined, 0], [0, 0]];
	for (const [rttMs, lag] of cases) {
		socket.data.rttMs = rttMs;
		assert.equal(playerLag(gameId, aliceId), lag, `rttMs ${String(rttMs)}`);
	}
});

test("a finished timed game is never pinged", async () => {
	const alice = player("alice");
	const bob = player("bob");
	const gameId = await friendGame(alice, bob);
	assert.equal((await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: bob })).status, 200);
	const tab = await listen(alice, gameId);
	await wait(50);
	assert.deepEqual(pings(tab), []);
	assert.equal(lagTimers.size, 0);
});

test("leaving the game's room or disconnecting stops the pings", async () => {
	const alice = player("alice");
	const bob = player("bob");
	const timed = await friendGame(alice, bob);
	const tab = await listen(alice, timed);
	assert.equal(lagTimers.size, 1);
	tab.disconnect();
	await wait(30);
	assert.equal(lagTimers.size, 0);

	const moving = await listen(alice, timed);
	assert.equal(lagTimers.size, 1);
	assert.equal((await call("POST", `/api/chess/game/${timed}/forfeit`, { as: bob })).status, 200);
	const untimed = await friendGame(alice, player("dave"), {});
	assert.equal((await moving.join(untimed)).status, 200); // leaveGames TAKES IT OUT OF THE TIMED GAME'S ROOM
	assert.equal(lagTimers.size, 0);
});

test("a tab that closes while join-game is still reading the game is never pinged", async () => {
	const alice = player("alice");
	const gameId = await friendGame(alice, player("bob"));
	const tab = await listen(alice);
	const hold = dataServiceWillWait(`/games/${gameId}`);
	tab.emit("join-game", gameId, () => {});
	await hold.reached;
	tab.disconnect();
	await wait(30); // THE SERVER HAS RUN ITS disconnect HANDLER
	hold.release();
	await wait(50); // join-game HAS FINISHED
	assert.equal(lagTimers.size, 0);
});
