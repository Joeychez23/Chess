/*
 *  boxMarks.test.js  --  client tests
 *	The drawn marks beside a box's first line: Home keeps only the waiting line's (its boxes open on their controls);
 *	the guest home's Play online, Play a friend, Recent games, Sign in & Analysis keep theirs. Decorative, theme colours only
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");
const home = read("js/pages/home/home.html");
const guest = read("js/pages/guest/guest.html");
const layout = read("css/homeLayout.css");
const es = JSON.parse(read("js/i18n/es/home.json"));

/** The markup of the element with this id, up to its closing tag (boxes don't nest boxes) */
function box(html, id) {
	const start = html.indexOf(`id="${id}"`);
	assert.ok(start > 0, id);
	const tag = html.lastIndexOf("<", start);
	const name = html.slice(tag + 1).match(/^\w+/)[0];
	let depth = 0;
	const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "g");
	re.lastIndex = tag;
	for (let m; (m = re.exec(html));) {
		depth += m[1] ? -1 : 1;
		if (depth === 0) { return html.slice(tag, re.lastIndex); }
	}
	throw new Error(`${id} never closes`);
}

const marks = (html) => html.match(/<svg class="boxMark"[^>]*>[\s\S]*?<\/svg>/g) || [];

test("Home: only the waiting line has a mark", () => {
	assert.equal(marks(box(home, "waitingLink")).length, 1);
	for (const id of ["soloBox", "games", "onlineBox", "finished", "puzzlesBox"]) { assert.equal(marks(box(home, id)).length, 0, id); }
	assert.doesNotMatch(home, /markIntro|puzzleIntro|puzzleMark/);
});

test("guest home: every box without a picture has one mark", () => {
	for (const id of ["onlineBox", "friendBox", "finished", "signInBox", "analysisBox"]) { assert.equal(marks(box(guest, id)).length, 1, id); }
	assert.equal(marks(box(guest, "soloBox")).length, 0);
});

test("each mark is decorative, a 64-unit tile in the Puzzles mark's frame, drawn from pm classes", () => {
	for (const svg of [...marks(home), ...marks(guest)]) {
		assert.match(svg, /aria-hidden="true"/);
		assert.match(svg, /focusable="false"/);
		assert.match(svg, /viewBox="0 0 64 64"/);
		assert.match(svg, /<rect x="1" y="1" width="62" height="62" rx="10" class="pmFrame"\/>/);
		assert.match(svg, /class="pmMove"/, "one gold stroke");
		assert.ok(!/fill="#|stroke="#|style=/.test(svg), "colours come from the theme classes");
		for (const [, name] of svg.matchAll(/class="(pm\w+)"/g)) { assert.ok(layout.includes(`.${name} {`) || layout.includes(`.${name},`), name); }
	}
});

test("a mark sits beside its box's first line, like Puzzles'", () => {
	for (const [html, id] of [[guest, "onlineBox"], [guest, "friendBox"], [guest, "finished"], [guest, "signInBox"], [guest, "analysisBox"]]) {
		assert.match(box(html, id), /<div class="markIntro">\s*<svg class="boxMark"[\s\S]*?<\/svg>\s*<p class="boxText">/, id);
	}
	assert.match(layout, /\.puzzleIntro,\s*\.markIntro \{[^}]*display:\s*flex/);
	assert.match(layout, /\.puzzleMark,\s*\.boxMark \{[^}]*width:\s*64px;[^}]*height:\s*64px/);
});

test("the waiting line's mark comes first, before its text & arrow", () => {
	assert.match(box(home, "waitingLink"), /^<a [^>]*>\s*<svg class="boxMark"[\s\S]*?<\/svg>\s*<span class="stripText">/);
});

test("the new marks' colours are theme tokens only", () => {
	const start = layout.indexOf(".pmLight {");
	const end = layout.indexOf(".pmHole {");
	assert.ok(start > 0 && end > start);
	assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(layout.slice(start, layout.indexOf("}", end))));
});

test("Home's quiet lines beside the headings have their Spanish, and the lines they replaced are gone", () => {
	for (const line of ["Paired near your rating", "Kept 25 days after the last move", "A gauntlet keeps its card"]) { assert.equal(typeof es[line], "string", line); }
	for (const line of ["Your finished games, kept 25 days after the last move. Open one to review it.", "Run a gauntlet and keep the card, or play on with no record.", "Paired with a player near your rating."]) {
		assert.equal(es[line], undefined, line);
	}
});
