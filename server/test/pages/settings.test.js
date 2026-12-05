/*
 *  settings.test.js  --  chess server tests
 *	Account Settings (#39)
 *  The settings page's routes: PUT /api/user/settings (Default start settings, read back by GET /api/chess/user/:userId),
 *  PUT /api/user/settings/notify (the six notification switches, #124), PUT /api/user/settings/language (what emails & push are written in, #71)
 *  and DELETE /api/user (Delete my data: leave every game, then the user_db row goes)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, send, player, named, peek, auth0WillRefuseDeletes, hasAuth0User } = testServer;
const config = require("../../config");

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

const list = (item, name) => JSON.parse(item[name].S);
const NOTIFY_DEFAULTS = { email_turn: false, email_invite: false, email_deadline: false, push_turn: true, push_invite: true, push_deadline: true }; // EMAIL OFF, PUSH ON (#124)

/**
 * @description An open friend game: the inviter sends, the friend accepts
 */
async function friendGame(inviter, friend) {
	const invite = await call("POST", "/api/chess/invite", { as: inviter, body: { opponent_username: await named(friend), start_color: "w" } });
	await call("POST", `/api/chess/game/${invite.game_id}/accept`, { as: friend, body: {} });
	return invite.game_id;
}

/* ---------------------------------------------------------------- */
// Default Start Settings
/* ---------------------------------------------------------------- */

describe("default start settings", () => {
	test("are saved and come back with Home's game lists", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW

		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 2200, ai_color: "b", friend_color: "w" } });
		assert.equal(saved.status, 200);
		assert.deepEqual(saved.settings, { ai_level: 2200, ai_color: "b", friend_color: "w" });

		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.deepEqual(home.settings, { ai_level: 2200, ai_color: "b", friend_color: "w", status_display: "effects", chat: "on", ...NOTIFY_DEFAULTS, language: null, theme: null });
		assert.equal(home.games_finished, 0);
	});

	test("anything that isn't a level or a color gets the default", async () => {
		const alice = player("alice");
		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 42, ai_color: "purple" } });
		assert.deepEqual(saved.settings, { ai_level: 1300, ai_color: "alternate", friend_color: "alternate" });
	});

	test("a player who hasn't played yet gets a full row, so their first game still finds its lists", async () => {
		const alice = player("alice");
		await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1100 } });
		const row = peek("user_db", "alice");
		assert.deepEqual(list(row, "open_games"), []);
		assert.deepEqual(list(row, "closed_games"), []);

		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.deepEqual(list(peek("user_db", "alice"), "open_games"), [game.game_id]);
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).ai_level, 1100); // THE GAME LIST SAVE KEPT THE SETTINGS
	});

	test("games_finished counts closed games", async () => {
		const alice = player("alice");
		const first = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("POST", `/api/chess/game/${first.game_id}/restart`, { as: alice }); // FORFEITS THE FIRST ONE
		assert.equal((await call("GET", "/api/chess/user/alice", { as: alice })).games_finished, 1);
	});

	test("need a signed in player", async () => {
		assert.equal((await call("PUT", "/api/user/settings", { body: { ai_level: 2 } })).http, 401);
		assert.equal((await call("DELETE", "/api/user")).http, 401);
	});
});

/* ---------------------------------------------------------------- */
// Notification Switches
/* ---------------------------------------------------------------- */

describe("notify settings", () => {
	test("the notify settings route saves only the six fields, each a boolean", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW
		const ok = await call("PUT", "/api/user/settings/notify", { as: alice, body: { email_turn: true, push_invite: false } });
		assert.equal(ok.http, 200);
		assert.deepEqual(ok.settings, { email_turn: true, push_invite: false });
		const stored = JSON.parse(peek("user_db", "alice").settings.S);
		assert.equal(stored.email_turn, true);
		assert.equal(stored.push_invite, false);

		for (const body of [{ email_turn: "yes" }, { chat: "off" }, { email_turn: true, chat: "off" }, {}, { email_turn: null }]) {
			const res = await call("PUT", "/api/user/settings/notify", { as: alice, body });
			assert.equal(res.http, 400, JSON.stringify(body));
			assert.equal(res.message, "Invalid settings");
		}
		assert.equal((await call("PUT", "/api/user/settings/notify", { body: { email_turn: true } })).http, 401);
	});

	test("the notify switches are saved only at /api/user/settings/notify", async () => {
		const other = await send("PUT", "/api/chess/user/settings/notify", {}, { headers: { "Content-Type": "application/json", Origin: new URL(config.clientUrl).origin }, body: JSON.stringify({ email_invite: true }) });
		assert.equal(other.http, 404); // NO ROUTE (A SIGNED-IN ROUTE WOULD SAY 401)
		assert.equal((await call("PUT", "/api/user/settings/notify", { body: { email_invite: true } })).http, 401);
	});

	test("the default-settings route still cannot overwrite a notify switch", async () => {
		const alice = player("alice");
		await call("PUT", "/api/user/settings/notify", { as: alice, body: { email_turn: true, push_turn: false } });
		const res = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500, email_turn: false, push_turn: true } });
		assert.equal(res.http, 200);
		assert.deepEqual(res.settings, { ai_level: 1500, ai_color: "alternate", friend_color: "alternate" });
		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.equal(home.settings.email_turn, true);
		assert.equal(home.settings.push_turn, false);
	});

	test("the user payload carries the six switches with their defaults", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.deepEqual(home.settings, {
			ai_level: 1300, ai_color: "alternate", friend_color: "alternate", status_display: "effects", chat: "on",
			email_turn: false, email_invite: false, email_deadline: false, push_turn: true, push_invite: true, push_deadline: true, language: null, theme: null,
		});
	});
});

/* ---------------------------------------------------------------- */
// Language
/* ---------------------------------------------------------------- */

/**
 * @description Records the bodies the chess server sends the data service's settings save, while run() runs
 * @return {[array]} bodies [the JSON bodies, in order]
 */
async function settingsSaves(run) {
	const bodies = [];
	const fetch = globalThis.fetch;
	globalThis.fetch = (url, options) => {
		if (new URL(url).pathname.endsWith("/users/me/settings")) { bodies.push(JSON.parse(options.body)); }
		return fetch(url, options);
	};
	try { await run(); } finally { globalThis.fetch = fetch; }
	return bodies;
}

describe("language setting", () => {
	test("the language route saves one listed language", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW
		let ok;
		const sent = await settingsSaves(async () => { ok = await call("PUT", "/api/user/settings/language", { as: alice, body: { language: "es" } }); });
		assert.deepEqual([ok.http, ok.status, ok.message], [200, 200, "Language saved"]);
		assert.deepEqual(sent, [{ language: "es" }]);
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).language, "es");
		assert.equal((await call("PUT", "/api/user/settings/language", { body: { language: "es" } })).http, 401);
	});

	test("anything else is refused", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const sent = await settingsSaves(async () => {
			for (const body of [{ language: "fr" }, {}, { language: ["es"] }]) {
				const res = await call("PUT", "/api/user/settings/language", { as: alice, body });
				assert.deepEqual([res.http, res.status, res.message], [400, 400, "Invalid language"], JSON.stringify(body));
			}
		});
		assert.deepEqual(sent, []);
	});

	test("settings read back the saved language, null when there is none", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.equal((await call("GET", "/api/chess/user/alice", { as: alice })).settings.language, null);
		await call("PUT", "/api/user/settings/language", { as: alice, body: { language: "es" } });
		assert.equal((await call("GET", "/api/chess/user/alice", { as: alice })).settings.language, "es");
	});

	test("the general settings save leaves the language alone", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("PUT", "/api/user/settings/language", { as: alice, body: { language: "es" } });
		let res;
		const sent = await settingsSaves(async () => { res = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500, language: "en" } }); });
		assert.equal(res.http, 200);
		assert.deepEqual(res.settings, { ai_level: 1500, ai_color: "alternate", friend_color: "alternate" });
		assert.equal(sent.length, 1);
		assert.ok(!("language" in sent[0]), JSON.stringify(sent[0]));
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).language, "es");
	});
});

/* ---------------------------------------------------------------- */
// Delete My Data
/* ---------------------------------------------------------------- */

describe("delete my data", () => {
	test("forfeits the open games, declines the invites they got, then deletes the row", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const carol = player("carol");
		const gameId = await friendGame(alice, bob); // ALICE IS WHITE
		const aiGame = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const carolsInvite = await call("POST", "/api/chess/invite", { as: carol, body: { opponent_username: await named(alice) } });

		const deleted = await call("DELETE", "/api/user", { as: alice });
		assert.equal(deleted.status, 200);

		const friend = await call("GET", `/api/chess/game/${gameId}`, { as: bob });
		assert.equal(friend.state, "CLOSED");
		assert.equal(friend.winner, "b"); // BOB WINS THE FORFEIT
		assert.equal(friend.reason, "forfeit");
		assert.deepEqual(list(peek("user_db", "bob"), "closed_games"), [gameId]); // BOB'S LISTS STILL HAVE THE GAME

		assert.equal(peek("chess_db", aiGame.game_id).state.S, "CLOSED");
		assert.ok(peek("chess_db", aiGame.game_id).expireAt); // THE LISTS THAT FIND IT ARE GONE, SO IT EXPIRES
		assert.equal(peek("chess_db", gameId).expireAt, undefined); // BOB KEEPS THE FINISHED GAME
		assert.equal(peek("chess_db", carolsInvite.game_id), undefined); // DECLINED
		assert.deepEqual((await call("GET", "/api/chess/user/carol", { as: carol })).sent_invite, null);
		assert.equal(peek("user_db", "alice"), undefined);
	});

	test("deletes the Auth0 login, and the opponent's finished game shows no name", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const gameId = await friendGame(alice, bob); // ALICE IS WHITE
		assert.equal(peek("chess_db", gameId).white_name.S, "Alice");

		assert.equal((await call("DELETE", "/api/user", { as: alice })).http, 200);

		assert.equal(hasAuth0User(alice), false);
		assert.equal(hasAuth0User(bob), true);
		assert.equal(peek("chess_db", gameId).white_name.S, "Deleted player");
		assert.equal(peek("chess_db", gameId).black_name.S, "Bob");
		const home = await call("GET", "/api/chess/user/bob", { as: bob });
		assert.equal(home.closed_game_list[0].opponent_name, "Deleted player");
		assert.equal(home.closed_game_list[0].winner, "b");
	});

	test("Auth0 refusing the delete changes nothing, so it can be pressed again", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const gameId = await friendGame(alice, bob);
		auth0WillRefuseDeletes();

		assert.equal((await call("DELETE", "/api/user", { as: alice })).http, 500);
		assert.equal(peek("chess_db", gameId).state.S, "OPEN");
		assert.ok(peek("user_db", "alice"));
		assert.equal(hasAuth0User(alice), true);
	});

	test("cancels the invite they sent", async () => {
		const alice = player("alice");
		const carol = player("carol");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(carol) } });

		await call("DELETE", "/api/user", { as: alice });
		assert.equal(peek("chess_db", invite.game_id), undefined);
		assert.deepEqual(list(peek("user_db", "carol"), "requested_games"), []);
	});

	test("a row made after the delete starts fresh", async () => {
		const alice = player("alice");
		await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 2600 } });
		await call("DELETE", "/api/user", { as: alice });

		const game = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		assert.equal(game.status, 200);
		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.deepEqual(home.settings, { ai_level: 1300, ai_color: "alternate", friend_color: "alternate", status_display: "effects", chat: "on", ...NOTIFY_DEFAULTS, language: null, theme: null }); // THE OLD SETTINGS WENT WITH THE ROW
	});
});
