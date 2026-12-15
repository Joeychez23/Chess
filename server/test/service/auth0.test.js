/*
 *  auth0.test.js  --  chess server tests
 *	Auth0 Calls (utils/auth0.js, a timeout on every call #365) & A Player's Email (getAuth0Email, read from Auth0's Management API at send time)
 *  Calls the module directly with a stand-in fetch, so each call can be stalled. Its Management API token is cached, so each test loads a fresh copy
 *
 */

require("../helpers/env.js");
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const config = require("../../config");

const MODULE = require.resolve("../../utils/auth0.js");
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const neverAnswers = (url, options) => new Promise((resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason)));

/**
 * @description An answer whose headers arrive but whose body stalls, until the signal gives up
 */
function bodyNeverEnds(url, options) {
	const stream = new ReadableStream({ start(controller) { options.signal.addEventListener("abort", () => controller.error(options.signal.reason)); } });
	return new Response(stream, { status: 200, headers: { "Content-Type": "application/json" } });
}

/**
 * @description A fresh copy of auth0.js, without the token an earlier test cached
 */
function freshAuth0() {
	delete require.cache[MODULE];
	return require(MODULE);
}

/**
 * @description A fresh auth0.js with a short timeout, its fetch calls recorded
 * @param  {[object]} t [the test]
 * @param  {[function]} answer [(url, options) => the answer]
 * @return {[object]} loaded [{ auth0: the module, calls: the fetch calls' { url, options } }]
 */
function load(t, answer) {
	const auth0 = freshAuth0();
	auth0.timeouts.request = 50;
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, options) => {
		calls.push({ url, options });
		return answer(url, options);
	});
	return { auth0, calls };
}

const managementToken = (url, options, answer) => (url.endsWith("/oauth/token") ? json({ access_token: "management-token", expires_in: 86400 }) : answer(url, options));

/**
 * @description load() for getAuth0Email: the token call is answered, the user call by answer(), and its error log is muted
 */
function loadForEmail(t, answer) {
	t.mock.method(console, "error", () => {});
	return load(t, (url, options) => managementToken(url, options, answer));
}

const CALLS = [
	{ name: "password login", run: (auth0) => auth0.passwordLogin("alice@test", "alice-password", "203.0.113.5"), answer: neverAnswers, count: 1 },
	{ name: "management token", run: (auth0) => auth0.getAuth0User("alice@test"), answer: neverAnswers, count: 1 },
	{ name: "user search", run: (auth0) => auth0.getAuth0User("alice@test"), answer: (url, options) => managementToken(url, options, neverAnswers), count: 2 }
];

test("the timeout is 5 seconds", () => {
	assert.equal(freshAuth0().timeouts.request, 5000);
});

describe("a call Auth0 doesn't answer", () => {
	for (const { name, run, answer, count } of CALLS) {
		test(`${name} gives up as down, says which call, logs nothing private & isn't retried`, async (t) => {
			const { auth0, calls } = load(t, answer);
			const err = await run(auth0).then(() => assert.fail("should time out"), (failed) => failed);
			assert.equal(err.name, "DataServiceDown");
			assert.ok(err.message.startsWith(`Auth0: ${name}: no answer`), err.message);
			for (const secret of ["alice@test", "alice%40test", "alice-password", config.auth0ClientSecret]) {
				assert.ok(!err.message.includes(secret));
			}
			assert.equal(calls.length, count);
			assert.ok(calls.every((call) => call.options.signal instanceof AbortSignal));
		});
	}

	test("a body that stalls after the headers is treated the same", async (t) => {
		const { auth0 } = load(t, bodyNeverEnds);
		await assert.rejects(auth0.passwordLogin("alice@test", "alice-password", "203.0.113.5"), { name: "DataServiceDown", message: /^Auth0: password login: no answer/ });
	});
});

describe("other answers keep working", () => {
	test("a network failure isn't called a timeout", async (t) => {
		const { auth0 } = load(t, () => { throw new TypeError("fetch failed"); });
		await assert.rejects(auth0.passwordLogin("alice@test", "alice-password", "203.0.113.5"), { name: "TypeError" });
	});

	test("a refused password keeps Auth0's error", async (t) => {
		const { auth0 } = load(t, () => json({ error: "invalid_grant", error_description: "Wrong email or password." }, 403));
		await assert.rejects(auth0.passwordLogin("alice@test", "wrong", "203.0.113.5"), { auth0Error: "invalid_grant" });
	});

	test("a gateway's error page still gives the status", async (t) => {
		const { auth0 } = load(t, (url, options) => managementToken(url, options, () => new Response("<html>Bad Gateway</html>", { status: 502 })));
		await assert.rejects(auth0.getAuth0User("alice@test"), { message: "Auth0 user search failed: 502" });
	});

	test("a user search that answers 200 with something that isn't JSON is a named Auth0 error", async (t) => {
		const { auth0 } = load(t, (url, options) => managementToken(url, options, () => new Response("<html>OK</html>", { status: 200 })));
		await assert.rejects(auth0.getAuth0User("alice@test"), { message: "Auth0 user search failed: the answer wasn't a list" });
	});
});

/* ---------------------------------------------------------------- */
// A Player's Email
/* ---------------------------------------------------------------- */

test("a verified address is returned for a player id", async (t) => {
	const { auth0, calls } = loadForEmail(t, () => json({ email: "bob@player.test", email_verified: true }));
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
		const { auth0 } = loadForEmail(t, answer);
		assert.equal(await auth0.getAuth0Email("abc123"), null, String(answer));
	}
	const { auth0, calls } = loadForEmail(t, () => json({ email: "bob@player.test", email_verified: true }));
	for (const bad of ["", null, undefined, 5]) { assert.equal(await auth0.getAuth0Email(bad), null); }
	assert.equal(calls.length, 0);
});

test("a refused management token is null, not a throw", async (t) => {
	const auth0 = freshAuth0();
	t.mock.method(globalThis, "fetch", async () => json({ error: "access_denied" }, 401));
	t.mock.method(console, "error", () => {});
	assert.equal(await auth0.getAuth0Email("abc123"), null);
});

test("an id with path characters stays inside the user's path", async (t) => {
	const { auth0, calls } = loadForEmail(t, () => json({ email: "bob@player.test", email_verified: true }));
	await auth0.getAuth0Email("a/../b?c#d");
	const user = calls.find((call) => call.url.includes("/api/v2/users/"));
	assert.equal(user.url, "https://auth0.test/api/v2/users/auth0%7Ca%2F..%2Fb%3Fc%23d?fields=email,email_verified&include_fields=true");
});
