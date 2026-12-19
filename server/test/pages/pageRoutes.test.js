/*
 *  pageRoutes.test.js  --  chess server tests
 *	The page routes (routes/pageRoutes.js): real requests through the page routes & the data service, with sendFile stubbed (helpers/pages.js).
 *	/analysis & /licenses are for anyone, a game's analysis needs a signed in player & a finished game (the same checks as /replay/:gameId),
 *	and only the analysis page is cross-origin isolated. /login & /signup: one page (login.html) holds sign in & create account, so a guest gets it
 *	on both paths, a signed in player goes to ?returnTo= (only paths on this site) or Home. /experimental (Chess Cards) & /friends are for signed in
 *	players, signed out ones sign in first & come back; a profile's Challenge opens /friends. /replay/:gameId (#100): a finished game gets the play page
 *	(its board opens read-only), a game still going goes to its live board, an invite goes to /friends. /privacy, /terms & /licenses send the
 *	-signed-in.html copy to a signed in player, the plain one to a guest
 *
 */

require("../helpers/env.js");
const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const testServer = require("../helpers/server.js");
const { stubPages } = require("../helpers/pages.js");
const { setConfig } = require("../helpers/testKit.js");
const config = require("../../config");
const { call, send, page, player, named } = testServer;

let server;
const pages = stubPages();
before(async () => { server = await testServer.start(); });
after(() => { testServer.reset(); server.close(); });
beforeEach(() => testServer.reset());

/* ---------------------------------------------------------------- */
// Analysis & Licenses
/* ---------------------------------------------------------------- */

describe("the analysis page", () => {
	test("/analysis is sent to a signed out visitor", async () => {
		const res = await page("/analysis");
		assert.equal(res.http, 200);
		assert.equal(pages.sent, "analysis.html");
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
		assert.equal(pages.sent, "analysis.html");
	});
});

describe("the puzzles page", () => {
	test("/puzzles is sent to a signed out visitor and a signed in player", async () => {
		const res = await page("/puzzles");
		assert.equal(res.http, 200);
		assert.equal(pages.sent, "puzzles.html");
		pages.sent = null;
		assert.equal((await page("/puzzles", { as: player("alice") })).http, 200);
		assert.equal(pages.sent, "puzzles.html");
	});
});

describe("the licenses page", () => {
	test("/licenses is sent to anyone", async () => {
		const res = await page("/licenses");
		assert.equal(res.http, 200);
		assert.equal(pages.sent, "licenses.html");
	});
});

describe("cross-origin isolation of the analysis page", () => {
	const coep = (res) => res.headers.get("cross-origin-embedder-policy");
	// A BROWSER'S REVALIDATION (fetch() ADDS Cache-Control: no-cache TO A CONDITIONAL REQUEST, SO IT NEVER GETS A 304)
	const revalidate = (url, headers) => new Promise((resolve, reject) => {
		http.get({ host: "127.0.0.1", port: server.address().port, path: url, headers }, (res) => { res.resume(); res.on("end", () => resolve(res)); }).on("error", reject);
	});

	test("with isolation on, the analysis page carries COEP and no other page or API route does", async (t) => {
		setConfig(t, config, { analysisIsolated: true });
		assert.equal(coep(await page("/analysis")), "require-corp");
		const alice = player("alice");
		const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
		const finished = await page(`/analysis/${open.game_id}`, { as: alice });
		assert.equal(pages.sent, "analysis.html");
		assert.equal(coep(finished), "require-corp");
		assert.equal(coep(await page("/")), null);
		assert.equal(coep(await page("/play")), null);
		assert.equal(coep(await page(`/replay/${open.game_id}`, { as: alice })), null); // THE SAME play.html TEMPLATE, NOT ISOLATED
		assert.equal(coep(await page("/licenses")), null);
		assert.equal(coep(await testServer.send("GET", "/api/chess/levels", {})), null);
	});

	test("the analysis page is never revalidated from the cache, so turning isolation off reaches a returning visitor", async (t) => {
		pages.useRealPage(t);
		setConfig(t, config, { analysisIsolated: true });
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
	});

	test("a finished game's analysis page is never revalidated from the cache either", async (t) => {
		pages.useRealPage(t);
		const alice = player("alice");
		const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
		const res = await page(`/analysis/${open.game_id}`, { as: alice });
		assert.equal(res.http, 200);
		assert.equal(res.headers.get("cache-control"), "no-store");
	});

	test("with isolation off, the analysis page carries no COEP", async () => {
		assert.equal(config.analysisIsolated, false); // THE DEFAULT: ANALYSIS_ISOLATED ISN'T SET IN THE TESTS
		assert.equal(coep(await page("/analysis")), null);
		assert.equal(coep(await page("/")), null);
	});
});

/* ---------------------------------------------------------------- */
// Sign In & Create Account
/* ---------------------------------------------------------------- */

describe("the sign in and create account page", () => {
	test("signed out /login gets login.html", async () => {
		await page("/login");
		assert.equal(pages.sent, "login.html");
	});

	test("signed out /signup gets login.html", async () => {
		await page("/signup");
		assert.equal(pages.sent, "login.html");
	});

	test("signed in /login goes to returnTo", async () => {
		assert.equal((await page("/login?returnTo=/friends", { as: player("carol") })).location, "/friends");
		assert.equal(pages.sent, null);
	});

	test("signed in /signup goes to returnTo", async () => {
		assert.equal((await page("/signup?returnTo=/friends", { as: player("carol") })).location, "/friends");
		assert.equal(pages.sent, null);
	});

	test("signed in /signup with an outside returnTo goes Home", async () => {
		assert.equal((await page(`/signup?returnTo=${encodeURIComponent("https://evil.example")}`, { as: player("carol") })).location, "/");
		assert.equal(pages.sent, null);
	});
});

describe("login page", () => {
	test("sends a signed in player to returnTo or Home, only on this site", async () => {
		const signedIn = { as: player("alice") };
		assert.equal((await page("/login?returnTo=%2Fplay%2Fgame1", signedIn)).location, "/play/game1");
		assert.equal((await page("/login", signedIn)).location, "/");
		assert.equal((await page("/login?returnTo=%2F%2Fother.site", signedIn)).location, "/");
		assert.equal((await page("/login?returnTo=%2F%09%2Fother.site", signedIn)).location, "/");
		assert.equal((await page("/login?returnTo=%2F%0A%2Fother.site", signedIn)).location, "/");
	});

	test("stays on the page for a signed out player", async () => {
		assert.equal((await page("/login?returnTo=%2Fplay%2Fgame1")).location, null);
	});
});

describe("signup page", () => {
	test("sends a signed in player to returnTo or Home, only on this site", async () => {
		const signedIn = { as: player("alice") };
		assert.equal((await page("/signup?returnTo=%2Fplay%2Fgame1", signedIn)).location, "/play/game1");
		assert.equal((await page("/signup", signedIn)).location, "/");
		assert.equal((await page("/signup?returnTo=%2F%2Fother.site", signedIn)).location, "/");
		assert.equal((await page("/signup?returnTo=%2F%09%2Fother.site", signedIn)).location, "/");
		assert.equal((await page("/signup?returnTo=%2F%0A%2Fother.site", signedIn)).location, "/");
	});

	test("stays on the page for a signed out player", async () => {
		assert.equal((await page("/signup?returnTo=%2Fplay%2Fgame1")).location, null);
	});
});

/* ---------------------------------------------------------------- */
// Experimental
/* ---------------------------------------------------------------- */

describe("the experimental page", () => {
	test("signed out goes through sign in and comes back", async () => {
		assert.equal((await page("/experimental")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/experimental")}`);
		assert.equal(pages.sent, null);
	});

	test("signed in gets experimental.html", async () => {
		await page("/experimental", { as: player("carol") });
		assert.equal(pages.sent, "experimental.html");
	});
});

/* ---------------------------------------------------------------- */
// Friends
/* ---------------------------------------------------------------- */

describe("the friends page", () => {
	test("signed out goes to sign in and back to /friends", async () => {
		assert.equal((await page("/friends")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/friends")}`);
		assert.equal(pages.sent, null);
	});

	test("a challenge link keeps its name through sign in", async () => {
		assert.equal((await page("/friends?challenge=bob")).location, `/api/auth/resume?returnTo=${encodeURIComponent("/friends?challenge=bob")}`);
	});

	test("signed in gets friends.html", async () => {
		await page("/friends", { as: player("carol") });
		assert.equal(pages.sent, "friends.html");
	});

	test("a profile's Challenge goes to /friends", () => {
		const source = fs.readFileSync(path.join(__dirname, "../../../client/src/js/pages/profile/index.js"), "utf8");
		assert.match(source, /challengeLink\.href = `\/friends\?challenge=\$\{encodeURIComponent\(profile\.username\)\}`;/);
	});
});

/* ---------------------------------------------------------------- */
// Replay
/* ---------------------------------------------------------------- */

describe("the replay page", () => {
	test("signed out goes through sign in and comes back", async () => {
		const url = "/replay/abc";
		assert.equal((await page(url)).location, `/api/auth/resume?returnTo=${encodeURIComponent(url)}`);
	});

	test("an open game goes to its live board, an invite /friends, a finished game gets the play page", async () => {
		const [alice, bob] = [player("alice"), player("bob")];
		const open = await call("POST", "/api/chess/game", { as: alice, body: { start_color: "w", ai_level: 3 } });
		assert.equal((await page(`/replay/${open.game_id}`, { as: alice })).location, `/play/${open.game_id}`);
		await call("POST", `/api/chess/game/${open.game_id}/forfeit`, { as: alice });
		await page(`/replay/${open.game_id}`, { as: alice });
		assert.equal(pages.sent, "play.html");
		const invite = await call("POST", "/api/chess/invite", { as: alice, body: { opponent_username: await named(bob) } });
		assert.equal((await page(`/replay/${invite.game_id}`, { as: bob })).location, "/friends");
	});

	test("a game that isn't found still gets the play page, it says so itself", async () => {
		await page("/replay/missing", { as: player("alice") });
		assert.equal(pages.sent, "play.html");
	});
});

/* ---------------------------------------------------------------- */
// Legal Pages
/* ---------------------------------------------------------------- */

describe("the legal pages pick their copy by session", () => {
	for (const name of ["privacy", "terms", "licenses"]) {
		test(`/${name} sends ${name}.html to a guest`, async () => {
			assert.equal((await page(`/${name}`)).http, 200);
			assert.equal(pages.sent, `${name}.html`);
		});

		test(`/${name} sends ${name}-signed-in.html to a signed in player`, async () => {
			assert.equal((await page(`/${name}`, { as: player("alice") })).http, 200);
			assert.equal(pages.sent, `${name}-signed-in.html`);
		});
	}

	test("/unsubscribe sends unsubscribe.html signed in or out", async () => {
		assert.equal((await page("/unsubscribe?t=abc")).http, 200); // AS THE EMAIL'S LINK OPENS IT: NO SIGN-IN REDIRECT
		assert.equal(pages.sent, "unsubscribe.html");
		assert.equal((await page("/unsubscribe", { as: player("alice") })).http, 200);
		assert.equal(pages.sent, "unsubscribe.html");
	});
});

/* ---------------------------------------------------------------- */
// Unknown Paths (routes/index.js)
/* ---------------------------------------------------------------- */

describe("unknown paths", () => {
	test("an unknown /api path answers 404 \"Wrong route\"", async () => {
		const res = await send("GET", "/api/nothing-here", {});
		assert.equal(res.http, 404);
		assert.deepEqual(res.body, { status: 404, message: "Wrong route" });
	});

	test("an unknown page goes Home", async () => {
		const res = await page("/nothing-here");
		assert.equal(res.http, 302);
		assert.equal(res.location, "/");
		assert.equal(pages.sent, null, "no page sent");
	});
});
