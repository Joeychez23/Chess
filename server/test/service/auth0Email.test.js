/*
 *  auth0Email.test.js  --  chess server tests
 *	A Player's Email (utils/auth0.js getAuth0Email)
 *  Read from Auth0's Management API at send time, with a stand-in fetch. Its token is cached, so each test loads a fresh copy
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const MODULE = require.resolve("../../utils/auth0.js");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const neverAnswers = (url, options) => new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));

/**
 * @description A fresh auth0.js with a short timeout, its fetch calls recorded; the token call is answered, the user call by answer()
 */
function load(t, answer) {
	delete require.cache[MODULE];
	const auth0 = require(MODULE);
	auth0.timeouts.request = 50;
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url, options });
		return url.endsWith("/oauth/token") ? json({ access_token: "management-token", expires_in: 86400 }) : answer(url, options);
	});
	t.mock.method(console, "error", () => {});
	return { auth0, calls };
}

test("a verified address is returned for a player id", async (t) => {
	const { auth0, calls } = load(t, () => json({ email: "bob@player.test", email_verified: true }));
	assert.equal(await auth0.getAuth0Email("abc123"), "bob@player.test");
	const user = calls.find((call) => call.url.includes("/api/v2/users/"));
	assert.equal(user.url, "https://auth0.test/api/v2/users/auth0%7Cabc123?fields=email,email_verified&include_fields=true");
	assert.equal(user.options.method, "GET");
	assert.equal(user.options.headers.authorization, "Bearer management-token");
});

test("an unverified address, an unknown player and a refused request are null", async (t) => {
	const answers = [
		() => json({ email: "bob@player.test", email_verified: false }),
		() => json({ email: "bob@player.test" }),
		() => json({ statusCode: 404, error: "Not Found" }, 404),
		() => json({ statusCode: 403, error: "Forbidden" }, 403),
		() => new Response("<html>bad gateway</html>", { status: 502 }),
		() => { throw new TypeError("fetch failed"); },
		neverAnswers
	];
	for (const answer of answers) {
		const { auth0 } = load(t, answer);
		assert.equal(await auth0.getAuth0Email("abc123"), null, String(answer));
	}
	const { auth0, calls } = load(t, () => json({ email: "bob@player.test", email_verified: true }));
	for (const bad of ["", null, undefined, 5]) { assert.equal(await auth0.getAuth0Email(bad), null); }
	assert.equal(calls.length, 0);
});

test("a refused management token is null, not a throw", async (t) => {
	delete require.cache[MODULE];
	const auth0 = require(MODULE);
	t.mock.method(globalThis, "fetch", async () => json({ error: "access_denied" }, 401));
	t.mock.method(console, "error", () => {});
	assert.equal(await auth0.getAuth0Email("abc123"), null);
});

test("an id with path characters stays inside the user's path", async (t) => {
	const { auth0, calls } = load(t, () => json({ email: "bob@player.test", email_verified: true }));
	await auth0.getAuth0Email("a/../b?c#d");
	const user = calls.find((call) => call.url.includes("/api/v2/users/"));
	assert.equal(user.url, "https://auth0.test/api/v2/users/auth0%7Ca%2F..%2Fb%3Fc%23d?fields=email,email_verified&include_fields=true");
});
