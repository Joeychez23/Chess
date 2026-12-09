// THE PROFILE PAGE'S LOOK (client/src/css/profile.css): THEME COLOURS ONLY, HOVER WHERE A POINTER HOVERS, THE WALNUT GAME ROWS,
// EIGHT GAMES UNTIL SHOW ALL, A CHART LINE THAT KEEPS ITS WIDTH, A LONG NAME THAT WRAPS, & NO OLD NUMBERED-BOX LAYOUT

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../src/css/profile.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (selector) => new RegExp(`(?:^|[\\n},])\\s*${selector.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")}\\s*(?:,[^{]*)?\\{([^}]*)\\}`).exec(css)?.[1] || ""; // ALSO ONE SELECTOR OF A LIST

/** The css with every `@media <header> { ... }` block taken out */
function without(source, header) {
	let out = source;
	for (let at = out.indexOf(header); at != -1; at = out.indexOf(header)) {
		let depth = 0, i = out.indexOf("{", at);
		for (; i < out.length; i++) {
			if (out[i] == "{") { depth++; }
			if (out[i] == "}" && --depth == 0) { break; }
		}
		out = out.slice(0, at) + out.slice(i + 1);
	}
	return out;
}

test("colours come only from the theme", () => {
	assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i);
});

test("hover only where a pointer can hover", () => {
	assert.doesNotMatch(without(css, "@media (hover: hover)"), /:hover/);
});

test("the recent games rows are maple on walnut", () => {
	assert.match(rule("#recentBox .gameRows li > a"), /color:\s*var\(--maple\)/);
});

test("only eight games show until Show all", () => {
	assert.match(rule("#recentList:not(.all) > li:nth-child(n+9)"), /display:\s*none/);
});

test("the chart line keeps its width at every size", () => {
	assert.match(rule("#ratingLine"), /vector-effect:\s*non-scaling-stroke/);
});

test("a long name never widens the page", () => {
	assert.match(rule(".profileTitle"), /overflow-wrap:\s*anywhere/);
	assert.match(rule(".profileWho"), /min-width:\s*0/);
});

test("the old numbered layout rules are gone", () => {
	assert.doesNotMatch(css, /#gauntletBox\b|#recentGauntletsBox|min-width:\s*1280px/);
});

test("losses and aborted games are marked without colour alone", () => {
	assert.match(rule(".recBar .l"), /box-shadow:\s*inset/);
	assert.match(rule(".mark.a"), /dashed/);
});

test("word strings on the profile are the label face; the numbers-only chart range is --font-mono", () => {
	for (const selector of [".box p.recordCounts", ".ratingTrend", ".chartAxis", ".chartTip"]) {
		assert.match(rule(selector), /font-family:\s*var\(--font-label\)/, selector);
	}
	assert.match(rule("#chartRange"), /font-family:\s*var\(--font-mono\)/);
	assert.match(rule("#chartRange"), /font-variant-numeric:\s*tabular-nums/);
});

test("the gauntlet card buttons keep .btn's own font size", () => {
	assert.doesNotMatch(rule(".cardRow .btn"), /font-size/);
});
