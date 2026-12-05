/*
 *  watchTimeout.test.js  --  chess server tests
 *	A Read That Closes A Game On Time
 *  A spectator's read (refused or not) & a page's read of a game out of time close it, and both players hear "game-over",
 *  as they do when a player's own read closes it (deadline.test.js)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const testServer = require("../helpers/server.js");
const { call, page, player, named, poke, listen } = testServer;

let server;
const sendFile = express.response.sendFile;
before(async () => {
	server = await testServer.start();
	express.response.sendFile = function (file) { return this.status(200).end(path.basename(file)); }; // THE SERVER TESTS DON'T BUILD client/dist
});
after(() => { express.response.sendFile = sendFile; testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const body = async (...args) => { const { http, retry_after, ...rest } = await call(...args); return { http, ...rest }; };
const watch = (who, gameId) => body("GET", `/api/chess/game/${gameId}/watch`, { as: who });
const runOut = (gameId) => poke("chess_db", gameId, { move_deadline: { N: String(Math.floor(Date.now() / 1000) - 1) } });
// A tab that never hears the event fails in 2 seconds instead of hanging the run
const heardSoon = (tab, event) => Promise.race([tab.heard(event), new Promise((resolve, reject) => setTimeout(() => reject(new Error(`no ${event} in 2 seconds`)), 2000).unref())]);

/**
 * @description Alice (white) invites Bob with a day per move, Bob accepts, both boards are open on the game
 * @param  {[object]} extra [more invite fields ({ spectators: 0 })]
 * @return {[object]} game [{ gameId, alice, bob, aliceTab, bobTab }]
 */
async function friendGame(extra = {}) {
	const alice = player("alice");
	const bob = player("bob");
	await named(alice);
	const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w", days_per_move: 1, ...extra } });
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} })).status, 200);
	const aliceTab = await listen(alice, invite.game_id);
	const bobTab = await listen(bob, invite.game_id);
	return { gameId: invite.game_id, alice, bob, aliceTab, bobTab };
}

async function bothHearTimeout({ aliceTab, bobTab }) {
	assert.equal((await heardSoon(aliceTab, "game-over")).reason, "timeout");
	assert.equal((await heardSoon(bobTab, "game-over")).reason, "timeout");
	aliceTab.disconnect();
	bobTab.disconnect();
}

describe("a read that closes a game on time", () => {
	test("a spectator's refused read of a game it closed on time tells both players", async () => {
		const game = await friendGame({ spectators: 0 });
		runOut(game.gameId);
		const seen = await watch(player("carol"), game.gameId);
		assert.deepEqual(seen, { http: 403, status: 403, message: "This game can't be watched" }); // NOTHING ELSE REACHES THE BROWSER
		await bothHearTimeout(game);
	});

	test("a spectator's socket watch of a game it closed on time tells both players", async () => {
		const game = await friendGame({ spectators: 0 });
		const carolTab = await listen(player("carol"));
		runOut(game.gameId);
		assert.equal((await carolTab.watch(game.gameId)).status, 403);
		await bothHearTimeout(game);
		carolTab.disconnect();
	});

	test("opening /watch/:gameId on a game out of time tells both players", async () => {
		const game = await friendGame();
		runOut(game.gameId);
		await page(`/watch/${game.gameId}`, { as: player("carol") });
		await bothHearTimeout(game);
	});

	test("opening /play/:gameId or /replay/:gameId on a game out of time tells both players", async () => {
		const played = await friendGame();
		runOut(played.gameId);
		await page(`/play/${played.gameId}`, { as: played.bob });
		await bothHearTimeout(played);

		testServer.reset();
		const replayed = await friendGame();
		runOut(replayed.gameId);
		await page(`/replay/${replayed.gameId}`, { as: replayed.bob });
		await bothHearTimeout(replayed);
	});
});
