/*
 *  settings.test.js  --  chess server tests
 *	Account Settings (#39)
 *  The settings page's routes: PUT /api/user/settings (Default start settings, read back by GET /api/chess/user/:userId, with its own rate limit),
 *  PUT /api/user/settings/notify (the six notification switches, #124), PUT /api/user/settings/language (what emails & push are written in, #71),
 *  PUT /api/user/settings/theme (the account's board & piece theme, #153), PUT /api/user/settings/status-display (only { status_display },
 *  once every 5 minutes per player), PUT /api/user/settings/chat (the chat setting, #107) and DELETE /api/user
 *  (Delete my data: leave every game, then the user_db row goes). Each save sends the data service only its own fields
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, callBody, send, player, named, peek, poke, ourOrigin, auth0WillRefuseDeletes, hasAuth0User, dataServiceBodies, recordDataService } = testServer;
const { friendGame } = require("../helpers/games.js");
const { useConfig } = require("../helpers/testKit.js");
const config = require("../../config");
const { isThemeName } = require("../../utils/games.js");
const { userSettings } = require("../../controllers/chess/chess.shapers.js");
const { readSettings } = require("../../controllers/chess/index.js");
const { takeTokens, resetLimits, STATUS_DISPLAY_LIMITS, SETTINGS_LIMITS } = require("../../middleware/rateLimit.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

const list = (item, name) => JSON.parse(item[name].S);
const NOTIFY_DEFAULTS = { email_turn: false, email_invite: false, email_deadline: false, push_turn: true, push_invite: true, push_deadline: true }; // EMAIL OFF, PUSH ON (#124)

const SETTINGS_SAVE = "/users/me/settings"; // THE DATA SERVICE'S SETTINGS SAVE, EVERY ROUTE HERE ENDS THERE
const sentThisTest = () => dataServiceBodies(SETTINGS_SAVE); // WHAT EACH SAVE SENT IT THIS TEST
const settingsSaves = (run) => recordDataService(SETTINGS_SAVE, run); // WHAT IT WAS SENT WHILE run() RUNS

/* ---------------------------------------------------------------- */
// Default Start Settings
/* ---------------------------------------------------------------- */

describe("default start settings", () => {
	test("are saved and come back with Home's game lists", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW

		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 2200, ai_color: "b", friend_color: "w" } });
		assert.deepEqual([saved.status, saved.message], [200, "Settings saved"]); // NEVER THE DATA SERVICE'S LINE, IT NAMES THE PLAYER ID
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
		const other = await send("PUT", "/api/chess/user/settings/notify", {}, { headers: { "Content-Type": "application/json", Origin: ourOrigin() }, body: JSON.stringify({ email_invite: true }) });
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
		const gameId = (await friendGame({ white: alice, black: bob })).gameId; // ALICE IS WHITE
		const aiGame = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const carolsInvite = await call("POST", "/api/chess/invite", { as: carol, body: { opponent_username: await named(alice) } });

		const deleted = await call("DELETE", "/api/user", { as: alice });
		assert.equal(deleted.status, 200);

		const friend = await call("GET", `/api/chess/game/${gameId}`, { as: bob });
		assert.equal(friend.state, "CLOSED");
		assert.equal(friend.winner, "b"); // BOB WINS THE FORFEIT
		assert.equal(friend.reason, "forfeit");
		assert.deepEqual(list(peek("user_db", "bob"), "closed_games"), [gameId]); // BOB'S LISTS STILL HAVE THE GAME

		assert.equal(peek("chess_db", aiGame.game_id), undefined); // NOBODY ELSE SEES AN AI GAME, SO IT'S DELETED
		assert.equal(peek("chess_db", gameId).white_player_id.S, "DELETED_PLAYER"); // ALICE'S ID IS OUT OF BOB'S GAME
		assert.equal(peek("chess_db", gameId).expireAt, undefined); // BOB KEEPS THE FINISHED GAME
		assert.equal(peek("chess_db", carolsInvite.game_id), undefined); // DECLINED
		assert.deepEqual((await call("GET", "/api/chess/user/carol", { as: carol })).sent_invite, null);
		assert.equal(peek("user_db", "alice"), undefined);
	});

	test("deletes the Auth0 login, and the opponent's finished game shows no name", async () => {
		const alice = player("alice");
		const bob = player("bob");
		const gameId = (await friendGame({ white: alice, black: bob })).gameId; // ALICE IS WHITE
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
		const gameId = (await friendGame({ white: alice, black: bob })).gameId;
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

/* ---------------------------------------------------------------- */
// Theme
/* ---------------------------------------------------------------- */

describe("theme setting", () => {
	test("isThemeName takes kebab-case ids up to 24 characters", () => {
		for (const value of ["classic", "club", "night-2"]) { assert.equal(isThemeName(value), true, value); }
		for (const value of ["", "A", "../x", "a".repeat(25), 7, null]) { assert.equal(isThemeName(value), false, String(value)); }
	});

	test("PUT /settings/theme saves only the theme", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW
		let ok;
		const sent = await settingsSaves(async () => { ok = await call("PUT", "/api/user/settings/theme", { as: alice, body: { theme: "club" } }); });
		assert.deepEqual([ok.http, ok.status, ok.theme, ok.message], [200, 200, "club", "Theme saved"]);
		assert.deepEqual(sent, [{ theme: "club" }]);
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).theme, "club");
		assert.equal((await call("PUT", "/api/user/settings/theme", { body: { theme: "club" } })).http, 401);
	});

	test("a bad or missing theme is refused", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		const sent = await settingsSaves(async () => {
			for (const body of [{}, { theme: "../x" }, { theme: 3 }]) {
				const res = await call("PUT", "/api/user/settings/theme", { as: alice, body });
				assert.deepEqual([res.http, res.status, res.message], [400, 400, "Invalid theme"], JSON.stringify(body));
			}
		});
		assert.deepEqual(sent, []);
	});

	test("the user payload carries the saved theme or null", async () => {
		assert.equal(userSettings({ settings: '{"theme":"club"}' }).theme, "club");
		assert.equal(userSettings({ settings: '{"theme":"<img>"}' }).theme, null);
		assert.equal(userSettings({}).theme, null);

		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("PUT", "/api/user/settings/theme", { as: alice, body: { theme: "club" } });
		assert.equal((await call("GET", "/api/chess/user/alice", { as: alice })).settings.theme, "club");
	});

	test("saving the start settings does not send the theme", async () => {
		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } });
		await call("PUT", "/api/user/settings/theme", { as: alice, body: { theme: "club" } });
		let res;
		const sent = await settingsSaves(async () => { res = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500, theme: "olympus" } }); });
		assert.equal(res.http, 200);
		assert.equal(sent.length, 1);
		assert.ok(!("theme" in sent[0]), JSON.stringify(sent[0]));
		assert.equal(JSON.parse(peek("user_db", "alice").settings.S).theme, "club");
	});
});

/* ---------------------------------------------------------------- */
// Status Display
/* ---------------------------------------------------------------- */

describe("status display", () => {
	test("is saved once, a second save within 5 minutes gets a 429", async () => {
		const alice = player("alice");
		const first = await call("PUT", "/api/user/settings/status-display", { as: alice, body: { status_display: "badges" } });
		assert.equal(first.http, 200);
		assert.deepEqual(first.settings, { status_display: "badges" });
		assert.equal(first.message, "Settings saved");
		assert.deepEqual(sentThisTest(), [{ status_display: "badges" }]); // ONLY ITS OWN FIELD, THE DATA SERVICE MERGES IT

		const second = await call("PUT", "/api/user/settings/status-display", { as: alice, body: { status_display: "effects" } });
		assert.equal(second.http, 429);
		assert.equal(second.status, 429);
		assert.ok(second.retry_after);
		assert.equal(sentThisTest().length, 1);
	});

	test("anything but effects or badges gets a 400, and nothing is sent", async () => {
		const alice = player("alice");
		for (const body of [{ status_display: "purple" }, {}, { status_display: ["badges"] }]) {
			const refused = await call("PUT", "/api/user/settings/status-display", { as: alice, body });
			assert.equal(refused.http, 400);
			assert.equal(refused.status, 400);
		}
		assert.deepEqual(sentThisTest(), []);
	});

	test("a 400 spends no token, so a valid save right after it is saved", async () => {
		const alice = player("alice");
		assert.equal((await call("PUT", "/api/user/settings/status-display", { as: alice, body: { status_display: "Badges" } })).http, 400);
		assert.equal((await call("PUT", "/api/user/settings/status-display", { as: alice, body: { status_display: "badges" } })).http, 200);
		assert.deepEqual(sentThisTest(), [{ status_display: "badges" }]);
	});

	test("needs a signed in player", async () => {
		assert.equal((await call("PUT", "/api/user/settings/status-display", { body: { status_display: "badges" } })).http, 401);
	});

	test("readSettings defaults it to effects, and a stored badges comes back with Home's settings", async () => {
		assert.equal(readSettings({}).status_display, "effects");
		assert.equal(readSettings({ status_display: "nope" }).status_display, "effects");
		assert.equal(readSettings({ status_display: "badges" }).status_display, "badges");

		const alice = player("alice");
		await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w" } }); // SO SHE HAS A ROW
		poke("user_db", "alice", { settings: { S: JSON.stringify({ ai_level: 1500, status_display: "badges" }) } });
		const home = await call("GET", "/api/chess/user/alice", { as: alice });
		assert.equal(home.settings.status_display, "badges");
		assert.equal(home.settings.ai_level, 1500);
	});
});

describe("default start settings", () => {
	test("never send status_display, so saving them can't overwrite it", async () => {
		const alice = player("alice");
		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 2200, ai_color: "b", friend_color: "w", status_display: "badges" } });
		assert.equal(saved.http, 200);
		assert.deepEqual(sentThisTest(), [{ ai_level: 2200, ai_color: "b", friend_color: "w" }]);
		assert.deepEqual(saved.settings, { ai_level: 2200, ai_color: "b", friend_color: "w" });
	});

	test("the 11th save within a minute gets a 429", async () => {
		const alice = player("alice");
		for (let i = 0; i < 10; i++) { assert.equal((await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500 } })).http, 200); }
		const limited = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500 } });
		assert.equal(limited.http, 429);
		assert.equal(limited.status, 429);
		assert.equal(sentThisTest().length, 10);
	});
});

describe("refills", () => { // LITERAL TIMES, SO A CHANGED refillMs FAILS HERE (cards/statusPref.js SENDS ONE EVERY 5 MINUTES + 10 SECONDS)
	beforeEach(() => resetLimits());

	test("status display: one save, then the next token comes back at exactly 5 minutes", () => {
		const keys = { statusDisplaySession: "user:alice" };
		assert.equal(takeTokens(keys, 0, STATUS_DISPLAY_LIMITS).ok, true);
		assert.equal(takeTokens(keys, 0, STATUS_DISPLAY_LIMITS).ok, false);
		const early = takeTokens(keys, 299999, STATUS_DISPLAY_LIMITS);
		assert.equal(early.ok, false);
		assert.equal(Math.round(early.retryMs), 1);
		assert.equal(takeTokens(keys, 300000, STATUS_DISPLAY_LIMITS).ok, true);
		assert.equal(takeTokens(keys, 300000, STATUS_DISPLAY_LIMITS).ok, false);
	});

	test("settings: 10 saves, the 11th refused, then one token back every 6 seconds", () => {
		const keys = { settingsSession: "user:alice" };
		for (let i = 0; i < 10; i++) { assert.equal(takeTokens(keys, 0, SETTINGS_LIMITS).ok, true); }
		assert.equal(takeTokens(keys, 0, SETTINGS_LIMITS).ok, false);
		assert.equal(takeTokens(keys, 5999, SETTINGS_LIMITS).ok, false);
		assert.equal(takeTokens(keys, 6000, SETTINGS_LIMITS).ok, true);
		assert.equal(takeTokens(keys, 6000, SETTINGS_LIMITS).ok, false);
	});
});

/* ---------------------------------------------------------------- */
// Chat Setting
/* ---------------------------------------------------------------- */

describe("the chat setting", () => {
	useConfig(config, { chatEnabled: true }); // AS IN chat.test.js
	const saveChat = (who, chat) => callBody("PUT", "/api/user/settings/chat", { as: who, body: { chat } });
	const savedSettings = async (who) => (await call("GET", `/api/chess/user/${who.id}`, { as: who })).settings;

	test("PUT /api/user/settings/chat saves on, quick and off and refuses anything else with 400", async () => {
		const alice = player("alice");
		await named(alice);
		assert.equal((await savedSettings(alice)).chat, "on");
		for (const chat of ["quick", "off", "on"]) {
			assert.deepEqual(await saveChat(alice, chat), { http: 200, status: 200, settings: { chat }, message: "Settings saved" });
			assert.equal((await savedSettings(alice)).chat, chat);
		}
		for (const chat of ["loud", "", null, 1]) {
			const refused = await saveChat(alice, chat);
			assert.deepEqual([refused.http, refused.status], [400, 400], String(chat));
		}
		assert.equal((await savedSettings(alice)).chat, "on");
	});

	test("saving the default start settings keeps the saved chat setting", async () => {
		const alice = player("alice");
		await named(alice);
		assert.equal((await saveChat(alice, "off")).status, 200);
		const saved = await call("PUT", "/api/user/settings", { as: alice, body: { ai_level: 1500, ai_color: "w", friend_color: "b", chat: "on" } });
		assert.equal(saved.status, 200);
		assert.ok(!("chat" in saved.settings));
		const settings = await savedSettings(alice);
		assert.equal(settings.chat, "off");
		assert.equal(settings.ai_level, 1500);
	});
});
