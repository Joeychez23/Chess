/*
 *  themeSetting.test.js  --  chess server tests
 *	Board & Piece Theme (#153)
 *  PUT /api/user/settings/theme (the account's theme, any id passing isThemeName), the theme in the user payload,
 *  and the Default start settings save leaving it alone
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const { call, player, peek } = testServer;
const { isThemeName } = require("../../utils/games.js");
const { userSettings } = require("../../controllers/chess/chess.shapers.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => testServer.reset());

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
