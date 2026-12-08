/*
 *  authPages.test.js  --  chess server tests
 *	/login & /signup: one page (login.html) holds sign in & create account, so a guest gets it on both paths.
 *	A signed in player goes to ?returnTo= (only paths on this site) or Home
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

describe("the sign in and create account page", () => {
	test("signed out /login gets login.html", async () => {
		await page("/login");
		assert.equal(sentPage, "login.html");
	});

	test("signed out /signup gets login.html", async () => {
		await page("/signup");
		assert.equal(sentPage, "login.html");
	});

	test("signed in /login goes to returnTo", async () => {
		assert.equal((await page("/login?returnTo=/friends", { as: player("carol") })).location, "/friends");
		assert.equal(sentPage, null);
	});

	test("signed in /signup goes to returnTo", async () => {
		assert.equal((await page("/signup?returnTo=/friends", { as: player("carol") })).location, "/friends");
		assert.equal(sentPage, null);
	});

	test("signed in /signup with an outside returnTo goes Home", async () => {
		assert.equal((await page(`/signup?returnTo=${encodeURIComponent("https://evil.example")}`, { as: player("carol") })).location, "/");
		assert.equal(sentPage, null);
	});
});
