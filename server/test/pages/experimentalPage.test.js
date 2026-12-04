/*
 *  experimentalPage.test.js  --  chess server tests
 *	The /experimental page (Chess Cards): signed in players get experimental.html, signed out ones sign in first & come back
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const express = require("express");
const testServer = require("../helpers/server.js");
const { page, player } = testServer;

let server;
let sentPage; // THE PAGE A ROUTE SENT, THE SERVER TESTS DON'T BUILD client/dist
const sendFile = express.response.sendFile;
before(async () => {
	server = await testServer.start();
	express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
});
after(() => { express.response.sendFile = sendFile; testServer.reset(); server.close(); });
beforeEach(() => { testServer.reset(); sentPage = null; });

describe("the experimental page", () => {
	test("signed out goes through sign in and comes back", async () => {
		assert.equal((await page("/experimental")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/experimental")}`);
		assert.equal(sentPage, null);
	});

	test("signed in gets experimental.html", async () => {
		await page("/experimental", { as: player("carol") });
		assert.equal(sentPage, "experimental.html");
	});
});
