/*
 *  siteBar.test.js  --  chess server tests
 *	The site bar markup every regular page prints (client/src/js/pages/utils/siteBar.js): links, order, the current page & the menu foot
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { siteBar, siteMenuFoot, SITE_BAR_STRINGS } = require("../../../client/src/js/pages/utils/siteBar.js");

const CURRENTS = ["home", "friends", "live", "leaderboard", "profile", "settings", "login", null];
const hrefs = (html, block) => [...html.match(new RegExp(`<${block}[^>]*>([\\s\\S]*?)</${block.split(" ")[0]}>`))[1].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
const marked = (html) => [...html.matchAll(/<a ([^>]*)aria-current="page"[^>]*>([^<]*)/g)].map((m) => m[2] || "Leaderboard");

describe("siteBar", () => {
	test("signed in: links and their order", () => {
		const html = siteBar({ signedIn: true, current: null });
		assert.deepEqual(hrefs(html, 'nav class="siteLinks"'), ["/", "/puzzles", "/analysis", "/friends", "/leaderboard", "/live"]);
		assert.deepEqual([...html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1].matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/ +/g, " ").trim()),
			["Home", "Puzzles", "Analysis", "Friends", "Leaderboard Ranks", "Watch"]);
		assert.deepEqual(hrefs(html, 'div class="siteAccount"'), ["/settings", "/settings"]);
		assert.match(html, /<a id="menuProfile" href="\/settings">Profile<\/a><a href="\/settings">Settings<\/a>/);
		assert.match(html, /<a class="tabWide" href="\/analysis">Analysis<\/a>/);
		assert.match(html, /<a class="tabWide" href="\/leaderboard"><span class="tabLong">Leaderboard<\/span><span class="tabShort">Ranks<\/span><\/a>/);
		assert.doesNotMatch(html, /Sign in/);
	});

	test("signed out: links and their order", () => {
		const html = siteBar({ signedIn: false, current: null });
		assert.deepEqual(hrefs(html, 'nav class="siteLinks"'), ["/", "/puzzles", "/analysis"]);
		assert.deepEqual(hrefs(html, 'div class="siteAccount"'), ["/login"]);
		assert.doesNotMatch(html, /menuProfile|\/live|\/leaderboard|#games|friends|tabWide/);
	});

	test("aria-current marks only the current page", () => {
		const expect = { home: ["Home"], friends: ["Friends"], live: ["Watch"], leaderboard: ["Leaderboard"], profile: ["Profile"], settings: ["Settings"], login: [], null: [] };
		for (const current of CURRENTS) assert.deepEqual(marked(siteBar({ signedIn: true, current })), expect[current], `signed in, ${current}`);
		const out = { home: ["Home"], login: ["Sign in"] };
		for (const current of CURRENTS) assert.deepEqual(marked(siteBar({ signedIn: false, current })), out[current] || [], `signed out, ${current}`);
	});

	test("an unknown current marks nothing", () => {
		for (const current of ["games", "constructor", "", undefined]) assert.deepEqual(marked(siteBar({ signedIn: true, current })), []);
	});

	test("skip link first, then one bar with one optBtn", () => {
		for (const signedIn of [true, false]) {
			const html = siteBar({ signedIn, current: null });
			assert.ok(html.startsWith('<a class="skipLink" href="#content">Skip to content</a>\n\t<header class="siteBar">\n\t\t<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>\n\t\t<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>\n\t\t<a class="siteMark" href="/">Chess</a>'));
			assert.equal(html.match(/id="optBtn"/g).length, 1);
			assert.equal(html.match(/<header class="siteBar">/g).length, 1);
			assert.ok(html.endsWith("\t</div>\n\t</header>"));
		}
	});

	test("exact signed-in markup", () => {
		assert.equal(siteBar({ signedIn: true, current: "leaderboard" }), [
			'<a class="skipLink" href="#content">Skip to content</a>',
			'\t<header class="siteBar">',
			'\t\t<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>',
			'\t\t<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>', // HIDDEN UNTIL THE SITE RUNS INSTALLED (pages/utils/backButton.js)
			'\t\t<a class="siteMark" href="/">Chess</a>',
			'\t\t<nav class="siteLinks" aria-label="Site">',
			'\t\t\t<a class="siteHome" href="/">Home</a>',
			'\t\t\t<a href="/puzzles">Puzzles</a>',
			'\t\t\t<a class="tabWide" href="/analysis">Analysis</a>',
			'\t\t\t<a href="/friends">Friends</a>',
			'\t\t\t<a class="tabWide" href="/leaderboard" aria-current="page"><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>',
			'\t\t\t<a href="/live">Watch</a>',
			'\t\t</nav>',
			'\t\t<div class="siteAccount">',
			'\t\t\t<a id="menuProfile" href="/settings">Profile</a><a href="/settings">Settings</a>',
			'\t\t</div>',
			'\t</header>',
		].join("\n"));
	});
});

describe("siteMenuFoot", () => {
	const help = '<ul role="group" aria-label="Help" class="menuHelp"><li><a class="menuButton" href="https://en.wikipedia.org/wiki/Rules_of_chess">Rules of chess</a></li></ul>';
	test("signed out hint", () => {
		assert.equal(siteMenuFoot({ signedIn: false }), `${help}<p class="siteKeys">Shortcuts: G then H Home, P Puzzles, A Analysis</p>`);
	});
	test("signed in: More (Analysis & Leaderboard for phones, then Experimental) before Help, & the longer hint", () => {
		const more = '<ul role="group" aria-label="More">'
			+ '<li class="menuNarrow"><a class="menuButton" href="/analysis">Analysis</a></li>'
			+ '<li class="menuNarrow"><a class="menuButton" href="/leaderboard">Leaderboard</a></li>'
			+ '<li><a class="menuButton" href="/experimental">Experimental</a></li></ul>';
		assert.equal(siteMenuFoot({ signedIn: true }), `${more}${help}<p class="siteKeys">Shortcuts: G then H Home, P Puzzles, A Analysis, W Watch, R Leaderboard, S Settings</p>`);
	});
});

describe("output", () => {
	test("no undefined or null in any output", () => {
		for (const signedIn of [true, false]) {
			for (const current of [...CURRENTS, undefined]) assert.doesNotMatch(siteBar({ signedIn, current }), /undefined|null/);
			assert.doesNotMatch(siteMenuFoot({ signedIn }), /undefined|null/);
		}
	});

	test("SITE_BAR_STRINGS lists every visible string and aria-label printed", () => {
		const printed = new Set();
		for (const signedIn of [true, false]) {
			const html = siteBar({ signedIn, current: "home" }) + siteMenuFoot({ signedIn });
			for (const m of html.matchAll(/>([^<>]+)</g)) if (m[1].trim()) printed.add(m[1].trim());
			for (const m of html.matchAll(/aria-label="([^"]+)"/g)) printed.add(m[1]);
		}
		assert.deepEqual([...printed].sort(), [...new Set(SITE_BAR_STRINGS)].sort());
	});
});
