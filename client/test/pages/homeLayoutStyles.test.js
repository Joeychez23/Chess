/*
 *  homeLayoutStyles.test.js  --  chess frontend tests
 *	Home's layout (client/src/css/homeLayout.css): one column on phones; from 800px (tablets up) the guest's main column & two rail blocks,
 *	& the signed-in Home's rows (.homeBand): the ways to play, Open Games across the page, Recent Games & Puzzles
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

test("from 800px the grid is the main column & a rail of 280 to 440px, in two rows", () => {
	const grid = rules(wide, ".homeGrid");
	assert.ok(has(grid, /grid-template-columns:\s*minmax\(0, 1fr\) clamp\(280px, 28vw, 440px\);/));
	assert.ok(has(grid, /grid-template-rows:\s*auto auto;/));
});

test("from 800px both sides share the two rows, so each row's boxes end on one line", () => {
	const main = rules(wide, ".homeMain");
	assert.ok(has(main, /grid-template-rows:\s*subgrid;/), "the play row in row 1, Recent Games in row 2");
	assert.ok(!has(rules(css, ".homeMain"), /container-type/), "a size container can't be a subgrid");
	const top = rules(wide, ".homeRailTop");
	assert.ok(has(top, /grid-template-rows:\s*1fr;/) && has(top, /align-content:\s*stretch;/), "Open Games takes the spare height, the waiting line stays one line");
	assert.ok(has(rules(wide, ".homeRailBottom"), /align-content:\s*stretch;/));
});

test("from 800px the main column spans both rows & the rail blocks stack in column 2", () => {
	const main = rules(wide, ".homeMain");
	assert.ok(has(main, /grid-column:\s*1;/) && has(main, /grid-row:\s*1 \/ span 2;/));
	const top = rules(wide, ".homeRailTop");
	assert.ok(has(top, /grid-column:\s*2;/) && has(top, /grid-row:\s*1;/));
	const bottom = rules(wide, ".homeRailBottom");
	assert.ok(has(bottom, /grid-column:\s*2;/) && has(bottom, /grid-row:\s*2;/) && !has(bottom, /align-self/), "it stretches to its row");
});

test("the rail's boxes don't stretch", () => {
	assert.ok(/\.homeRailTop \.box,\s*\.homeRailBottom \.box,\s*\.homeGames \.box\s*\{[^}]*min-height:\s*0;/.test(css), "the waiting line under Open Games too");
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

test("the boxes keep their DOM order: no order: anywhere", () => {
	assert.doesNotMatch(css, /(^|[\s;{])order\s*:/);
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

test("signed in, from 800px: the ways to play, Open Games across the page, then Recent Games beside Puzzles", () => {
	assert.ok(has(rules(wide, ".homeBand"), /grid-template-rows:\s*auto auto auto;/));
	const row = rules(wide, ".homeBand .playRow");
	assert.ok(has(row, /grid-column:\s*1 \/ span 2;/) && has(row, /grid-row:\s*1;/));
	assert.ok(has(row, /display:\s*grid;/) && has(row, /grid-template-columns:\s*subgrid;/) && has(row, /gap:\s*16px;/), "AI & Online take the grid's own columns & gap, so they line up with the boxes under them");
	const games = rules(wide, ".homeGames");
	assert.ok(has(games, /grid-column:\s*1 \/ -1;/) && has(games, /grid-row:\s*2;/));
	const recent = rules(wide, ".homeBand #finished");
	assert.ok(has(recent, /grid-column:\s*1;/) && has(recent, /grid-row:\s*3;/));
	const puzzles = rules(wide, ".homeBand #puzzlesBox");
	assert.ok(has(puzzles, /grid-column:\s*2;/) && has(puzzles, /grid-row:\s*3;/));
});

test("signed in, from 1150px: three columns, Puzzles beside the ways to play & Recent Games alone in the last row", () => {
	assert.ok(has(rules(wider, ".homeBand"), /grid-template-columns:\s*minmax\(0, 7fr\) minmax\(0, 4fr\) clamp\(280px, 28vw, 440px\);/), "AI stays 1.75x Online");
	const puzzles = rules(wider, ".homeBand #puzzlesBox");
	assert.ok(has(puzzles, /grid-column:\s*3;/) && has(puzzles, /grid-row:\s*1;/));
	assert.ok(has(rules(wider, ".homeBand #finished"), /grid-column:\s*1 \/ -1;/));
	assert.ok(!rules(wider, ".homeGames").length, "Open Games stays in row 2, across the page");
});

test("the signed-in rows leave the guest's grid alone: every rule of theirs is under .homeBand or .homeGames", () => {
	for (const block of [wide, wider]) {
		for (const [, selector] of block.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)) {
			if (selector.includes("#notifyPrompt")) { continue; } // HOME ONLY BY ITS ID
			if (/#finished|#puzzlesBox|#puzzleStart|\.clockGrid|\.puzzlePair|\.playRow \{|#finishedList/.test(selector + "{") && !/^\.homeMain|^\.homeRail/.test(selector.trim())) {
				assert.match(selector, /\.homeBand|\.homeGames/, selector.trim());
			}
		}
	}
});

test("from 800px an empty notify status line takes no room under the buttons", () => {
	const note = rules(wide, "#notifyPrompt .note:empty");
	assert.ok(has(note, /min-height:\s*0;/) && has(note, /margin-top:\s*-8px;/), "the margin takes back the prompt's 8px row gap");
});
