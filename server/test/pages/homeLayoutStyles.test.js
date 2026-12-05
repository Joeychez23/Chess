/*
 *  homeLayoutStyles.test.js  --  chess server tests
 *	Home's layout (client/src/css/homeLayout.css): one column on phones & tablets, from 1100px the main column & two rail blocks beside it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../../client/src/css/homeLayout.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const WIDE = "@media (min-width: 1100px)";

/** Every rule's body for a selector list that contains `selector` exactly, in `text` */
function rules(text, selector) {
	return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter(([, sel]) => sel.split(",").some((s) => s.trim() === selector))
		.map(([, , body]) => body);
}

/** The inside of every `@media` block that opens with `query` */
function mediaBlocks(query) {
	const blocks = [];
	let at = css.indexOf(query);
	while (at !== -1) {
		let i = css.indexOf("{", at) + 1;
		const start = i;
		for (let depth = 1; depth; i++) depth += css[i] === "{" ? 1 : css[i] === "}" ? -1 : 0;
		blocks.push(css.slice(start, i - 1));
		at = css.indexOf(query, i);
	}
	return blocks;
}

/** The file with every `@media` block cut out: the rules that hold at every width */
function topLevel() {
	let out = css;
	for (const m of [...css.matchAll(/@media[^{]*\{/g)].reverse()) {
		let i = m.index + m[0].length;
		for (let depth = 1; depth; i++) depth += out[i] === "{" ? 1 : out[i] === "}" ? -1 : 0;
		out = out.slice(0, m.index) + out.slice(i);
	}
	return out;
}

const has = (bodies, re) => bodies.some((body) => re.test(body));
const wide = mediaBlocks(WIDE).join("\n");

test("the grid is one column below 1100px", () => {
	assert.ok(has(rules(topLevel(), ".homeGrid"), /grid-template-columns:\s*minmax\(0, 1fr\);/));
	const queries = [...new Set([...css.matchAll(/@media[^{]*/g)].map((m) => m[0].trim()))];
	const changing = queries.filter((q) => mediaBlocks(q).some((block) => has(rules(block, ".homeGrid"), /grid-template-columns/)));
	assert.deepEqual(changing, [WIDE], "only 1100px changes the grid's columns");
});

test("from 1100px the grid is the main column & a rail of 320 to 440px, in two rows", () => {
	const grid = rules(wide, ".homeGrid");
	assert.ok(has(grid, /grid-template-columns:\s*minmax\(0, 1fr\) clamp\(320px, 26vw, 440px\);/));
	assert.ok(has(grid, /grid-template-rows:\s*auto 1fr;/));
});

test("from 1100px the main column spans both rows & the rail blocks stack in column 2", () => {
	const main = rules(wide, ".homeMain");
	assert.ok(has(main, /grid-column:\s*1;/) && has(main, /grid-row:\s*1 \/ span 2;/));
	const top = rules(wide, ".homeRailTop");
	assert.ok(has(top, /grid-column:\s*2;/) && has(top, /grid-row:\s*1;/));
	const bottom = rules(wide, ".homeRailBottom");
	assert.ok(has(bottom, /grid-column:\s*2;/) && has(bottom, /grid-row:\s*2;/) && has(bottom, /align-self:\s*start;/));
});

test("the rail's boxes don't stretch", () => {
	assert.ok(/\.homeRailTop \.box,\s*\.homeRailBottom \.box\s*\{[^}]*min-height:\s*0;/.test(css));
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

test("the boards in Play the AI & Play a friend are at most 320px wide", () => {
	for (const selector of [".aiBody .boardPicture", "#friendBox .boardPicture"]) {
		assert.ok(has(rules(topLevel(), selector), /max-width:\s*320px;/), selector);
	}
});

test("the usernames found in Play a friend keep their own capitals", () => {
	const body = rules(topLevel(), ".friendForm .playerResults .btn");
	assert.ok(has(body, /text-transform:\s*none;/) && has(body, /width:\s*auto;/));
});

test("Friends & Puzzles land below the site bar like the other boxes", () => {
	for (const selector of ["#friends", "#puzzlesBox"]) { assert.ok(has(rules(topLevel(), selector), /scroll-margin-top:\s*16px;/), selector); }
});

test("an empty friend note takes no room", () => {
	assert.ok(has(rules(topLevel(), "#multiNote:empty"), /min-height:\s*0;/));
});

test("All recent games is a 48px control & a friend's name a 44px target", () => {
	assert.ok(has(rules(topLevel(), ".boxFoot .btn"), /min-height:\s*48px;/));
	assert.ok(has(rules(topLevel(), ".railList .who a"), /min-height:\s*44px;/));
	assert.ok(has(rules(topLevel(), ".railList .who .spec"), /pointer-events:\s*none;/), "the status line doesn't cover the name's target");
});

test("an outline button on a maple box changes on hover", () => {
	assert.ok(has(rules(mediaBlocks("@media (hover: hover)").join("\n"), ".boxMaple .btnLine:hover"), /border-color:\s*var\(--walnut\);/));
});

test("the boxes keep their DOM order: no order: anywhere", () => {
	assert.doesNotMatch(css, /(^|[\s;{])order\s*:/);
});

test("the head's title is clamp(48px, 6vw, 88px)", () => {
	assert.ok(has(rules(css, ".homeHead .title"), /font-size:\s*clamp\(48px, 6vw, 88px\);/));
});

test("every colour is a theme variable or a color-mix of them", () => {
	assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
	for (const [, prop, value] of css.matchAll(/((?:background-)?color|background|fill|stroke|border(?:-[a-z]+)?)\s*:\s*([^;]+);/g)) {
		// WHAT'S LEFT AFTER THE VARIABLES, color-mix(), transparent, WIDTHS & STYLES MUST BE NOTHING: NO NAMED COLOUR
		const left = value.replace(/var\(--[\w-]+\)|color-mix\(in srgb,|transparent|none|currentColor|solid|-?[\d.]+(px|%)?|[\s,)]/g, "");
		assert.equal(left, "", `${prop}: ${value}`);
	}
});
