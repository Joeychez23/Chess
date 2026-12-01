/*
 *  securityHeaders.test.js  --  chess server tests
 *	Security Headers (server/middleware/securityHeaders.js, #191)
 *  Every response has the CSP (this site, the assets domain & Google Fonts, no framing), nosniff & Referrer-Policy, no
 *  X-Powered-By, & HSTS only in production
 *
 */

require("../helpers/env.js");
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const config = require("../../config");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const express = require("express");
const { contentSecurityPolicy, staticHeaders } = require("../../middleware/securityHeaders.js");

let server;
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });

const headersOf = async (path) => (await testServer.send("GET", path, {})).headers;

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
		assert.equal(h.get("x-frame-options"), "DENY"); // EXPRESS'S OWN 404 SWAPS IN AN EVEN STRICTER CSP (default-src 'none')
		assert.equal(h.get("x-content-type-options"), "nosniff");
	});

	test("the CSP allows this site's scripts only, the assets domain & Google Fonts", () => {
		const csp = contentSecurityPolicy();
		const assets = new URL(config.assetsUrl).origin;
		assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'(;|$)/); // WASM ONLY (THE 3D PIECES' DECODER), NO JS eval
		assert.ok(csp.includes(`img-src 'self' data: ${assets}`));
		assert.ok(csp.includes(`media-src 'self' ${assets}`));
		assert.match(csp, /style-src [^;]*https:\/\/fonts\.googleapis\.com/);
		assert.match(csp, /font-src [^;]*https:\/\/fonts\.gstatic\.com/);
		assert.ok(csp.includes(`connect-src 'self' ${assets}`));
		assert.match(csp, /object-src 'none'/);
	});

	test("a relative CHESS_ASSETS_URL only allows this site", () => {
		const saved = config.assetsUrl;
		config.assetsUrl = ".";
		try { assert.match(contentSecurityPolicy(), /img-src 'self' data:;/); }
		finally { config.assetsUrl = saved; }
	});

	test("HSTS only in production", async () => {
		assert.equal((await headersOf("/play")).get("strict-transport-security"), null);
		config.isProduction = true;
		try { assert.equal((await headersOf("/play")).get("strict-transport-security"), "max-age=31536000; includeSubDomains"); }
		finally { config.isProduction = false; }
	});
});

describe("push worker", () => {
	test("the policy allows a same-origin worker and manifest", () => {
		const csp = contentSecurityPolicy();
		assert.match(csp, /worker-src 'self'(;|$)/);
		assert.match(csp, /manifest-src 'self'(;|$)/);
	});

	test("/sw.js is served with no long-lived cache", async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sw-"));
		fs.writeFileSync(path.join(dir, "sw.js"), "self.addEventListener('push', () => {});");
		fs.writeFileSync(path.join(dir, "main.js"), "1");
		const app = express().use(express.static(dir, { index: false, setHeaders: staticHeaders })); // AS index.js SERVES client/dist
		const listener = http.createServer(app).listen(0, "127.0.0.1");
		await new Promise((resolve) => listener.once("listening", resolve));
		try {
			const base = `http://127.0.0.1:${listener.address().port}`;
			assert.equal((await fetch(`${base}/sw.js`)).headers.get("cache-control"), "no-cache");
			assert.notEqual((await fetch(`${base}/main.js`)).headers.get("cache-control"), "no-cache");
		} finally {
			listener.close();
			fs.rmSync(dir, { recursive: true, force: true });
		}
	});
});
