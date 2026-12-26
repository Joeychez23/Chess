/*
 *  homeLayoutStyles.test.js  --  chess frontend tests
 *	Home's layout (client/src/css/homeLayout.css): one column on phones; from 800px (tablets up) its rows (.homeBand): the ways to play,
 *	Open Games across the page, Recent Games & Puzzles; the guest's (.guestBand): Analysis & Sign in take the games' rows
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { stripComments, ruleBodies: rules, mediaBlocks: blocksIn } = require("../helpers/cssRules.js");

const css = stripComments(readSrc("css/homeLayout.css"));
const friendsCss = stripComments(readSrc("css/friends.css")); // PLAY A FRIEND'S FORM MOVED THERE, THE ONE PAGE THAT HAS IT
const WIDE = "@media (min-width: 800px)";

/** The inside of every `@media` block of this file's css that opens with `query` */
const mediaBlocks = (query) => blocksIn(css, query);

/** The file (homeLayout.css unless another is given) with every `@media` block cut out: the rules that hold at every width */
function topLevel(source = css) {
	let out = source;
	for (const m of [...source.matchAll(/@media[^{]*\{/g)].reverse()) {
		let i = m.index + m[0].length;
		for (let depth = 1; depth; i++) depth += out[i] === "{" ? 1 : out[i] === "}" ? -1 : 0;
		out = out.slice(0, m.index) + out.slice(i);
	}
	return out;
}

const has = (bodies, re) => bodies.some((body) => re.test(body));
const wide = mediaBlocks(WIDE).join("\n");

test("the grid is one column below 800px", () => {
	assert.ok(has(rules(topLevel(), ".homeGrid"), /grid-template-columns:\s*minmax\(0, 1fr\);/));
	const queries = [...new Set([...css.matchAll(/@media[^{]*/g)].map((m) => m[0].trim()))];
	const changing = queries.filter((q) => mediaBlocks(q).some((block) => has(rules(block, ".homeGrid"), /grid-template-columns/)));
	assert.deepEqual(changing, [WIDE], "only 800px changes the grid's columns");
});

test("from 800px the grid is the main column & a rail of 280 to 440px", () => {
	const grid = rules(wide, ".homeGrid");
	assert.ok(has(grid, /grid-template-columns:\s*minmax\(0, 1fr\) clamp\(280px, 28vw, 440px\);/));
});

test("one gap between boxes at every level of the grid: 12px, 16px from 800px", () => {
	assert.ok(has(rules(topLevel(), ".homeGrid"), /--home-gap:\s*12px;/) && has(rules(wide, ".homeGrid"), /--home-gap:\s*16px;/));
	for (const selector of [".homeGrid", ".homeGames", ".playRow"]) {
		assert.ok(has(rules(topLevel(), selector), /(^|[\s;])gap:\s*var\(--home-gap\);/), selector);
	}
	assert.doesNotMatch(`${wide}\n${mediaBlocks("@media (min-width: 1150px)").join("\n")}`, /(^|[\s;{])gap:/, "no level sets a gap of its own from 800px");
});

test("the waiting line under Open Games stays short", () => {
	assert.ok(has(rules(topLevel(), ".homeGames .box"), /min-height:\s*0;/));
});

test("Play the AI only splits into board & settings while its board shows", () => {
	assert.match(css, /\.aiBody:has\(\.boardPicture:not\(\[hidden\]\)\)\s*\{[^}]*grid-template-columns:/);
	assert.ok(!has(rules(css, ".aiBody"), /grid-template-columns/), "a plain .aiBody stays one column");
});

test("Play the AI splits by its own box's width (from 400px), not the screen's", () => {
	assert.ok(has(rules(topLevel(), "#soloBox"), /container-type:\s*inline-size;/));
	const split = ".aiBody:has(.boardPicture:not([hidden]))";
	assert.ok(has(rules(mediaBlocks("@container (min-width: 400px)").join("\n"), split), /grid-template-columns:/));
	const queries = [...new Set([...css.matchAll(/@media[^{]*/g)].map((m) => m[0].trim()))];
	assert.ok(!queries.some((q) => mediaBlocks(q).some((block) => rules(block, split).length)), "no screen width query splits it");
});

test("the board in Play the AI is at most 320px wide", () => {
	assert.ok(has(rules(topLevel(), ".aiBody .boardPicture"), /max-width:\s*320px;/));
});

test("the usernames found in Play a friend keep their own capitals", () => {
	const body = rules(topLevel(friendsCss), ".friendForm .playerResults .btn");
	assert.ok(has(body, /text-transform:\s*none;/) && has(body, /width:\s*auto;/));
});

test("Puzzles lands below the site bar like the other boxes", () => {
	assert.ok(has(rules(topLevel(), "#puzzlesBox"), /scroll-margin-top:\s*16px;/));
});

test("an empty friend note takes no room", () => {
	assert.ok(has(rules(topLevel(friendsCss), "#multiNote:empty"), /min-height:\s*0;/));
});

test("a press goes through the sign-in list's status line", () => {
	assert.ok(has(rules(topLevel(), ".railList .who .spec"), /pointer-events:\s*none;/), "a press on the status line goes through to what's under it");
});

test("signed in, on phones: the waiting line, the ways to play, Puzzles, Open games, Recent games; nothing else is reordered", () => {
	const [phone, ...more] = mediaBlocks("@media (max-width: 799px)");
	assert.equal(more.length, 0);
	const order = (selector) => Number(rules(phone, selector).map((body) => body.match(/order:\s*(\d+)/)).find(Boolean)?.[1]);
	assert.deepEqual([".homeBand .waitingLink", ".homeBand .playRow", ".homeBand #puzzlesBox", ".homeBand #games", ".homeBand #finished"].map(order), [1, 2, 3, 4, 5]);
	assert.ok(has(rules(phone, ".homeBand .homeGames"), /display:\s*contents;/), "Open games' wrapper steps aside, so the grid orders the waiting line & Open games apart");
	assert.doesNotMatch(css.replace(phone, ""), /(^|[\s;{])order\s*:/, "every wider screen keeps its DOM order");
	for (const [, selector] of phone.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) { assert.match(selector.trim(), /^\.(homeBand|guestBand) /, "the friends page loads this sheet too"); }
});

test("the head's title is clamp(30px, 2.8vw, 38px)", () => {
	assert.ok(has(rules(css, ".homeHead .title"), /font-size:\s*clamp\(30px, 2\.8vw, 38px\);/));
});

test("every colour is a theme variable or a color-mix of them", () => {
	assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
	for (const [, prop, value] of css.matchAll(/((?:background-)?color|background|fill|stroke|border(?:-[a-z]+)?)\s*:\s*([^;]+);/g)) {
		// WHAT'S LEFT AFTER THE VARIABLES (A FALLBACK var() TOO), color-mix(), transparent, WIDTHS & STYLES MUST BE NOTHING: NO NAMED COLOUR
		const left = value.replace(/var\(--[\w-]+|color-mix\(in srgb,|transparent|none|currentColor|inherit|solid|-?[\d.]+(px|%)?|[\s,)]/g, "");
		assert.equal(left, "", `${prop}: ${value}`);
	}
});

/* ---------------------------------------------------------------- */
// The signed-in Home's rows (.homeBand)
/* ---------------------------------------------------------------- */
const WIDER = "@media (min-width: 1150px)";
const wider = mediaBlocks(WIDER).join("\n");

/** A rule's grid-template-areas as its rows of area names */
const areas = (bodies) => [...(bodies.join("\n").match(/grid-template-areas:([^;]+);/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(([, row]) => row.trim().split(/\s+/));

test("signed in, from 800px: the ways to play, Open Games across the page, then Recent Games beside Puzzles", () => {
	assert.deepEqual(areas(rules(wide, ".homeBand")), [["play", "play"], ["games", "games"], ["recent", "puzzles"]]);
	const placed = { ".homeBand .playRow": "play", ".homeBand .homeGames": "games", ".homeBand #finished": "recent", ".homeBand #puzzlesBox": "puzzles" };
	for (const [selector, area] of Object.entries(placed)) { assert.ok(has(rules(wide, selector), new RegExp(`grid-area:\\s*${area};`)), selector); }
	const row = rules(wide, ".homeBand .playRow");
	assert.ok(has(row, /display:\s*grid;/) && has(row, /grid-template-columns:\s*subgrid;/), "AI & Online take the grid's own columns, so they line up with the boxes under them");
});

test("signed in, from 1150px: three columns, Puzzles beside the ways to play & Recent Games alone in the last row", () => {
	const band = rules(wider, ".homeBand");
	assert.ok(has(band, /grid-template-columns:\s*minmax\(0, 7fr\) minmax\(0, 4fr\) clamp\(280px, 28vw, 440px\);/), "AI stays 1.75x Online");
	assert.deepEqual(areas(band), [["play", "play", "puzzles"], ["games", "games", "games"], ["recent", "recent", "recent"]]);
	assert.doesNotMatch(wider, /grid-(area|row|column):/, "the areas alone move the boxes");
});

test("the guest's rows: the ways to play, Puzzles beside Analysis, Sign in across the page; from 1150px Puzzles joins the first row & Sign in sits beside Analysis", () => {
	assert.deepEqual(areas(rules(wide, ".guestBand")), [["play", "play"], ["puzzles", "analysis"], ["signin", "signin"]]);
	assert.deepEqual(areas(rules(wider, ".guestBand")), [["play", "play", "puzzles"], ["analysis", "signin", "signin"]]);
	assert.ok(has(rules(wide, ".guestBand #analysisBox"), /grid-area:\s*analysis;/) && has(rules(wide, ".guestBand #signInBox"), /grid-area:\s*signin;/));
	assert.ok(css.lastIndexOf(".guestBand {") > css.lastIndexOf(".homeBand {"), "its places come after .homeBand's, so they win");
	assert.ok(has(rules(mediaBlocks("@media (max-width: 799px)")[0], ".guestBand > .box"), /order:\s*3;/), "on phones Analysis & Sign in follow Puzzles");
	assert.ok(has(rules(topLevel(), ".homeBand .box > .note:empty"), /position:\s*absolute;/), "an empty note takes no room");
});

test("from 800px every rule is the grid's or under .homeBand or .guestBand", () => {
	for (const [, selector] of `${wide}\n${wider}`.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) {
		assert.match(selector.trim(), /^\.(homeGrid|homeBand|guestBand)\b/, selector.trim());
	}
});
