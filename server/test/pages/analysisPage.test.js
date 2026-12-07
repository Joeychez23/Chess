/*
 *  analysisPage.test.js  --  chess server tests
 *	The analysis board (/analysis, /analysis/:gameId) & the licenses page (/licenses): real requests through the page routes & the data service.
 *	/analysis & /licenses are for anyone, a game's analysis needs a signed in player & a finished game (the same checks as /replay/:gameId)
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const http = require("node:http");
const express = require("express");
const testServer = require("../helpers/server.js");
const config = require("../../config");
const { call, page, player, named } = testServer;

let server;
let sentPage; // THE PAGE A ROUTE SENT, THE SERVER TESTS DON'T BUILD client/dist
const sendFile = express.response.sendFile;
before(async () => {
	server = await testServer.start();
	express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
});
after(() => { express.response.sendFile = sendFile; testServer.reset(); server.close(); });
beforeEach(() => { testServer.reset(); sentPage = null; });

describe("the analysis page", () => {
	test("/analysis is sent to a signed out visitor", async () => {
		const res = await page("/analysis");
		assert.equal(res.http, 200);
		assert.equal(sentPage, "analysis.html");
	});

	test("/analysis/:gameId sends a signed out visitor to sign in and back", async () => {
		assert.equal((await page("/analysis/abc?ply=12")).location, "/api/auth/resume?returnTo=%2Fanalysis%2Fabc%3Fply%3D12");
	});

	test("a game that is still going opens its live board, not the analysis board", async () => {
		const alice = player("alice");
		const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		assert.equal((await page(`/analysis/${open.game_id}`, { as: alice })).location, `/play/${open.game_id}`);
	});

	test("an invite goes to /friends", async () => {
		const [alice, bob] = [player("alice"), player("bob")];
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		assert.equal((await page(`/analysis/${invite.game_id}`, { as: bob })).location, "/friends");
	});

	test("a finished game opens the analysis board", async () => {
		const alice = player("alice");
		const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
		const res = await page(`/analysis/${open.game_id}`, { as: alice });
		assert.equal(res.location, null);
		assert.equal(sentPage, "analysis.html");
	});
});

describe("the licenses page", () => {
	test("/licenses is sent to anyone", async () => {
		const res = await page("/licenses");
		assert.equal(res.http, 200);
		assert.equal(sentPage, "licenses.html");
	});
});

describe("cross-origin isolation of the analysis page", () => {
	const coep = (res) => res.headers.get("cross-origin-embedder-policy");
	// A BROWSER'S REVALIDATION (fetch() ADDS Cache-Control: no-cache TO A CONDITIONAL REQUEST, SO IT NEVER GETS A 304)
	const revalidate = (url, headers) => new Promise((resolve, reject) => {
		http.get({ host: "127.0.0.1", port: server.address().port, path: url, headers }, (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject);
	});

	test("with isolation on, the analysis page carries COEP and no other page or API route does", async () => {
		config.analysisIsolated = true;
		try {
			assert.equal(coep(await page("/analysis")), "require-corp");
			const alice = player("alice");
			const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
			await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
			const finished = await page(`/analysis/${open.game_id}`, { as: alice });
			assert.equal(sentPage, "analysis.html");
			assert.equal(coep(finished), "require-corp");
			assert.equal(coep(await page("/")), null);
			assert.equal(coep(await page("/play")), null);
			assert.equal(coep(await page(`/replay/${open.game_id}`, { as: alice })), null); // THE SAME play.html TEMPLATE, NOT ISOLATED
			assert.equal(coep(await page("/licenses")), null);
			assert.equal(coep(await testServer.send("GET", "/api/chess/levels", {})), null);
		} finally { config.analysisIsolated = false; }
	});

	test("the analysis page is never revalidated from the cache, so turning isolation off reaches a returning visitor", async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
		const file = path.join(dir, "page.html");
		fs.writeFileSync(file, "<!doctype html>");
		express.response.sendFile = function (_, options, done) { return sendFile.call(this, file, options, done); }; // THE REAL sendFile, ON A STAND-IN PAGE
		try {
			config.analysisIsolated = true;
			const on = await page("/analysis");
			assert.equal(on.headers.get("cross-origin-embedder-policy"), "require-corp");
			assert.equal(on.headers.get("cache-control"), "no-store");
			assert.equal(on.headers.get("last-modified"), null);
			const other = await page("/licenses"); // EVERY OTHER PAGE KEEPS ITS VALIDATORS
			config.analysisIsolated = false;
			const off = await revalidate("/analysis", { "If-None-Match": on.headers.get("etag"), "If-Modified-Since": other.headers.get("last-modified") }); // THE CACHED COPY'S VALIDATORS
			assert.equal(off.statusCode, 200); // A CACHED COPY WITH COEP IS REPLACED, NOT KEPT BY A 304
			assert.equal(off.headers["cross-origin-embedder-policy"], undefined);
			assert.equal((await revalidate("/licenses", { "If-None-Match": other.headers.get("etag") })).statusCode, 304);
			assert.match(other.headers.get("cache-control"), /max-age=0/);
		} finally {
			config.analysisIsolated = false;
			express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	test("a finished game's analysis page is never revalidated from the cache either", async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
		const file = path.join(dir, "page.html");
		fs.writeFileSync(file, "<!doctype html>");
		express.response.sendFile = function (_, options, done) { return sendFile.call(this, file, options, done); };
		try {
			const alice = player("alice");
			const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
			await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
			const res = await page(`/analysis/${open.game_id}`, { as: alice });
			assert.equal(res.http, 200);
			assert.equal(res.headers.get("cache-control"), "no-store");
		} finally {
			express.response.sendFile = function (file) { sentPage = path.basename(file); return this.status(200).end(); };
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});

	test("with isolation off, the analysis page carries no COEP", async () => {
		assert.equal(config.analysisIsolated, false); // THE DEFAULT: ANALYSIS_ISOLATED ISN'T SET IN THE TESTS
		assert.equal(coep(await page("/analysis")), null);
		assert.equal(coep(await page("/")), null);
	});
});
