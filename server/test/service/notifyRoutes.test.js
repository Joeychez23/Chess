/*
 *  notifyRoutes.test.js  --  chess server tests
 *	Notify Routes (#84)
 *  /api/notify/key, /api/notify/push(/remove), /api/notify/unsubscribe & the /unsubscribe page (the notify switches are in
 *  pages/settings.test.js, the CSP & /sw.js's cache header in security/securityHeaders.test.js). The data service's push & unsubscribe calls are stubbed
 *  (mock.method on dataClient), so each test sees exactly what the server passed on
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const testServer = require("../helpers/server.js");
const config = require("../../config");
const dataClient = require("../../dataClient.js");
const { takeTokens, resetLimits, PUSH_LIMITS, UNSUBSCRIBE_LIMITS } = require("../../middleware/rateLimit.js");
const { call, send, player, ourOrigin } = testServer;
const { useConfig } = require("../helpers/testKit.js");
const { stubPages } = require("../helpers/pages.js");

const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p256dh-key", auth: "auth-key" } };
const ORIGIN = () => ({ Origin: ourOrigin(), "Content-Type": "application/json" });

let server, saved;
const pages = stubPages(); // THE TESTS DON'T BUILD client/dist: THE PAGE ROUTE'S sendFile ANSWERS 200 & RECORDS THE FILE
before(async () => { server = await testServer.start(); });
after(() => server.close());
beforeEach(() => {
	testServer.reset();
	saved = { push: [], removed: [], unsubscribed: [] };
	mock.method(dataClient, "savePush", async (subscription) => { saved.push.push(subscription); return { status: 200, message: "Saved" }; });
	mock.method(dataClient, "removePush", async (endpoint) => { saved.removed.push(endpoint); return { status: 200, message: "Removed" }; });
	mock.method(dataClient, "unsubscribeEmail", async (playerId) => { saved.unsubscribed.push(playerId); return { status: 200, message: "Saved" }; });
});
afterEach(() => mock.restoreAll());
useConfig(config, { notifySecret: "test-notify-secret-0123456789abcdef0123" });
let pushWas, keyWas; // TESTS SET THESE, PUT BACK AFTER EACH
beforeEach(() => { pushWas = config.pushEnabled; keyWas = config.vapidPublicKey; });
afterEach(() => { config.pushEnabled = pushWas; config.vapidPublicKey = keyWas; });

const tokenFor = (playerId) => require("../../utils/notify/unsubToken.js").makeUnsubToken(playerId);

describe("push routes", () => {
	test("the key route gives the public key, or null with push off, and needs a sign-in", async () => {
		const alice = player("alice");
		config.pushEnabled = true;
		config.vapidPublicKey = "BPublicKey";
		assert.deepEqual(await call("GET", "/api/notify/key", { as: alice }), { http: 200, retry_after: null, status: 200, key: "BPublicKey" });
		config.pushEnabled = false;
		assert.equal((await call("GET", "/api/notify/key", { as: alice })).key, null);
		assert.equal((await call("GET", "/api/notify/key")).http, 401);
	});

	test("a valid subscription is saved for the requester", async () => {
		const alice = player("alice");
		const res = await call("POST", "/api/notify/push", { as: alice, body: { ...SUB, expirationTime: null, extra: "dropped" } });
		assert.equal(res.http, 200);
		assert.deepEqual(saved.push, [SUB]);
	});

	test("an endpoint off the allow-list is 400 Unknown push service and never reaches the data service", async () => {
		const alice = player("alice");
		for (const endpoint of ["http://169.254.169.254/", "https://fcm.googleapis.com.evil.example/x", `https://fcm.googleapis.com/${"a".repeat(5000)}`]) {
			const res = await call("POST", "/api/notify/push", { as: alice, body: { ...SUB, endpoint } });
			assert.equal(res.http, 400, endpoint);
			assert.equal(res.message, "Unknown push service");
		}
		const badKeys = await call("POST", "/api/notify/push", { as: alice, body: { ...SUB, keys: { p256dh: 1, auth: {} } } });
		assert.equal(badKeys.http, 400);
		assert.deepEqual(saved.push, []);
	});

	test("the push routes refuse a request from another origin", async () => {
		const alice = player("alice");
		const cookie = `access_token=${require("../../../data-service/test/helpers/keys.js").sessionToken(alice.user)}`;
		for (const route of ["/api/notify/push", "/api/notify/push/remove"]) {
			const res = await send("POST", route, {}, { headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" }, body: JSON.stringify(SUB) });
			assert.equal(res.http, 403, route);
		}
		assert.deepEqual(saved.push, []);
		assert.deepEqual(saved.removed, []);
	});

	test("removing a subscription passes only its endpoint", async () => {
		const alice = player("alice");
		const res = await call("POST", "/api/notify/push/remove", { as: alice, body: SUB });
		assert.equal(res.http, 200);
		assert.deepEqual(saved.removed, [SUB.endpoint]);
		assert.equal((await call("POST", "/api/notify/push/remove", { as: alice, body: { endpoint: 7 } })).http, 400);
		assert.equal((await call("POST", "/api/notify/push/remove", { body: SUB })).http, 401);
	});

	test("the push check says whether this device's endpoint is saved", async () => {
		const alice = player("alice");
		const checked = [];
		let answer = true;
		mock.method(dataClient, "checkPush", async (endpoint) => { checked.push(endpoint); return { status: 200, saved: answer }; });
		assert.deepEqual(await call("POST", "/api/notify/push/check", { as: alice, body: SUB }), { http: 200, retry_after: null, status: 200, saved: true });
		answer = false;
		assert.deepEqual(await call("POST", "/api/notify/push/check", { as: alice, body: { endpoint: SUB.endpoint } }), { http: 200, retry_after: null, status: 200, saved: false });
		assert.deepEqual(checked, [SUB.endpoint, SUB.endpoint]); // ONLY THE ENDPOINT IS PASSED ON
		const bad = await call("POST", "/api/notify/push/check", { as: alice, body: { endpoint: 7 } });
		assert.deepEqual([bad.http, bad.message], [400, "Invalid subscription"]);
		assert.equal((await call("POST", "/api/notify/push/check", { body: SUB })).http, 401);
		assert.equal(checked.length, 2);
	});

	test("push checks don't spend the tokens a save or remove needs", async () => {
		const alice = player("alice");
		mock.method(dataClient, "checkPush", async () => ({ status: 200, saved: true }));
		for (let i = 0; i < 5; i++) { assert.equal((await call("POST", "/api/notify/push/check", { as: alice, body: SUB })).http, 200); }
		assert.equal((await call("POST", "/api/notify/push", { as: alice, body: SUB })).http, 200);
		assert.equal((await call("POST", "/api/notify/push/remove", { as: alice, body: SUB })).http, 200);
	});

	test("the push check takes 30 at once per player, then refuses", async () => {
		const alice = player("alice");
		mock.method(dataClient, "checkPush", async () => ({ status: 200, saved: true }));
		for (let i = 0; i < 30; i++) { assert.equal((await call("POST", "/api/notify/push/check", { as: alice, body: SUB })).http, 200, `check ${i}`); }
		const limited = await call("POST", "/api/notify/push/check", { as: alice, body: SUB });
		assert.equal(limited.http, 429);
		assert.ok(limited.retry_after);
	});

	test("the push routes take 5 changes at once per player, then refuse", async () => {
		const alice = player("alice");
		for (let i = 0; i < 5; i++) { assert.equal((await call("POST", "/api/notify/push", { as: alice, body: SUB })).http, 200); }
		const limited = await call("POST", "/api/notify/push", { as: alice, body: SUB });
		assert.equal(limited.http, 429);
		assert.ok(limited.retry_after);
	});
});

describe("unsubscribe", () => {
	test("unsubscribe with a good token works signed out, with no Origin header, from the body or the query", async () => {
		const byBody = await send("POST", "/api/notify/unsubscribe", {}, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: tokenFor("alice") }) });
		assert.equal(byBody.http, 200);
		assert.deepEqual(byBody.body, { status: 200, message: "Email notifications are off" });
		const oneClick = await send("POST", `/api/notify/unsubscribe?t=${encodeURIComponent(tokenFor("bob"))}`, {}, { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
		assert.equal(oneClick.http, 200);
		assert.deepEqual(saved.unsubscribed, ["alice", "bob"]);
	});

	test("the email's own link answers the one-click POST too", async () => {
		const res = await send("POST", `/unsubscribe?t=${encodeURIComponent(tokenFor("alice"))}`, {}, { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
		assert.equal(res.http, 200);
		assert.deepEqual(saved.unsubscribed, ["alice"]);
	});

	test("unsubscribe with a bad token is 400 and calls nothing", async () => {
		const good = tokenFor("alice");
		for (const t of ["", "x", `${good}x`, good.slice(0, -2), `${Buffer.from("bob").toString("base64url")}.${good.split(".")[1]}`]) {
			const res = await send("POST", "/api/notify/unsubscribe", {}, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t }) });
			assert.equal(res.http, 400, t);
			assert.equal(res.body.message, "That link isn't valid");
		}
		assert.equal((await send("POST", "/api/notify/unsubscribe", {}, { headers: {} })).http, 400);
		assert.deepEqual(saved.unsubscribed, []);
	});

	test("a link for a player who deleted their data still says email is off", async () => {
		mock.method(dataClient, "unsubscribeEmail", async () => ({ status: 404, message: "Player not found" }));
		const res = await send("POST", "/api/notify/unsubscribe", {}, { headers: ORIGIN(), body: JSON.stringify({ t: tokenFor("gone") }) });
		assert.equal(res.http, 200);
	});

	test("an unsubscribe the data service fails with 500 is answered 500, not 200", async () => {
		mock.method(dataClient, "unsubscribeEmail", async () => ({ status: 500, message: "Settings changed too often" }));
		const res = await send("POST", "/api/notify/unsubscribe", {}, { headers: ORIGIN(), body: JSON.stringify({ t: tokenFor("alice") }) });
		assert.equal(res.http, 500);
		assert.equal(res.body.message, "Settings changed too often");
	});

	test("unsubscribe takes 60 posts at once per address, then refuses", async () => {
		const body = JSON.stringify({ t: "bad" });
		for (let i = 0; i < 60; i++) { await send("POST", "/api/notify/unsubscribe", {}, { headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.9" }, body }); }
		const limited = await send("POST", "/api/notify/unsubscribe", {}, { headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.9" }, body });
		assert.equal(limited.http, 429);
	});

	test("/unsubscribe serves its page to a signed-out visitor", async () => {
		const res = await send("GET", "/unsubscribe?t=abc", {}, { headers: {} });
		assert.equal(res.location, null); // NO SIGN-IN REDIRECT
		assert.equal(res.http, 200);
		assert.equal(pages.sent, "unsubscribe.html");
	});
});

describe("limits", () => {
	test("no 10 minutes let more than 10 push changes or 660 unsubscribes through", () => {
		const TEN_MINUTES = 10 * 60 * 1000;
		for (const [limits, limit, most] of [[PUSH_LIMITS, "pushSession", 10], [UNSUBSCRIBE_LIMITS, "unsubscribeIp", 660]]) {
			resetLimits();
			const allowed = [];
			for (let at = 0; at < 6 * TEN_MINUTES; at += 1000) { // A TRY EVERY SECOND FOR AN HOUR
				if (takeTokens({ [limit]: "k" }, at, limits).ok) { allowed.push(at); }
			}
			for (let i = 0; i + most < allowed.length; i++) { assert.ok(allowed[i + most] - allowed[i] >= TEN_MINUTES, `${limit}: ${most + 1} within ${allowed[i + most] - allowed[i]} ms`); }
			assert.ok(allowed.length >= 3 * most, `${limit} still lets a steady ${most / 2} through every 10 minutes`);
		}
		resetLimits();
	});
});

describe("answers", () => {
	test("no notify answer holds a player id, an email or another device's subscription", async () => {
		const alice = player("alice");
		config.pushEnabled = true;
		const answers = [
			await call("GET", "/api/notify/key", { as: alice }),
			await call("POST", "/api/notify/push", { as: alice, body: SUB }),
			await call("POST", "/api/notify/push/remove", { as: alice, body: SUB }),
			await call("PUT", "/api/user/settings/notify", { as: alice, body: { email_turn: true } }),
			(await send("POST", "/api/notify/unsubscribe", {}, { headers: ORIGIN(), body: JSON.stringify({ t: tokenFor("alice") }) })).body,
		];
		for (const answer of answers) {
			const text = JSON.stringify(answer);
			assert.ok(!text.includes("alice"), text);
			assert.ok(!text.includes("@"), text);
			assert.ok(!text.includes("p256dh"), text);
		}
	});
});
