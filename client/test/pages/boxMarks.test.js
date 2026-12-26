/*
 *  boxMarks.test.js  --  client tests
 *	The drawn marks: beside each box's heading & its quiet line, on Home & the guest home. One size on both pages. Decorative, theme colours only
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");

const read = readSrc;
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

test("Home: every box has one mark, before its heading", () => {
	assert.equal(marks(box(home, "waitingLink")).length, 1);
	for (const id of ["soloBox", "games", "onlineBox", "finished", "puzzlesBox"]) {
		assert.equal(marks(box(home, id)).length, 1, id);
		assert.match(box(home, id), /<div class="boxHead">\s*<svg class="boxMark"[\s\S]*?<\/svg>\s*<h2 class="label">/, id);
	}
});

test("guest home: every box has one mark", () => {
	for (const id of ["soloBox", "onlineBox", "puzzlesBox", "analysisBox", "signInBox"]) { assert.equal(marks(box(guest, id)).length, 1, id); }
});

test("a box both pages have carries the same mark on both", () => {
	const drawing = (svg) => svg.replace(/<!--[\s\S]*?-->|\s+/g, "");
	for (const id of ["soloBox", "onlineBox", "puzzlesBox"]) { assert.equal(drawing(marks(box(home, id))[0]), drawing(marks(box(guest, id))[0]), id); }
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

test("on the guest home too a mark comes before its box's heading & quiet line", () => {
	for (const [html, id] of [[guest, "soloBox"], [guest, "onlineBox"], [guest, "puzzlesBox"], [guest, "analysisBox"], [guest, "signInBox"]]) {
		assert.match(box(html, id), /<div class="boxHead">\s*<svg class="boxMark"[\s\S]*?<\/svg>\s*<h2 class="label">[^<]+<\/h2><span class="spec">/, id);
	}
	assert.match(layout, /\n\.boxMark \{[^}]*width:\s*48px;[^}]*height:\s*48px/);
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
	for (const line of ["Levels from about 600 Elo up", "Paired near your rating", "Kept 25 days after the last move", "A gauntlet keeps its card"]) { assert.equal(typeof es[line], "string", line); }
	for (const line of ["Your finished games, kept 25 days after the last move. Open one to review it.", "Run a gauntlet and keep the card, or play on with no record.", "Paired with a player near your rating."]) {
		assert.equal(es[line], undefined, line);
	}
});
