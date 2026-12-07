/*
 *  friendsPage.test.js  --  chess server tests
 *	The /friends page: signed in players get friends.html, signed out ones sign in first & come back. A profile's Challenge opens it
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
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

describe("the friends page", () => {
	test("signed out goes to sign in and back to /friends", async () => {
		assert.equal((await page("/friends")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/friends")}`);
		assert.equal(sentPage, null);
	});

	test("a challenge link keeps its name through sign in", async () => {
		assert.equal((await page("/friends?challenge=bob")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/friends?challenge=bob")}`);
	});

	test("signed in gets friends.html", async () => {
		await page("/friends", { as: player("carol") });
		assert.equal(sentPage, "friends.html");
	});

	test("a profile's Challenge goes to /friends", () => {
		const source = fs.readFileSync(path.join(__dirname, "../../../client/src/js/pages/profile/index.js"), "utf8");
		assert.match(source, /challengeLink\.href = `\/friends\?challenge=\$\{encodeURIComponent\(profile\.username\)\}`;/);
	});
});
