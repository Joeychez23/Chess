/*
 *  watch.test.js  --  chess server tests
 *	Spectating (#104, #105, #106)
 *  Real requests through the routes & the data service: a friend game read from white's side by anyone signed in, with names only,
 *  every game that can't be watched refused the same way, no way for a spectator to play, a player's game saying whether it can be watched,
 *  the live list, friends & profiles carrying the game to watch, and the /watch/:gameId & /live pages.
 *  A spectator's read (refused or not) & a page's read of a game out of time close it, and both players hear "game-over",
 *  as they do when a player's own read closes it (deadline.test.js)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, callBody: body, page, player, named, peek, poke, listen } = testServer;
const { friendGame, move } = require("../helpers/games.js");
const { stubPages } = require("../helpers/pages.js");
const { raceTimeout } = require("../helpers/testKit.js");
const { timers } = require("../../utils/clockTimers.js");
const fakeDynamo = require("../../../data-service/test/helpers/fakeDynamo.js");

let server;
const pages = stubPages();
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

const REFUSED = "This game can't be watched";
const watch = (who, gameId) => body("GET", `/api/chess/game/${gameId}/watch`, { as: who });

/**
 * @description Alice (white, "Alice") invites Bob ("Bob"), Bob accepts
 * @param  {[string]} white, black [names, "alice" & "bob" unless given]
 * @param  {[object]} invite [more invite fields ({ spectators: 0 })]
 */
const watchedGame = (white = "alice", black = "bob", invite = {}) => friendGame({ white, black, invite, nameWhite: true, expectAccepted: true }); // SAME ARGUMENTS AS watchSocket's

/* ---------------------------------------------------------------- */
// The Spectator Read
/* ---------------------------------------------------------------- */

describe("watching a game", () => {
	test("anyone signed in gets a friend game from white's side", async () => {
		const { gameId, white: alice } = await watchedGame();
		assert.equal((await move(gameId, alice, "e2", "e4")).status, 200);
		const seen = await watch(player("carol"), gameId);
		assert.equal(seen.http, 200);
		assert.equal(seen.game_id, gameId);
		assert.equal(seen.player_color, "w");
		assert.equal(seen.white_name, "Alice");
		assert.equal(seen.black_name, "Bob");
		assert.equal(seen.watching, true);
		assert.deepEqual(seen.moves, ["e4"]);
		for (const list of ["w_knight", "b_knight", "w_piece", "b_piece"]) { assert.ok(list in seen, `no ${list}`); }
		assert.deepEqual([seen.draw_offer, seen.takeback_request, seen.takebacks_left], [null, null, null]);
		assert.deepEqual([seen.white_rating, seen.black_rating], [{ rating: 1500, provisional: true, rated_games: 0 }, { rating: 1500, provisional: true, rated_games: 0 }]);
	});

	test("a standing draw offer & takeback request show as colors, and a move ends the draw offer", async () => {
		const { gameId, white: alice, black: bob } = await watchedGame();
		assert.equal((await move(gameId, alice, "e2", "e4")).status, 200);
		assert.equal((await call("POST", `/api/chess/game/${gameId}/draw`, { as: bob })).http, 200);
		assert.equal((await call("POST", `/api/chess/game/${gameId}/takeback`, { as: alice })).http, 200);
		const seen = await watch(player("carol"), gameId);
		assert.deepEqual([seen.draw_offer, seen.takeback_request, seen.takebacks_left], ["b", "w", null]);
		assert.equal((await move(gameId, bob, "e7", "e5")).status, 200);
		assert.equal((await watch(player("carol"), gameId)).draw_offer, null);
	});

	test("a watch read of a timed game arms its flag timer, as a player's read does", async () => {
		const { gameId, white: alice } = await watchedGame("alice", "bob", { time_control: { initial: 300, increment: 0 } });
		assert.equal((await move(gameId, alice, "e2", "e4")).status, 200); // BLACK'S CLOCK RUNS
		const disarm = () => { clearTimeout(timers.get(gameId)?.timer); timers.delete(gameId); };
		disarm(); // THE MOVE ARMED IT: AS IF A DEPLOY LOST IT
		assert.equal((await watch(player("carol"), gameId)).http, 200);
		assert.ok(timers.has(gameId), "the watch read armed the timer");
		disarm();
	});

	test("the body names no player id", async () => {
		const { gameId } = await watchedGame();
		const sent = JSON.stringify(await watch(player("carol"), gameId));
		for (const secret of ['"alice"', '"bob"', "auth0|", "player_id", "@test"]) { assert.ok(!sent.includes(secret), `the watch read says ${secret}`); }
	});

	test("signed out answers 401", async () => {
		const { gameId } = await watchedGame();
		assert.equal((await call("GET", `/api/chess/game/${gameId}/watch`)).http, 401);
	});

	test("an AI game, a card game, an invite and a game with spectators off answer 403 \"This game can't be watched\"", async () => {
		const carol = player("carol");
		const { gameId: offId, white: alice } = await watchedGame("alice", "bob", { spectators: 0 });
		const ai = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		const dave = player("dave");
		const cards = await call("POST", "/api/chess/cards", { as: dave, body: { start_color: "w" } });
		const erin = player("erin");
		await named(erin);
		await named(carol);
		const invite = await call("POST", "/api/chess/invite", { as: erin, body: { opponent_username: "Carol", start_color: "w" } }); // NEVER ACCEPTED: PENDING
		for (const gameId of [offId, ai.game_id, cards.game_id, invite.game_id]) {
			assert.ok(gameId);
			assert.deepEqual(await watch(carol, gameId), { http: 403, status: 403, message: REFUSED }, gameId);
		}
	});

	test("a game that isn't there answers 404", async () => {
		const seen = await watch(player("carol"), "no-such-game");
		assert.equal(seen.http, 404);
		assert.equal(seen.status, 404);
	});

	test("watching gives no way to play", async () => {
		const { gameId, white: alice } = await watchedGame();
		const carol = player("carol");
		assert.equal((await move(gameId, carol, "e2", "e4")).http, 403);
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: carol })).http, 403);
		assert.deepEqual((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).moves || [], []);
	});

	test("a finished game can be watched for 10 minutes after it ends, then never", async () => {
		const { gameId, white: alice } = await watchedGame();
		const carol = player("carol");
		assert.equal((await move(gameId, alice, "e2", "e4")).status, 200);
		assert.equal((await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: alice })).status, 200);
		const justOver = await watch(carol, gameId);
		assert.equal(justOver.http, 200);
		assert.equal(justOver.state, "CLOSED");

		testServer.poke("chess_db", gameId, { ended_at: { N: `${Math.floor(Date.now() / 1000) - 11 * 60}` } });
		const later = await watch(carol, gameId);
		assert.equal(later.http, 403);
		assert.equal(later.message, REFUSED);
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).watchable, false);
	});
});

/* ---------------------------------------------------------------- */
// A Player's Game
/* ---------------------------------------------------------------- */

describe("a player's game", () => {
	test("says whether it can be watched", async () => {
		const { gameId, white: alice } = await watchedGame();
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).watchable, true);
		const ai = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		assert.equal((await call("GET", `/api/chess/game/${ai.game_id}`, { as: alice })).watchable, false);
	});

	test("an invite sent with spectators off makes a game nobody can watch", async () => {
		const { gameId, white: alice } = await watchedGame("alice", "bob", { spectators: 0 });
		assert.equal((await call("GET", `/api/chess/game/${gameId}`, { as: alice })).watchable, false);
		assert.equal((await watch(player("carol"), gameId)).http, 403);
	});

	test("a challenge link sent with spectators off makes a game nobody can watch", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const link = await call("POST", "/api/chess/challenge", { as: alice, body: { start_color: "w", spectators: 0 } });
		assert.equal((await call("POST", `/api/chess/game/${link.game_id}/join`, { as: bob, body: {} })).status, 200);
		assert.equal((await watch(player("carol"), link.game_id)).http, 403);
	});
});

/* ---------------------------------------------------------------- */
// Finding A Game
/* ---------------------------------------------------------------- */

describe("finding a game to watch", () => {
	test("the live list has names and game ids only", async () => {
		const { gameId, white: alice } = await watchedGame();
		assert.equal((await move(gameId, alice, "e2", "e4")).status, 200);
		assert.deepEqual(await body("GET", "/api/chess/live", { as: player("carol") }), { http: 200, status: 200, games: [{ game_id: gameId, white_name: "Alice", black_name: "Bob" }] });
	});

	test("the live list answers 401 signed out", async () => {
		assert.equal((await call("GET", "/api/chess/live")).http, 401);
	});

	test("friends and profiles carry the game to watch", async () => {
		const { gameId, white: alice } = await watchedGame();
		const carol = player("carol");
		await named(carol);
		await call("POST", "/api/user/friends/request", { as: carol, body: { username: "Alice" } });
		await call("POST", "/api/user/friends/accept", { as: alice, body: { username: "Carol" } });
		const friends = await body("GET", "/api/user/friends", { as: carol });
		assert.deepEqual(friends.friends, [{ username: "Alice", online: false, watch_game_id: gameId }]);
		const profile = await body("GET", "/api/user/profile/Alice", { as: carol });
		assert.equal(profile.watch_game_id, gameId);
		assert.equal((await body("GET", "/api/user/profile/Carol", { as: carol })).watch_game_id, null);
		for (const sent of [JSON.stringify(friends), JSON.stringify(profile)]) {
			for (const secret of ["player_id", '"alice"', '"bob"', "auth0|"]) { assert.ok(!sent.includes(secret), `says ${secret}`); }
		}
	});
});

/* ---------------------------------------------------------------- */
// Pages
/* ---------------------------------------------------------------- */

describe("the watch and live pages", () => {
	test("signed out goes through sign in and comes back", async () => {
		for (const url of ["/watch/abc", "/live"]) {
			assert.equal((await page(url)).location, `/api/auth/resume?returnTo=${encodeURIComponent(url)}`);
		}
	});

	test("a spectator gets play.html, a player of the game goes to its board", async () => {
		const { gameId, white: alice } = await watchedGame();
		await page(`/watch/${gameId}`, { as: player("carol") });
		assert.equal(pages.sent, "play.html");
		assert.equal((await page(`/watch/${gameId}`, { as: alice })).location, `/play/${gameId}`);
	});

	test("a player's redirect from a hostile game id stays a same-site /play/<encoded id> path", async () => {
		const { gameId, white: alice } = await watchedGame();
		const hostile = ["a/b", "../../evil", "//evil.example", "\\\\evil.example", `x"'<script>alert(1)</script>`, "a\r\nSet-Cookie: x=1", "%2F"];
		for (const id of hostile) {
			await fakeDynamo.client.putItem({ TableName: "chess_db", Item: { ...peek("chess_db", gameId), game_id: { S: id } } }); // ALICE'S GAME UNDER THE HOSTILE ID, SO SHE GETS THE PLAYER'S REDIRECT
			const { location } = await page(`/watch/${encodeURIComponent(id)}`, { as: alice });
			assert.equal(location, `/play/${encodeURIComponent(id)}`, id);
			const target = new URL(location, "https://chess.example");
			assert.equal(target.origin, "https://chess.example", id);
			assert.equal(target.pathname.split("/").length, 3, id); // ONE SEGMENT AFTER /play/
		}
	});

	test("a game that can't be watched or isn't there still sends the page", async () => {
		const { gameId } = await watchedGame("alice", "bob", { spectators: 0 });
		for (const id of [gameId, "no-such-game"]) {
			pages.sent = null;
			await page(`/watch/${id}`, { as: player("carol") });
			assert.equal(pages.sent, "play.html");
		}
	});

	test("/live signed in gets live.html", async () => {
		await page("/live", { as: player("carol") });
		assert.equal(pages.sent, "live.html");
	});
});

/* ---------------------------------------------------------------- */
// A Read That Closes A Game On Time
/* ---------------------------------------------------------------- */

const runOut = (gameId) => poke("chess_db", gameId, { move_deadline: { N: String(Math.floor(Date.now() / 1000) - 1) } });
// A tab that never hears the event fails in 2 seconds instead of hanging the run
const heardSoon = (tab, event) => raceTimeout(tab.heard(event), 2000, () => { throw new Error(`no ${event} in 2 seconds`); });

/**
 * @description Alice (white, "Alice") invites Bob with a day per move, Bob accepts, both boards are open on the game
 * @param  {[object]} invite [more invite fields ({ spectators: 0 })]
 * @return {[object]} game [{ gameId, alice, bob, aliceTab, bobTab }]
 */
async function dailyGameOnBothBoards(invite = {}) {
	const { gameId, white: alice, black: bob } = await friendGame({ invite: { days_per_move: 1, ...invite }, nameWhite: true, expectAccepted: true });
	return { gameId, alice, bob, aliceTab: await listen(alice, gameId), bobTab: await listen(bob, gameId) };
}

async function bothHearTimeout({ aliceTab, bobTab }) {
	assert.equal((await heardSoon(aliceTab, "game-over")).reason, "timeout");
	assert.equal((await heardSoon(bobTab, "game-over")).reason, "timeout");
	aliceTab.disconnect();
	bobTab.disconnect();
}

describe("a read that closes a game on time", () => {
	test("a spectator's refused read of a game it closed on time tells both players", async () => {
		const game = await dailyGameOnBothBoards({ spectators: 0 });
		runOut(game.gameId);
		const seen = await watch(player("carol"), game.gameId);
		assert.deepEqual(seen, { http: 403, status: 403, message: "This game can't be watched" }); // NOTHING ELSE REACHES THE BROWSER
		await bothHearTimeout(game);
	});

	test("a spectator's socket watch of a game it closed on time tells both players", async () => {
		const game = await dailyGameOnBothBoards({ spectators: 0 });
		const carolTab = await listen(player("carol"));
		runOut(game.gameId);
		assert.equal((await carolTab.watch(game.gameId)).status, 403);
		await bothHearTimeout(game);
		carolTab.disconnect();
	});

	test("opening /watch/:gameId on a game out of time tells both players", async () => {
		const game = await dailyGameOnBothBoards();
		runOut(game.gameId);
		await page(`/watch/${game.gameId}`, { as: player("carol") });
		await bothHearTimeout(game);
	});

	test("opening /play/:gameId or /replay/:gameId on a game out of time tells both players", async () => {
		const played = await dailyGameOnBothBoards();
		runOut(played.gameId);
		await page(`/play/${played.gameId}`, { as: played.bob });
		await bothHearTimeout(played);

		testServer.reset();
		const replayed = await dailyGameOnBothBoards();
		runOut(replayed.gameId);
		await page(`/replay/${replayed.gameId}`, { as: replayed.bob });
		await bothHearTimeout(replayed);
	});
});
