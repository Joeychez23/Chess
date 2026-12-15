/*
 *  seekSocket.test.js  --  chess server tests
 *	Play Online Over The Socket (server/socket.js, #86)
 *  Two signed in players who seek the same clock are matched into one online game, a seek dies with its socket, a match
 *  with no answer is read back, and a player who let a matched game abort waits before the next seek.
 *  A seek shares the join limit, a match arms the abort timer & redraws both Homes, a seek's read tells both players of a game it
 *  closed on time, and a match whose player dropped just before its answer still stands (issue 579)
 *
 */

require("../helpers/env.js");
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, listen, peek, poke, dataServiceWillStall, dataServiceWillAnswer, dataServiceWillHandle } = testServer;
const { sleep, raceTimeout } = require("../helpers/testKit.js");
const { move, load } = require("../helpers/games.js");
const { timeouts } = require("../../dataClient.js");
const socket = require("../../socket.js");
const { timers } = require("../../utils/clockTimers.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const BLITZ = { initial: 180, increment: 2 };
const seek = (tab, timeControl) => new Promise((resolve) => tab.emit("seek", timeControl, resolve));
const within = (promise, ms) => raceTimeout(promise, ms, () => "nothing");
const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const disarm = (gameId) => { clearTimeout(timers.get(gameId)?.timer); timers.delete(gameId); }; // A MATCH'S ABORT TIMER, SO IT DOESN'T FIRE AFTER THE TEST

/**
 * @description Runs fn with writes that time out after 300 ms, so a stalled match is unanswered quickly
 */
async function withShortWrites(fn) {
	const saved = timeouts.POST;
	timeouts.POST = 300;
	try { return await fn(); } finally { timeouts.POST = saved; }
}

/**
 * @description Two new players matched into an online game. Each test uses its own names: the queue won't pair a pair that just played
 * @return {[object]} [{ gameId, white, black, whiteTab, blackTab }]
 */
async function matchedPair(nameA, nameB) {
	const players = { [nameA]: player(nameA), [nameB]: player(nameB) };
	const tabs = { [nameA]: await listen(players[nameA]), [nameB]: await listen(players[nameB]) };
	await seek(tabs[nameA], BLITZ);
	await seek(tabs[nameB], BLITZ);
	const { game_id: gameId } = await within(tabs[nameA].heard("matched"), 3000);
	await within(tabs[nameB].heard("matched"), 3000);
	const whiteId = peek("chess_db", gameId).white_player_id.S;
	const [whiteName, blackName] = whiteId == players[nameA].id ? [nameA, nameB] : [nameB, nameA];
	return { gameId, white: players[whiteName], black: players[blackName], whiteTab: tabs[whiteName], blackTab: tabs[blackName] };
}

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
	await sleep(100);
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

test("a match whose answer never comes is read back and both players hear matched", async () => {
	const erinTab = await listen(player("erin"));
	const frankTab = await listen(player("frank"));
	await withShortWrites(async () => {
		dataServiceWillStall("/games/match"); // THE DATA SERVICE MAKES THE GAME, ITS ANSWER NEVER COMES
		await seek(erinTab, BLITZ);
		await seek(frankTab, BLITZ);
		const matched = await within(erinTab.heard("matched"), 5000);
		assert.equal(typeof matched.game_id, "string");
		assert.deepEqual(await within(frankTab.heard("matched"), 3000), matched);
	});
});

test("a match read-back that fails ends both seeks with error and redraws both homes", async () => {
	const ginaTab = await listen(player("gina"));
	const hankTab = await listen(player("hank"));
	await withShortWrites(async () => {
		dataServiceWillStall("/games/match");
		await seek(ginaTab, BLITZ);
		await seek(hankTab, BLITZ);
		dataServiceWillAnswer("/users/me", 500, "Save failed"); // THE READ-BACK OF THE PAIR'S GAME
		for (const tab of [ginaTab, hankTab]) {
			assert.deepEqual(await within(tab.heard("seek-ended"), 5000), { reason: "error" });
			assert.deepEqual(await within(tab.heard("games"), 3000), {});
		}
		assert.equal(ginaTab.events.some((seen) => seen.event == "matched"), false);
	});
});

test("a player who let a matched game abort waits before the next seek, the other side does not", async () => {
	const { gameId, white, whiteTab, blackTab } = await matchedPair("ivan", "judy");
	poke("chess_db", gameId, { abort_at: { N: String(Date.now() - 1000) } }); // NOBODY MOVED IN TIME
	const read = await load(gameId, white);
	assert.deepEqual([read.state, read.reason], ["CLOSED", "abort"]);
	const waited = await seek(whiteTab, BLITZ);
	assert.equal(waited.status, 429);
	assert.ok(waited.wait_ms > 25000 && waited.wait_ms <= 30000, `wait_ms ${waited.wait_ms}`);
	assert.deepEqual(await seek(blackTab, BLITZ), { status: 200 });
	await new Promise((resolve) => blackTab.emit("cancel-seek", resolve));
});

test("a matched game past both first moves clears the wait", async () => {
	const { gameId, white, black, whiteTab } = await matchedPair("kim", "leo");
	// AN EARLIER MATCHED GAME WHITE LET ABORT
	socket.tellTimeout({ game_id: "earlier", state: "CLOSED", reason: "abort", winner: null, game_board: START_FEN, white_player_id: white.id, black_player_id: "someone" });
	assert.equal((await seek(whiteTab, BLITZ)).status, 429);
	assert.equal((await move(gameId, white, "e2", "e4")).http, 200);
	assert.equal((await seek(whiteTab, BLITZ)).status, 429); // BLACK CAN STILL LET IT ABORT
	assert.equal((await move(gameId, black, "e7", "e5")).http, 200);
	assert.equal((await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: white })).http, 200);
	assert.deepEqual(await seek(whiteTab, BLITZ), { status: 200 });
	await new Promise((resolve) => whiteTab.emit("cancel-seek", resolve));
});

test("a seek shares the join limit: past its burst of 5 it answers 429", async () => {
	const tab = await listen(player("mia"));
	for (let i = 0; i < 5; i++) { await tab.join("no-such-game"); }
	assert.deepEqual(await seek(tab, BLITZ), { status: 429 });
});

test("a match arms the game's abort timer and redraws both players' Homes", async () => {
	const { gameId, whiteTab, blackTab } = await matchedPair("nia", "omar");
	assert.ok(timers.has(gameId), "the abort timer is armed");
	disarm(gameId);
	for (const tab of [whiteTab, blackTab]) { assert.deepEqual(await within(tab.heard("games"), 1000), { game_id: gameId }); }
});

test("a seek whose read closes a game on time tells both of its players", async () => {
	const rosaTab = await listen(player("rosa"));
	const tomTab = await listen(player("tom"));
	const late = { game_id: "late", state: "CLOSED", winner: "w", reason: "timeout", game_board: START_FEN, white_player_id: "tom", black_player_id: "rosa" };
	dataServiceWillHandle(/^\/users\/me/, async (url, options, pass) => { // THE SEEK'S READ OF ROSA'S GAMES CLOSED ONE ON TIME
		const answer = await (await pass()).json();
		answer.user_data.timed_out_games = [late];
		return Response.json(answer);
	});
	assert.deepEqual(await seek(rosaTab, BLITZ), { status: 200 });
	for (const tab of [rosaTab, tomTab]) { assert.deepEqual(await within(tab.heard("games"), 1000), { game_id: "late" }); }
	await new Promise((resolve) => rosaTab.emit("cancel-seek", resolve));
});

test("a match whose player's socket drops just before its answer still makes the game", async () => {
	const rita = player("rita");
	const ritaTab = await listen(rita);
	const samTab = await listen(player("sam"));
	dataServiceWillHandle(/^\/games\/match$/, async (url, options, pass) => {
		const answer = await pass(); // THE GAME IS SAVED
		ritaTab.disconnect();
		await sleep(100); // THE SERVER SEES THE DISCONNECT BEFORE THE ANSWER
		return answer;
	});
	await seek(ritaTab, BLITZ);
	await seek(samTab, BLITZ);
	const { game_id: gameId } = await within(samTab.heard("matched"), 3000);
	assert.equal(peek("chess_db", gameId).state.S, "OPEN");
	assert.ok(JSON.parse(peek("user_db", rita.id).open_games.S).includes(gameId), "it's rita's open game too");
	assert.equal(ritaTab.events.some((seen) => seen.event === "matched"), false);
	disarm(gameId);
});
