/*
 *  profile.test.js  --  chess server tests
 *	Profiles & the leaderboard (#112, #113, #114, #69)
 *  Real requests through the routes & the data service: a profile's record, recent games & rating history with names only, who can replay a game,
 *  names nobody holds, the leaderboard's rows, and the two pages (/u/:username, /leaderboard) for signed in & signed out players
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const testServer = require("../helpers/server.js");
const { call, page, player, named, poke, engineWillPlay } = testServer;

let server;
let sentPage; // THE PAGE A ROUTE SENT, THE SERVER TESTS DON'T BUILD client/dist
const sendFile = express.response.sendFile;
before(async () => {
	server = await testServer.start();
	express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
});
after(() => { express.response.sendFile = sendFile; testServer.reset(); server.close(); });
beforeEach(() => { testServer.reset(); sentPage = null; });

const profile = async (who, username) => {
	const { retry_after, ...body } = await call("GET", `/api/user/profile/${username}`, { as: who });
	return body;
};

/**
 * @description Alice invites Bob (Alice plays white), Bob accepts, one move each, then Bob forfeits: a rated friend game Alice won
 * @return {[object]} game [{ gameId, alice, bob }, both have a username ("Alice", "Bob")]
 */
async function aliceBeatsBob() {
	const alice = player("alice");
	const bob = player("bob");
	await named(alice);
	const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob), start_color: "w" } });
	await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
	assert.equal((await call("PUT", `/api/chess/game/${invite.game_id}`, { as: alice, body: { move: ["e2", "e4"] } })).status, 200);
	assert.equal((await call("PUT", `/api/chess/game/${invite.game_id}`, { as: bob, body: { move: ["e7", "e5"] } })).status, 200);
	assert.equal((await call("POST", `/api/chess/game/${invite.game_id}/forfeit`, { as: bob })).state, "CLOSED");
	return { gameId: invite.game_id, alice, bob };
}

/* ---------------------------------------------------------------- */
// Profile
/* ---------------------------------------------------------------- */

describe("a profile", () => {
	test("shows the record, the game and the rating history of a finished friend game", async () => {
		const { gameId, alice } = await aliceBeatsBob();
		const bobs = await profile(alice, "Bob");
		assert.equal(bobs.http, 200);
		assert.equal(bobs.username, "Bob");
		assert.deepEqual(bobs.record, { friend: { wins: 0, losses: 1, draws: 0 }, ai: { wins: 0, losses: 0, draws: 0 } });
		assert.deepEqual(bobs.rating, { rating: 1480, provisional: true, rated_games: 1 });
		assert.deepEqual(bobs.rating_history.map((point) => point.rating), [1500, 1480]);
		assert.equal(bobs.recent_games.length, 1);
		const game = bobs.recent_games[0];
		assert.deepEqual(game, { game_id: gameId, mode: "chess", ai: false, ai_level: game.ai_level, opponent_name: "Alice", player_color: "b", winner: "w", reason: "forfeit", can_replay: true, can_open: false });
		assert.deepEqual((await profile(alice, "Alice")).record.friend, { wins: 1, losses: 0, draws: 0 });
	});

	test("never carries an id or an email", async () => {
		const { alice } = await aliceBeatsBob();
		const { http, ...body } = await profile(alice, "Bob");
		assert.deepEqual(Object.keys(body).sort(), ["blocked", "is_me", "puzzle_rating", "rating", "rating_history", "recent_games", "record", "status", "username", "watch_game_id"]);
		assert.deepEqual(Object.keys(body.recent_games[0]).sort(), ["ai", "ai_level", "can_open", "can_replay", "game_id", "mode", "opponent_name", "player_color", "reason", "winner"]);
		const sent = JSON.stringify(body);
		for (const secret of ["bob@test", "alice@test", "auth0|", "player_id", '"bob"', '"alice"']) { assert.ok(!sent.includes(secret), `the profile says ${secret}`); }
	});

	test("capitals in the name don't matter, a name no one could hold is a 404", async () => {
		const alice = player("alice");
		await named(player("bob"));
		assert.equal((await profile(alice, "BOB")).username, "Bob");
		for (const name of ["a%20b", "%3Cscript%3E", "Nobody"]) {
			const missing = await profile(alice, name);
			assert.equal(missing.http, 404);
			assert.equal(missing.message, "No player has that username");
		}
	});

	test("an AI game forfeited before the AI has moved isn't counted", async () => {
		const alice = player("alice");
		const username = await named(alice);
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		await call("PUT", `/api/chess/game/${game.game_id}`, { as: alice, body: { move: ["e2", "e4"] } });
		await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });
		assert.deepEqual((await profile(alice, username)).record.ai, { wins: 0, losses: 0, draws: 0 });
	});

	test("after an AI game both sides moved in, a forfeit reads as 1 AI loss", async () => {
		const alice = player("alice");
		const username = await named(alice);
		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		assert.equal((await call("PUT", `/api/chess/game/${game.game_id}`, { as: alice, body: { move: ["e2", "e4"] } })).status, 200);
		engineWillPlay("e7", "e5");
		await call("POST", `/api/chess/game/${game.game_id}/ai-move`, { as: alice });
		await call("POST", `/api/chess/game/${game.game_id}/forfeit`, { as: alice });
		const mine = await profile(alice, username);
		assert.deepEqual(mine.record, { friend: { wins: 0, losses: 0, draws: 0 }, ai: { wins: 0, losses: 1, draws: 0 } });
		assert.equal(mine.recent_games[0].ai, true);
		assert.deepEqual(mine.rating_history, []); // AI GAMES AREN'T RATED
	});

	test("only a game the viewer played in can be replayed", async () => {
		const { alice } = await aliceBeatsBob();
		const carol = player("carol");
		assert.equal((await profile(alice, "Bob")).recent_games[0].can_replay, true);
		assert.equal((await profile(carol, "Bob")).recent_games[0].can_replay, false);
	});

	test("a card game can be opened by a player in it and by nobody else", async () => {
		const { gameId, alice, bob } = await aliceBeatsBob();
		testServer.poke("chess_db", gameId, { mode: { S: "cards" } });
		for (const [viewer, canOpen] of [[alice, true], [bob, true], [player("carol"), false]]) {
			const game = (await profile(viewer, "Bob")).recent_games[0];
			assert.equal(game.mode, "cards");
			assert.equal(game.can_open, canOpen);
			assert.equal(game.can_replay, false);
		}
		assert.equal((await profile(undefined, "Bob")).http, 401); // SIGNED OUT GETS NO GAMES AT ALL
	});

	test("is_me is true only on your own profile", async () => {
		const { alice, bob } = await aliceBeatsBob();
		assert.equal((await profile(alice, "Alice")).is_me, true);
		assert.equal((await profile(bob, "Alice")).is_me, false);
	});

	test("a player with no games has the starting rating, a zero record and no history", async () => {
		const alice = player("alice");
		const mine = await profile(alice, await named(alice));
		assert.deepEqual(mine.rating, { rating: 1500, provisional: true, rated_games: 0 });
		assert.deepEqual(mine.record, { friend: { wins: 0, losses: 0, draws: 0 }, ai: { wins: 0, losses: 0, draws: 0 } });
		assert.deepEqual([mine.recent_games, mine.rating_history], [[], []]);
	});

	test("a deleted player's old name is a 404", async () => {
		const { alice, bob } = await aliceBeatsBob();
		assert.equal((await call("DELETE", "/api/user", { as: bob })).status, 200);
		assert.equal((await profile(alice, "Bob")).http, 404);
		assert.equal((await profile(alice, "Alice")).recent_games[0].opponent_name, "Deleted player");
	});

	test("a recent game shows the opponent's current name", async () => {
		const { recentGame } = require("../../controllers/profileController.js");
		const game = { game_id: "g1", white_player_id: "p1", black_player_id: "p2", white_name: "Owner", black_name: "Old", winner: "w", reason: "checkmate" };
		assert.equal(recentGame(game, "p1", "p1", { p2: "New" }).opponent_name, "New");
		assert.equal(recentGame(game, "p1", "p1", {}).opponent_name, null);
		assert.equal(recentGame(game, "p1", "p1", undefined).opponent_name, "Old");
		const anonymous = { ...game, game_id: "g2", black_player_id: "p3", black_name: "Deleted player" }; // A DELETED ACCOUNT KEEPS ITS ID, ITS ROW IS GONE
		assert.equal(recentGame(anonymous, "p1", "p1", { p2: "New" }).opponent_name, "Deleted player");
		const ai = { ...game, game_id: "g3", black_player_id: "CHESS_AI", black_name: undefined };
		assert.equal(recentGame(ai, "p1", "p1", {}).opponent_name, null); // NO NAME SAVED, NONE LOOKED UP

		const { alice } = await aliceBeatsBob();
		poke("user_db", "alice", { username: { S: "Alicia" } }); // RENAMED: THE GAME STILL SAYS "Alice"
		const { http, ...body } = await profile(alice, "Bob");
		assert.equal(body.recent_games[0].opponent_name, "Alicia");
		assert.ok(!Object.hasOwn(body, "names"));
		const sent = JSON.stringify(body);
		for (const secret of ["player_id", '"bob"', '"alice"']) { assert.ok(!sent.includes(secret), `the profile says ${secret}`); }
	});

	test("signed out is a 401", async () => {
		assert.equal((await call("GET", "/api/user/profile/Bob")).http, 401);
	});
});

/* ---------------------------------------------------------------- */
// Puzzle Rating
/* ---------------------------------------------------------------- */

describe("the puzzle rating Home and the profile show", () => {
	test("Home reads the puzzle fields of the player's row", async () => {
		const alice = player("alice");
		assert.deepEqual((await call("GET", "/api/chess/user/alice", { as: alice })).puzzle_rating, { rating: 1500, provisional: true, attempts: 0 });
		poke("user_db", "alice", { puzzle_rating: { N: "1612" }, puzzle_rd: { N: "80" }, puzzle_vol: { N: "0.06" }, puzzle_attempts: { N: "40" } });
		assert.deepEqual((await call("GET", "/api/chess/user/alice", { as: alice })).puzzle_rating, { rating: 1612, provisional: false, attempts: 40 });
	});

	test("Home reads a damaged field as its start value", async () => {
		const alice = player("alice");
		await call("GET", "/api/chess/user/alice", { as: alice });
		poke("user_db", "alice", { puzzle_rating: { S: "1612" }, puzzle_rd: { N: "0" }, puzzle_attempts: { N: "7" } });
		assert.deepEqual((await call("GET", "/api/chess/user/alice", { as: alice })).puzzle_rating, { rating: 1500, provisional: true, attempts: 7 });
	});

	test("the profile summarises the data service's puzzle_rating, and the start when it has none", async () => {
		const alice = player("alice");
		const answer = { player_id: "bob", username: "Bob", rating: { rating: 1500, rated_games: 0 }, record: {}, games: [], rating_history: [] };
		testServer.dataServiceWillAnswer("/users/profile/Bob", 200, undefined, { ...answer, puzzle_rating: { rating: 1612, rd: 80, vol: 0.06, attempts: 40 } });
		assert.deepEqual((await profile(alice, "Bob")).puzzle_rating, { rating: 1612, provisional: false, attempts: 40 });
		testServer.dataServiceWillAnswer("/users/profile/Bob", 200, undefined, { ...answer, puzzle_rating: { rating: "1612", rd: -1, vol: 0, attempts: 40 } });
		assert.deepEqual((await profile(alice, "Bob")).puzzle_rating, { rating: 1500, provisional: true, attempts: 40 });
		testServer.dataServiceWillAnswer("/users/profile/Bob", 200, undefined, answer);
		assert.deepEqual((await profile(alice, "Bob")).puzzle_rating, { rating: 1500, provisional: true, attempts: 0 });
	});
});

/* ---------------------------------------------------------------- */
// Leaderboard
/* ---------------------------------------------------------------- */

describe("the leaderboard", () => {
	test("ranks the players with 10 rated games from 1, highest first, with names only", async () => {
		const [alice, bob, carol] = [player("alice"), player("bob"), player("carol")];
		for (const who of [alice, bob, carol]) { await named(who); }
		poke("user_db", "alice", { rating: { N: "1480" }, rated_games: { N: "12" }, board: { S: "rating" } });
		poke("user_db", "bob", { rating: { N: "1612" }, rated_games: { N: "14" }, board: { S: "rating" } });
		poke("user_db", "carol", { rating: { N: "1700" }, rated_games: { N: "3" } }); // STILL PROVISIONAL: NOT ON THE BOARD
		const { retry_after, ...body } = await call("GET", "/api/user/leaderboard", { as: carol });
		assert.deepEqual(body, { http: 200, status: 200, players: [
			{ rank: 1, username: "Bob", rating: 1612, rated_games: 14 },
			{ rank: 2, username: "Alice", rating: 1480, rated_games: 12 },
		] });
	});

	test("is empty before anyone is ranked", async () => {
		assert.deepEqual((await call("GET", "/api/user/leaderboard", { as: player("alice") })).players, []);
	});

	test("a player joins it with their 10th rated game", async () => {
		const { alice } = await aliceBeatsBob();
		poke("user_db", "alice", { rated_games: { N: "9" } });
		const bob = player("bob");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: "Bob", start_color: "w" } });
		await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: bob, body: {} });
		await call("PUT", `/api/chess/game/${invite.game_id}`, { as: alice, body: { move: ["e2", "e4"] } });
		await call("PUT", `/api/chess/game/${invite.game_id}`, { as: bob, body: { move: ["e7", "e5"] } });
		await call("POST", `/api/chess/game/${invite.game_id}/forfeit`, { as: bob });
		assert.deepEqual((await call("GET", "/api/user/leaderboard", { as: alice })).players.map((row) => [row.username, row.rated_games]), [["Alice", 10]]);
	});

	test("signed out is a 401", async () => {
		assert.equal((await call("GET", "/api/user/leaderboard")).http, 401);
	});
});

/* ---------------------------------------------------------------- */
// Pages
/* ---------------------------------------------------------------- */

describe("the profile and leaderboard pages", () => {
	test("signed out goes through sign in and comes back", async () => {
		for (const url of ["/u/Bob", "/leaderboard"]) {
			assert.equal((await page(url)).location, `/api/auth/resume?returnTo=${encodeURIComponent(url)}`);
		}
	});

	test("signed in gets profile.html and leaderboard.html", async () => {
		const alice = player("alice");
		await page("/u/Bob", { as: alice });
		assert.equal(sentPage, "profile.html");
		await page("/leaderboard", { as: alice });
		assert.equal(sentPage, "leaderboard.html");
	});
});
