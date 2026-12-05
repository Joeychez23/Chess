/*
 *  themeSettings.test.js  --  data service tests
 *	Theme Setting (controllers/userController.js saveSettings, utils/games.js isThemeName)
 *  The board & piece theme a player saves on their row, and the theme name check the chess server shares
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const service = require("../helpers/service.js");
const { call, player, peek } = service;

let server;
before(async () => { server = await service.start(); });
after(() => server.close());
beforeEach(() => service.reset());

const alice = player("alice");

describe("theme setting", () => {
	test("the settings route keeps the theme", async () => {
		await call("POST", "/users/me/settings", { as: alice, body: { chat: "quick" } });
		const saved = await call("POST", "/users/me/settings", { as: alice, body: { theme: "club" } });
		assert.equal(saved.http, 200, saved.message);
		const stored = JSON.parse(peek("user_db", "alice").settings.S);
		assert.equal(stored.theme, "club");
		assert.equal(stored.chat, "quick"); // THE OTHER SETTINGS STAY
	});

	test("a bad theme name is refused", async () => {
		for (const value of ["Bad Name", null]) {
			const refused = await call("POST", "/users/me/settings", { as: alice, body: { theme: value } });
			assert.deepEqual([refused.http, refused.message], [400, "Invalid settings"], String(value));
		}
		assert.equal(peek("user_db", "alice").settings, undefined);
	});

	test("the two games.js copies match", () => {
		const root = path.join(__dirname, "../../..");
		const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
		assert.equal(read("data-service/utils/games.js"), read("server/utils/games.js"));
	});
});
