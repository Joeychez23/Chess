/*
 *  securityHeaders.test.js  --  chess server tests
 *	Security Headers (server/middleware/securityHeaders.js, #191)
 *  Every response has the CSP (this site & the assets domain, no framing), nosniff & Referrer-Policy, no
 *  X-Powered-By, & HSTS only in production
 *
 */

require("../helpers/env.js");
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setConfig } = require("../helpers/testKit.js");
const testServer = require("../helpers/server.js");
const config = require("../../config");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const express = require("express");
const { contentSecurityPolicy } = require("../../middleware/securityHeaders.js");
const { staticBuild } = require("../../app.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });

const headersOf = async (path) => (await testServer.send("GET", path, {})).headers;

/**
 * @description Serves a stand-in client/dist (sw.js, main.js & the engine files) as index.js does, for the test given its base URL
 */
async function withBuild(run) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dist-"));
	fs.writeFileSync(path.join(dir, "sw.js"), "self.addEventListener('push', () => {});");
	fs.writeFileSync(path.join(dir, "main.js"), "1");
	fs.mkdirSync(path.join(dir, "engine"));
	for (const file of ["stockfish-19.js", "stockfish-19.wasm", "stockfish-19-single.js"]) { fs.writeFileSync(path.join(dir, "engine", file), "1"); }
	fs.mkdirSync(path.join(dir, "images", "engine"), { recursive: true });
	fs.writeFileSync(path.join(dir, "images", "engine", "a.png"), "1"); // A FOLDER NAMED engine THAT ISN'T THE ENGINE'S
	const app = express().use(staticBuild(dir)); // AS index.js SERVES client/dist (app.js)
	const listener = http.createServer(app).listen(0, "127.0.0.1");
	await new Promise((resolve) => listener.once("listening", resolve));
	try { await run(`http://127.0.0.1:${listener.address().port}`); }
	finally {
		listener.close();
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

describe("security headers", () => {
	test("a response has every header & no X-Powered-By", async () => {
		const res = await testServer.send("GET", "/api/chess/levels", {}); // A 200 THAT DOESN'T NEED client/dist (CI DOESN'T BUILD THE CLIENT)
		assert.equal(res.http, 200);
		const h = res.headers;
		assert.ok(h, "send() returns the response headers");
		assert.equal(h.get("x-powered-by"), null);
		assert.match(h.get("content-security-policy"), /frame-ancestors 'none'/);
		assert.equal(h.get("x-frame-options"), "DENY");
		assert.equal(h.get("x-content-type-options"), "nosniff");
		assert.equal(h.get("referrer-policy"), "strict-origin-when-cross-origin");
	});

	test("an unknown API route has them too", async () => {
		const h = await headersOf("/api/nothing-here");
		assert.equal(h.get("x-frame-options"), "DENY");
		assert.equal(h.get("x-content-type-options"), "nosniff");
	});

	test("the CSP allows this site's scripts, styles & fonts only, & the assets domain", () => {
		const csp = contentSecurityPolicy();
		const assets = new URL(config.assetsUrl).origin;
		assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'(;|$)/); // WASM ONLY (THE 3D PIECES' DECODER), NO JS eval
		assert.ok(csp.includes(`img-src 'self' data: ${assets}`));
		assert.ok(csp.includes(`media-src 'self' ${assets}`));
		assert.match(csp, /style-src 'self' 'unsafe-inline'(;|$)/);
		assert.match(csp, /font-src 'self'(;|$)/);
		assert.doesNotMatch(csp, /fonts\.googleapis|fonts\.gstatic/); // THE FONT IS BUNDLED, NOTHING LOADS FROM GOOGLE FONTS
		assert.ok(csp.includes(`connect-src 'self' ${assets}`));
		assert.match(csp, /object-src 'none'/);
	});

	test("a relative CHESS_ASSETS_URL only allows this site", (t) => {
		setConfig(t, config, { assetsUrl: "." });
		assert.match(contentSecurityPolicy(), /img-src 'self' data:;/);
	});

	test("HSTS only in production", async (t) => {
		assert.equal((await headersOf("/play")).get("strict-transport-security"), null);
		setConfig(t, config, { isProduction: true });
		assert.equal((await headersOf("/play")).get("strict-transport-security"), "max-age=31536000; includeSubDomains");
	});
});

describe("push worker", () => {
	test("the policy allows a same-origin worker and manifest", () => {
		const csp = contentSecurityPolicy();
		assert.match(csp, /worker-src 'self'(;|$)/);
		assert.match(csp, /manifest-src 'self'(;|$)/);
	});

	test("with isolation off, nothing carries COEP, and the pages may run a same-site WASM worker", async () => {
		const csp = contentSecurityPolicy();
		assert.match(csp, /worker-src 'self'(;|$)/); // THE ANALYSIS BOARD'S STOCKFISH WORKER, /engine/stockfish-19-single.js
		assert.match(csp, /'wasm-unsafe-eval'/);
		assert.equal(config.analysisIsolated, false); // THE DEFAULT
		assert.equal((await headersOf("/api/chess/levels")).get("cross-origin-embedder-policy"), null); // THE SINGLE-THREADED BUILD NEEDS NO SharedArrayBuffer
		assert.equal((await headersOf("/play")).get("cross-origin-embedder-policy"), null);
		await withBuild(async (base) => {
			assert.equal((await fetch(`${base}/engine/stockfish-19.js`)).headers.get("cross-origin-embedder-policy"), null);
			assert.equal((await fetch(`${base}/engine/stockfish-19-single.js`)).headers.get("cross-origin-embedder-policy"), null);
		});
	});

	test("with isolation on, the engine files carry COEP and the other files don't", async (t) => {
		setConfig(t, config, { analysisIsolated: true });
		await withBuild(async (base) => {
			for (const file of ["stockfish-19.js", "stockfish-19.wasm", "stockfish-19-single.js"]) {
				assert.equal((await fetch(`${base}/engine/${file}`)).headers.get("cross-origin-embedder-policy"), "require-corp", file); // A WORKER'S SCRIPT NEEDS IT TOO
			}
			assert.equal((await fetch(`${base}/main.js`)).headers.get("cross-origin-embedder-policy"), null);
			assert.equal((await fetch(`${base}/sw.js`)).headers.get("cross-origin-embedder-policy"), null);
			assert.equal((await fetch(`${base}/images/engine/a.png`)).headers.get("cross-origin-embedder-policy"), null);
		});
	});

	test("/sw.js is served with no long-lived cache", async () => {
		await withBuild(async (base) => {
			assert.equal((await fetch(`${base}/sw.js`)).headers.get("cache-control"), "no-cache");
			assert.notEqual((await fetch(`${base}/main.js`)).headers.get("cache-control"), "no-cache");
		});
	});
});
