/*
 *  rateLimit.test.js  --  chess server tests
 *	Guest Cookies & New Game & Login Limits (server/middleware/auth.js, server/middleware/rateLimit.js)
 *  A guest's game only answers the browser that made it, and making games in a loop is cut off with a 429 while moves go on
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, named, peek } = testServer;
const { takeTokens, ipKey, resetLimits, NEW_GAME_LIMITS, LOGIN_LIMITS, AI_MOVE_LIMITS, BOT_MOVE_LIMITS, SEARCH_LIMITS, PROFILE_LIMITS, ACCOUNT_DELETE_LIMITS, PUZZLE_LIMITS } = require("../../middleware/rateLimit.js");
const { guestToken } = require("../../../data-service/test/helpers/keys.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

const newGuestGame = (gameId, options = {}) => call("POST", "/api/chess/game", { ...options, body: { game_id: gameId, start_color: "w" } });

/**
 * @description A guest_game cookie signed like the data service signs it, for a game id newGame no longer hands out
 * (a cookie the live site signed before guests were kept to their own game)
 */
function signedGuestCookie(gameId) {
	return `guest_game=${guestToken(gameId, { session: "session" })}`;
}

/* ---------------------------------------------------------------- */
// Guest Cookies
/* ---------------------------------------------------------------- */

describe("a guest's game only answers the browser that made it", () => {
	test("another browser can't load it, move in it, ask for the AI's move or restart it", async () => {
		assert.equal((await newGuestGame("guest1")).status, 200);
		const other = { guest: "other" };
		assert.equal((await call("GET", "/api/chess/game/guest1", other)).http, 401);
		assert.equal((await call("PUT", "/api/chess/game/guest1", { ...other, body: { move: ["e2", "e4"] } })).http, 401);
		assert.equal((await call("POST", "/api/chess/game/guest1/ai-move", other)).http, 401);
		assert.equal((await call("POST", "/api/chess/game/guest1/restart", other)).http, 401);

		assert.equal((await call("GET", "/api/chess/game/guest1")).status, 200); // THE BROWSER THAT MADE IT
		assert.equal((await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } })).status, 200);
	});

	test("another browser asking for that game id gets a new game, the first one isn't reset", async () => {
		await newGuestGame("guest1");
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });

		const other = await newGuestGame("guest1", { guest: "other" }); // ITS localStorage HAS guest1 (OR A GUEST FROM BEFORE THE COOKIE)
		assert.equal(other.status, 200);
		assert.notEqual(other.game_id, "guest1");
		assert.equal((await call("GET", `/api/chess/game/${other.game_id}`, { guest: "other" })).status, 200);
		assert.deepEqual(JSON.parse(peek("chess_db", "guest1").moves.S), ["e4"]);
	});

	test("the guest can still reset their own game (New game on the guest page)", async () => {
		await newGuestGame("guest1");
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		const reset = await newGuestGame("guest1");
		assert.equal(reset.game_id, "guest1");
		assert.deepEqual(JSON.parse(peek("chess_db", "guest1").moves.S), []);
	});

	test("a cookie that was changed or made up isn't accepted", async () => {
		await newGuestGame("guest1");
		for (const cookie of ["guest_game=guest1", "guest_game=abc.guest1.made-up", "guest_game=.guest1.", "guest_game=x"]) {
			assert.equal((await call("GET", "/api/chess/game/guest1", { cookie })).http, 401, cookie);
		}
	});

	test("a guest whose game id is CHESS_AI or a player's id can't touch that player's AI game", async () => {
		const alice = player("alice");
		const aliceGame = (await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } })).game_id;
		await call("PUT", `/api/chess/game/${aliceGame}`, { as: alice, body: { move: ["e2", "e4"] } });
		const before = peek("chess_db", aliceGame);

		assert.equal((await newGuestGame("alice", { guest: "eve" })).game_id, "alice"); // EVE'S PLAYER ID IS ALICE'S
		const guests = [{ guest: "eve" }, { cookie: signedGuestCookie("CHESS_AI") }];
		for (const guest of guests) {
			assert.equal((await call("GET", `/api/chess/game/${aliceGame}`, guest)).http, 401);
			assert.equal((await call("PUT", `/api/chess/game/${aliceGame}`, { ...guest, body: { move: ["e7", "e5"] } })).http, 401);
			assert.equal((await call("POST", `/api/chess/game/${aliceGame}/ai-move`, guest)).http, 401);
			assert.equal((await call("POST", `/api/chess/game/${aliceGame}/restart`, guest)).http, 401);
			assert.equal((await call("GET", `/api/chess/game/${aliceGame}/ratings`, guest)).http, 401);
			assert.notEqual((await call("POST", "/api/chess/game", { ...guest, body: { game_id: aliceGame, start_color: "w" } })).game_id, aliceGame); // A NEW GAME, ALICE'S ISN'T RESET
		}
		assert.deepEqual(peek("chess_db", aliceGame), before);
		assert.equal((await call("GET", `/api/chess/game/${aliceGame}`, { as: alice })).player_color, "w");
	});

	test("a guest can't make a game with the AI's id", async () => {
		const made = await newGuestGame("CHESS_AI", { guest: "mallory" });
		assert.equal(made.status, 200);
		assert.notEqual(made.game_id, "CHESS_AI");
		assert.equal(peek("chess_db", "CHESS_AI"), undefined);
		assert.equal((await call("GET", `/api/chess/game/${made.game_id}`, { guest: "mallory" })).status, 200); // THE NEW ID PLAYS AS USUAL
	});
});

/* ---------------------------------------------------------------- */
// New Game Limits
/* ---------------------------------------------------------------- */

describe("new game limits", () => {
	test("one browser making games in a loop is cut off with a 429, and its game still plays", async () => {
		for (let i = 0; i <= NEW_GAME_LIMITS.session.burst; i++) { assert.equal((await newGuestGame(`guest${i}`)).status, 200, `game ${i}`); } // A NEW ID EACH TIME, THE SAME BROWSER. THE FIRST IS MADE BEFORE IT HAS THE COOKIE, SO burst + 1
		const limited = await newGuestGame("one-more");
		assert.equal(limited.http, 429);
		assert.equal(limited.status, 429);
		assert.match(limited.message, /^Too many new games. Try again in \d+ seconds?$/);
		assert.ok(Number(limited.retry_after) > 0 && Number(limited.retry_after) <= 60);
		assert.equal(peek("chess_db", "one-more"), undefined);

		const lastGame = `guest${NEW_GAME_LIMITS.session.burst}`;
		assert.equal((await call("PUT", `/api/chess/game/${lastGame}`, { body: { move: ["e2", "e4"] } })).status, 200); // MOVES AREN'T LIMITED
		assert.equal((await newGuestGame("other-browser", { guest: "other" })).status, 200); // ANOTHER BROWSER ON THE SAME IP STILL CAN
	});

	test("browsers on one IP share its limit, other IPs aren't affected", async () => {
		const ip = "203.0.113.5";
		for (let i = 0; i < NEW_GAME_LIMITS.ip.burst; i++) { assert.equal((await newGuestGame(`guest${i}`, { guest: `browser${i}`, ip })).status, 200); } // A NEW BROWSER (NO COOKIE) EACH TIME
		assert.equal((await newGuestGame("one-more", { guest: "fresh", ip })).http, 429);
		assert.equal((await newGuestGame("elsewhere", { guest: "fresh", ip: "198.51.100.7" })).status, 200);
	});

	test("the whole site has a limit too", async () => {
		for (let i = 0; i < NEW_GAME_LIMITS.site.burst; i++) { assert.equal((await newGuestGame(`guest${i}`, { guest: `browser${i}`, ip: `198.51.100.${i}` })).status, 200); }
		assert.equal((await newGuestGame("one-more", { guest: "fresh", ip: "192.0.2.1" })).http, 429);
	});

	test("a signed-in player restarting in a loop is cut off before the game is forfeited", async () => {
		const alice = player("alice");
		let game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		for (let i = 1; i < NEW_GAME_LIMITS.session.burst; i++) {
			game = await call("POST", `/api/chess/game/${game.game_id}/restart`, { as: alice });
			assert.equal(game.status, 200);
		}
		const limited = await call("POST", `/api/chess/game/${game.game_id}/restart`, { as: alice });
		assert.equal(limited.http, 429);
		assert.equal(peek("chess_db", game.game_id).state.S, "OPEN"); // NOT FORFEITED
	});

	test("invites count as new games", async () => {
		const alice = player("alice");
		const bob = player("bob");
		for (let i = 0; i < NEW_GAME_LIMITS.session.burst; i++) {
			assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } })).status, 200);
		}
		assert.equal((await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } })).http, 429);
	});

	test("invite lookups are limited per player, names that aren't found count too", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const lookup = (who) => call("POST", "/api/chess/invite", { as: who, body: { opponent_username: "NoSuchPlayer" } });
		for (let i = 0; i < NEW_GAME_LIMITS.session.burst; i++) { assert.equal((await lookup(alice)).http, 404); }
		assert.equal((await lookup(alice)).http, 429);
		assert.equal((await lookup(bob)).http, 404); // ANOTHER PLAYER STILL HAS THEIRS
	});

	test("the first refusal for a key is logged, then once a minute", async (t) => {
		const log = t.mock.method(console, "log", () => { });
		for (let i = 0; i <= NEW_GAME_LIMITS.session.burst; i++) { await newGuestGame(`guest${i}`); }
		for (let i = 0; i < 3; i++) { assert.equal((await newGuestGame("one-more")).http, 429); }
		const lines = log.mock.calls.map((call) => call.arguments[0]).filter((line) => /^New game limit/.test(line));
		assert.equal(lines.length, 1);
		assert.match(lines[0], /^New game limit \(session: guest:.+\) POST \/api\/chess\/game, retry in \d+s$/);
	});
});

/* ---------------------------------------------------------------- */
// AI Move Limits
/* ---------------------------------------------------------------- */

describe("player search limits", () => {
	test("a player gets a burst, then 429 with Retry-After, and new games aren't touched", async () => {
		const alice = player("alice");
		for (let i = 0; i < SEARCH_LIMITS.searchSession.burst; i++) {
			assert.equal((await call("GET", "/api/user/search?q=bo", { as: alice })).status, 200);
		}
		const limited = await call("GET", "/api/user/search?q=bo", { as: alice });
		assert.equal(limited.http, 429);
		assert.match(limited.message, /^Too many searches. Try again in \d+ seconds?$/);
		assert.ok(Number(limited.retry_after) > 0);
		assert.equal((await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } })).http, 200);
	});
});

describe("profile and leaderboard limits", () => {
	test("a player's burst on either route, 404s included, ends in 429 with Retry-After on both", async () => {
		// ALICE SPENDS HERS ON A NAME NOBODY HOLDS (EVERY ONE A 404), BOB HIS ON THE LEADERBOARD: THE TWO ROUTES SHARE ONE BUCKET
		for (const [who, path, status] of [[player("alice"), "/api/user/profile/Nobody", 404], [player("bob"), "/api/user/leaderboard", 200]]) {
			for (let i = 0; i < PROFILE_LIMITS.profileSession.burst; i++) {
				assert.equal((await call("GET", path, { as: who })).http, status, `${path} request ${i}`);
			}
			for (const limitedPath of ["/api/user/profile/Nobody", "/api/user/leaderboard"]) {
				const limited = await call("GET", limitedPath, { as: who });
				assert.equal(limited.http, 429, `${limitedPath} after ${path}`);
				assert.match(limited.message, /^Too many profile lookups. Try again in \d+ seconds?$/);
				assert.ok(Number(limited.retry_after) > 0);
			}
		}
		assert.equal((await call("GET", "/api/user/leaderboard", { as: player("carol") })).http, 200); // ANOTHER PLAYER ISN'T TOUCHED
	});
});

describe("puzzle limits", () => {
	test("a signed in player gets a burst of puzzle requests, then 429 on both puzzle routes", async () => {
		// A PLAYER WITH NO GUEST COOKIE HAS A SESSION KEY ONLY ONCE optionalAuth HAS RUN, SO A 429 AT THE SESSION'S BURST SHOWS IT RAN FIRST
		const alice = player("alice");
		for (let i = 0; i < PUZZLE_LIMITS.puzzleSession.burst; i++) {
			assert.notEqual((await call("GET", "/api/chess/puzzle/next?range=1400-1600", { as: alice })).http, 429, `request ${i}`);
		}
		for (const [method, path, body] of [["GET", "/api/chess/puzzle/next?range=1400-1600"], ["POST", "/api/chess/puzzle/abcd1/move", { move: "e2e4" }]]) {
			const limited = await call(method, path, { as: alice, body });
			assert.equal(limited.http, 429, path);
			assert.match(limited.message, /^Too many puzzle requests. Try again in \d+ seconds?$/);
			assert.ok(Number(limited.retry_after) > 0);
		}
		assert.notEqual((await call("GET", "/api/chess/puzzle/next?range=1400-1600", { as: player("bob") })).http, 429); // ANOTHER PLAYER ISN'T TOUCHED
	});
});

describe("account delete limits", () => {
	test("a player gets a burst, then 429 with Retry-After, before Auth0 is asked", async () => {
		const alice = player("alice");
		for (let i = 0; i < ACCOUNT_DELETE_LIMITS.accountDeleteSession.burst; i++) {
			assert.equal((await call("DELETE", "/api/user", { as: alice })).http, 200, `request ${i}`);
		}
		const limited = await call("DELETE", "/api/user", { as: alice });
		assert.equal(limited.http, 429);
		assert.match(limited.message, /^Too many delete requests. Try again in \d+ seconds?$/);
		assert.ok(Number(limited.retry_after) > 0);
		assert.equal((await call("DELETE", "/api/user", { as: player("bob") })).http, 200); // ANOTHER PLAYER ISN'T TOUCHED
	});
});

describe("AI move limits", () => {
	test("one browser asking for the AI's move in a loop is cut off with a 429, and its moves still go through", async () => {
		await newGuestGame("guest1");
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		for (let i = 0; i < AI_MOVE_LIMITS.aiMoveSession.burst; i++) { assert.equal((await call("POST", "/api/chess/game/guest1/ai-move")).status, 200, `request ${i}`); }

		const limited = await call("POST", "/api/chess/game/guest1/ai-move");
		assert.equal(limited.http, 429);
		assert.match(limited.message, /^Too many AI move requests. Try again in \d+ seconds?$/);
		assert.ok(Number(limited.retry_after) > 0);
		assert.equal((await call("PUT", "/api/chess/game/guest1", { body: { move: ["d2", "d4"] } })).status, 200); // MOVES AREN'T LIMITED
	});

	test("AI moves don't use up new games", async () => {
		await newGuestGame("guest1");
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		for (let i = 0; i < AI_MOVE_LIMITS.aiMoveSession.burst; i++) { await call("POST", "/api/chess/game/guest1/ai-move"); }
		assert.equal((await newGuestGame("guest1")).status, 200);
	});
});

describe("bot move limits (the analysis board)", () => {
	const body = { fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1", level: 600 };

	test("bot moves have their own buckets: a browser is cut off with a 429 and a game's AI still moves", async () => {
		await newGuestGame("guest1"); // THE GUEST COOKIE IS THE SESSION'S KEY; A VISITOR WITH NONE HAS ONLY THE IP'S LIMIT
		await call("PUT", "/api/chess/game/guest1", { body: { move: ["e2", "e4"] } });
		for (let i = 0; i < BOT_MOVE_LIMITS.botMoveSession.burst; i++) { assert.equal((await call("POST", "/api/chess/bot-move", { body })).status, 200, `request ${i}`); }

		const limited = await call("POST", "/api/chess/bot-move", { body });
		assert.equal(limited.http, 429);
		assert.match(limited.message, /^Too many bot move requests. Try again in \d+ seconds?$/);
		assert.ok(Number(limited.retry_after) > 0);
		assert.equal((await call("POST", "/api/chess/game/guest1/ai-move")).status, 200);
	});

	test("the numbers are the AI move's", () => {
		assert.deepEqual(BOT_MOVE_LIMITS, { botMoveSession: { burst: 20, refillMs: 1000 }, botMoveIp: { burst: 60, refillMs: 250 } });
	});
});

/* ---------------------------------------------------------------- */
// Buckets
/* ---------------------------------------------------------------- */

describe("buckets", () => {
	beforeEach(() => resetLimits());
	const keys = { session: "s", ip: "i", site: "all" };

	test("a burst, then one more each time a token comes back", () => {
		for (let i = 0; i < NEW_GAME_LIMITS.session.burst; i++) { assert.equal(takeTokens(keys, 0).ok, true); }
		const refused = takeTokens(keys, 0);
		assert.deepEqual([refused.ok, refused.limit, refused.retryMs], [false, "session", NEW_GAME_LIMITS.session.refillMs]);
		assert.equal(takeTokens(keys, NEW_GAME_LIMITS.session.refillMs / 2).retryMs, NEW_GAME_LIMITS.session.refillMs / 2);
		assert.equal(takeTokens(keys, NEW_GAME_LIMITS.session.refillMs).ok, true);
		assert.equal(takeTokens(keys, NEW_GAME_LIMITS.session.refillMs).ok, false);
	});

	test("a refused request takes nothing from the other limits", () => {
		for (let i = 0; i < NEW_GAME_LIMITS.session.burst + 5; i++) { takeTokens(keys, 0); } // 5 REFUSED
		const left = NEW_GAME_LIMITS.ip.burst - NEW_GAME_LIMITS.session.burst;
		for (let i = 0; i < left; i++) { assert.equal(takeTokens({ ip: "i" }, 0).ok, true); }
		assert.equal(takeTokens({ ip: "i" }, 0).ok, false);
	});

	test("addresses in one IPv6 /64 share a key, IPv4 keeps its address", () => {
		assert.equal(ipKey("2001:db8:1:2:a::1"), ipKey("2001:db8:1:2:ffff:0:0:9"));
		assert.equal(ipKey("2001:db8:1:2::1"), "2001:db8:1:2::/64");
		assert.notEqual(ipKey("2001:db8:1:3::1"), ipKey("2001:db8:1:2::1"));
		assert.equal(ipKey("2001:db8::1"), "2001:db8:0:0::/64");
		assert.equal(ipKey("::ffff:203.0.113.5"), "203.0.113.5");
		assert.equal(ipKey("203.0.113.5"), "203.0.113.5");
	});

	test("login buckets don't take from new-game buckets", () => {
		for (let i = 0; i < LOGIN_LIMITS.loginIp.burst; i++) {
			assert.equal(takeTokens({ loginIp: "203.0.113.5" }, 0, LOGIN_LIMITS).ok, true);
		}
		assert.equal(takeTokens({ loginIp: "203.0.113.5" }, 0, LOGIN_LIMITS).ok, false);
		assert.equal(takeTokens({ ip: "203.0.113.5" }, 0, NEW_GAME_LIMITS).ok, true);
	});
});
