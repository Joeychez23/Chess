/*
 *  pageVariants.test.js  --  chess server tests
 *	The site bar's build values per page (client/webpack.config.js). The legal pages' signed in copies are in pageRoutes.test.js
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { siteBar, siteMenuFoot, boardBar } = require("../../../client/src/js/pages/utils/siteBar.js");

describe("each page's site bar values in the webpack config", () => {
	const plugins = require("../../../client/webpack.config.js")({}, { mode: "development" }).plugins
		.filter((plugin) => plugin.constructor.name == "HtmlWebpackPlugin");
	const options = (filename) => plugins.find((plugin) => plugin.userOptions.filename == filename).userOptions;
	const expected = {
		"home.html": [true, "home"], "guest.html": [false, "home"], "join.html": [true, null], "leaderboard.html": [true, "leaderboard"], "friends.html": [true, "friends"],
		"live.html": [true, "live"], "experimental.html": [true, null], "profile.html": [true, null], "reports.html": [true, null], "settings.html": [true, "settings"],
		"login.html": [false, "login"], "privacy.html": [false, null], "terms.html": [false, null],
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
