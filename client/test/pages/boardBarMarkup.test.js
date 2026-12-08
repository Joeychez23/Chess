/*
 *  boardBarMarkup.test.js  --  chess frontend tests
 *	The board pages' bar as siteBar.js prints it (boardBar), & the Back button the site bar shares with it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const siteBarModule = require("../../src/js/pages/utils/siteBar.js");
const { boardBar, siteBar } = siteBarModule;

const count = (text, pattern) => (text.match(pattern) || []).length;
const tag = (html, pattern) => html.split("\n").map((line) => line.trim()).filter((line) => pattern.test(line));

test("boardBar prints Home's bar for a board page without the site page's class", () => {
	const html = boardBar(null);
	assert.match(html, /<header class="boardBar">/);
	assert.doesNotMatch(html, /class="siteBar"/);
	assert.equal(count(html, /id="optBtn"/g), 1);
	assert.match(html, /<button id="optBtn"[^>]*aria-controls="menuContainer"/);
	assert.match(html, /<button id="siteBack" type="button" aria-label="Back" hidden>/);
	assert.match(html, /<nav id="boardTabs" class="siteLinks" aria-label="Site">/);
	assert.match(html, /<a class="siteMark" href="\/">Chess<\/a>/);
});

test("boardBar lines up under play.html's template line: no indent on the first line, one tab on the rest", () => {
	const lines = boardBar(null).split("\n");
	assert.equal(lines[0], '<header class="boardBar">');
	for (const line of lines.slice(1)) assert.match(line, /^\t/);
	assert.equal(lines.at(-1), "\t</header>");
});

test("a member's links are hidden until the page knows who is signed in", () => {
	const html = boardBar(null);
	for (const pattern of [/href="\/friends"/, /href="\/leaderboard"/, /href="\/live"/, /class="tabWide" href="\/analysis"/, /id="barProfile"/, />Settings</]) {
		const [line] = tag(html, pattern);
		const anchor = pattern.source === ">Settings<" ? line.match(/<a [^>]*>Settings/)[0] : line;
		assert.match(anchor, /data-member hidden/, pattern.source);
	}
	const guestAnalysis = tag(html, /<a href="\/analysis" data-guest>/);
	assert.equal(guestAnalysis.length, 1);
	assert.doesNotMatch(guestAnalysis[0], /hidden/);
	const signIn = tag(html, /href="\/login"/);
	assert.equal(signIn.length, 1);
	assert.match(signIn[0], /data-guest/);
	assert.doesNotMatch(signIn[0], /hidden/);
});

test("the page you are on is marked", () => {
	const analysis = boardBar("analysis");
	assert.equal(count(analysis, /aria-current="page"/g), 2);
	for (const line of tag(analysis, /aria-current/)) assert.match(line, /href="\/analysis"/);
	const puzzles = boardBar("puzzles");
	assert.equal(count(puzzles, /aria-current="page"/g), 1);
	assert.match(puzzles, /<a href="\/puzzles" aria-current="page">Puzzles<\/a>/);
	assert.doesNotMatch(boardBar(null), /aria-current/);
	assert.doesNotMatch(boardBar("anything"), /aria-current/);
});

test("the Back button's arrow is a drawn icon", () => {
	const [back] = tag(boardBar(null), /id="siteBack"/);
	assert.match(back, /<svg [^>]*aria-hidden="true"/);
	assert.doesNotMatch(back, /[←‹<]\s*<\/button>|&larr;|&lsaquo;|&#8592;/);
	assert.match(back, /<\/svg><\/button>$/);
});

test("the site bar has the Back button too, between the menu button and the brand", () => {
	for (const options of [{ signedIn: true, current: "home" }, { signedIn: false, current: null }]) {
		const html = siteBar(options);
		assert.equal(count(html, /id="siteBack"/g), 1, JSON.stringify(options));
		assert.match(html, /<button id="siteBack" type="button" aria-label="Back" hidden>/);
		const back = html.indexOf('id="siteBack"');
		assert.ok(html.indexOf('id="optBtn"') < back && back < html.indexOf('class="siteMark"'), JSON.stringify(options));
	}
});

// Whitespace between tags only, so these pin structure, order, attributes & text but not the indentation
const squash = (html) => html.replace(/>\s+</g, "><").trim();

test("the board's bar is printed exactly as the page expects it", () => {
	const expected = `
<header class="boardBar">
	<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>
	<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
	<a class="siteMark" href="/">Chess</a>
	<nav id="boardTabs" class="siteLinks" aria-label="Site">
		<a class="siteHome" href="/">Home</a>
		<a href="/puzzles">Puzzles</a>
		<a class="tabWide" href="/analysis" data-member hidden>Analysis</a>
		<a href="/analysis" data-guest>Analysis</a>
		<a href="/friends" data-member hidden>Friends</a>
		<a class="tabWide" href="/leaderboard" data-member hidden><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>
		<a href="/live" data-member hidden>Watch</a>
	</nav>
	<div class="siteAccount">
		<a id="barProfile" href="/settings" data-member hidden>Profile</a><a href="/settings" data-member hidden>Settings</a>
		<a href="/login" data-guest>Sign in</a>
	</div>
</header>`;
	assert.equal(squash(boardBar(null)), squash(expected));
});

// aria-current's place among a tag's attributes is where boardBar prints it (last); the brief does not fix it
test("on the Analysis page the board's bar is printed exactly, both Analysis links marked", () => {
	const expected = `
<header class="boardBar">
	<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>
	<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
	<a class="siteMark" href="/">Chess</a>
	<nav id="boardTabs" class="siteLinks" aria-label="Site">
		<a class="siteHome" href="/">Home</a>
		<a href="/puzzles">Puzzles</a>
		<a class="tabWide" href="/analysis" data-member hidden aria-current="page">Analysis</a>
		<a href="/analysis" data-guest aria-current="page">Analysis</a>
		<a href="/friends" data-member hidden>Friends</a>
		<a class="tabWide" href="/leaderboard" data-member hidden><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>
		<a href="/live" data-member hidden>Watch</a>
	</nav>
	<div class="siteAccount">
		<a id="barProfile" href="/settings" data-member hidden>Profile</a><a href="/settings" data-member hidden>Settings</a>
		<a href="/login" data-guest>Sign in</a>
	</div>
</header>`;
	assert.equal(squash(boardBar("analysis")), squash(expected));
});

test("on the Puzzles page the board's bar is printed exactly, Puzzles marked", () => {
	const expected = `
<header class="boardBar">
	<button id="optBtn" type="button" aria-label="Menu" aria-controls="menuContainer"><span></span><span></span><span></span></button>
	<button id="siteBack" type="button" aria-label="Back" hidden><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
	<a class="siteMark" href="/">Chess</a>
	<nav id="boardTabs" class="siteLinks" aria-label="Site">
		<a class="siteHome" href="/">Home</a>
		<a href="/puzzles" aria-current="page">Puzzles</a>
		<a class="tabWide" href="/analysis" data-member hidden>Analysis</a>
		<a href="/analysis" data-guest>Analysis</a>
		<a href="/friends" data-member hidden>Friends</a>
		<a class="tabWide" href="/leaderboard" data-member hidden><span class="tabLong">Leaderboard</span><span class="tabShort">Ranks</span></a>
		<a href="/live" data-member hidden>Watch</a>
	</nav>
	<div class="siteAccount">
		<a id="barProfile" href="/settings" data-member hidden>Profile</a><a href="/settings" data-member hidden>Settings</a>
		<a href="/login" data-guest>Sign in</a>
	</div>
</header>`;
	assert.equal(squash(boardBar("puzzles")), squash(expected));
});

test("boardTabs is gone from the module's exports", () => {
	assert.equal("boardTabs" in siteBarModule, false);
	assert.ok(siteBarModule.SITE_BAR_STRINGS.includes("Back"));
});
