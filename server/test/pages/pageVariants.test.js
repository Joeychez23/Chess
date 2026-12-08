/*
 *  pageVariants.test.js  --  chess server tests
 *	The site bar's build values per page (client/webpack.config.js) & the signed in copies of the legal pages:
 *	/privacy, /terms & /licenses send the -signed-in.html copy to a signed in player, the plain one to a guest
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const testServer = require("../helpers/server.js");
const { page, player } = testServer;
const { siteBar, siteMenuFoot, boardBar } = require("../../../client/src/js/pages/utils/siteBar.js");

describe("each page's site bar values in the webpack config", () => {
	const plugins = require("../../../client/webpack.config.js")({}, { mode: "development" }).plugins
		.filter((plugin) => plugin.constructor.name == "HtmlWebpackPlugin");
	const options = (filename) => plugins.find((plugin) => plugin.userOptions.filename == filename).userOptions;
	const expected = {
		"home.html": [true, "home"], "guest.html": [false, "home"], "join.html": [true, null], "leaderboard.html": [true, "leaderboard"], "friends.html": [true, "friends"],
		"live.html": [true, "live"], "experimental.html": [true, null], "profile.html": [true, null], "reports.html": [true, null], "settings.html": [true, "settings"],
		"login.html": [false, "login"], "signup.html": [false, null], "privacy.html": [false, null], "terms.html": [false, null],
		"licenses.html": [false, null], "unsubscribe.html": [false, null],
		"privacy-signed-in.html": [true, null], "terms-signed-in.html": [true, null], "licenses-signed-in.html": [true, null],
	};

	for (const [filename, [signedIn, current]] of Object.entries(expected)) {
		test(`${filename} is built signed ${signedIn ? "in" : "out"} with current ${current}`, () => {
			const { templateParameters } = options(filename);
			assert.deepEqual(templateParameters, { siteBar, siteMenuFoot, signedIn, current });
		});
	}

	test("the signed in legal copies use the same template & bundle as the plain ones", () => {
		for (const name of ["privacy", "terms", "licenses"]) {
			const plain = options(`${name}.html`), signedIn = options(`${name}-signed-in.html`);
			assert.equal(signedIn.template, plain.template);
			assert.deepEqual(signedIn.chunks, plain.chunks);
		}
	});

	test("unsubscribe has no signed in copy (the page makes no signed in calls)", () => {
		assert.equal(plugins.some((plugin) => plugin.userOptions.filename == "unsubscribe-signed-in.html"), false);
	});

	test("the board pages get their own bar & their current page, not the site bar", () => {
		const current = { "play.html": null, "analysis.html": "analysis", "puzzles.html": "puzzles" };
		for (const [filename, page] of Object.entries(current)) { assert.deepEqual(options(filename).templateParameters, { boardBar, current: page }); }
	});
});

describe("the legal pages pick their copy by session", () => {
	let server;
	let sentPage; // THE SERVER TESTS DON'T BUILD client/dist
	const sendFile = express.response.sendFile;
	before(async () => {
		server = await testServer.start();
		express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
	});
	after(() => { express.response.sendFile = sendFile; testServer.reset(); server.close(); });
	beforeEach(() => { testServer.reset(); sentPage = null; });

	for (const name of ["privacy", "terms", "licenses"]) {
		test(`/${name} sends ${name}.html to a guest`, async () => {
			assert.equal((await page(`/${name}`)).http, 200);
			assert.equal(sentPage, `${name}.html`);
		});

		test(`/${name} sends ${name}-signed-in.html to a signed in player`, async () => {
			assert.equal((await page(`/${name}`, { as: player("alice") })).http, 200);
			assert.equal(sentPage, `${name}-signed-in.html`);
		});
	}

	test("/unsubscribe sends unsubscribe.html signed in or out", async () => {
		await page("/unsubscribe");
		assert.equal(sentPage, "unsubscribe.html");
		await page("/unsubscribe", { as: player("alice") });
		assert.equal(sentPage, "unsubscribe.html");
	});
});
