/*
 *  homePlayRowStyles.test.js  --  client tests
 *	homeLayout.css: Play the AI & Play online resize by their own widths (container queries), so neither box
 *	stacks its board or stretches with a gap inside when the main column narrows beside the rail; the rail from 800px
 *	(tablets up), and Puzzles' Difficulty & Length stacking in a tablet's narrow rail
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../src/css/homeLayout.css"), "utf8");

/** Every rule as { selector, body, media } with comments dropped; media is the @ header around it, "" at the top level */
function rules(source) {
	const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");
	const out = [];
	const stack = [];
	let start = 0;
	for (let i = 0; i < plain.length; i++) {
		if (plain[i] == "{") {
			const head = plain.slice(start, i).split(";").pop().trim();
			const close = plain.indexOf("}", i);
			const next = plain.indexOf("{", i + 1);
			if (head.startsWith("@") || (next >= 0 && next < close)) {
				stack.push(head);
			} else {
				out.push({ selector: head, body: plain.slice(i + 1, close), media: stack.join(" ") });
				i = close;
			}
			start = i + 1;
		} else if (plain[i] == "}") {
			stack.pop();
			start = i + 1;
		}
	}
	return out;
}

const all = rules(css);
const find = (selector, media) => all.filter(r => r.selector == selector && r.media == media);

test("the main column, Play the AI & Play online are size containers", () => {
	for (const box of [".homeMain", "#soloBox", "#onlineBox"]) {
		assert.ok(find(box, "").some(r => /container-type:\s*inline-size/.test(r.body)), box);
	}
});

test("AI & Online sit side by side only when the main column is 720px or wider", () => {
	assert.ok(find(".playRow", "").some(r => /grid-template-columns:\s*minmax\(0, 1fr\);/.test(r.body)));
	assert.ok(find(".playRow", "@container (min-width: 720px)").some(r => /minmax\(0, 1\.75fr\) minmax\(0, 1fr\)/.test(r.body)));
	assert.ok(!all.some(r => r.selector == ".playRow" && r.media.startsWith("@media")), "no screen-width split left");
	assert.ok(find("#friendBox", "").some(r => /grid-column:\s*1 \/ -1/.test(r.body)));
});

test("Play the AI keeps its board beside the settings from a 400px box, the board shrinking first", () => {
	const split = find(".aiBody:has(.boardPicture:not([hidden]))", "@container (min-width: 400px)");
	assert.equal(split.length, 1);
	assert.match(split[0].body, /grid-template-columns:\s*minmax\(150px, 240px\) minmax\(240px, 1fr\)/);
	assert.ok(!all.some(r => r.media.includes("540px")), "the old 540px split is gone");
});

test("a wide Play online puts the five clocks in one row", () => {
	assert.ok(find(".clockGrid", "@container (min-width: 480px)").some(r => /repeat\(5, minmax\(0, 1fr\)\)/.test(r.body)));
	assert.ok(find(".clockGrid .btn:last-child", "@container (min-width: 480px)").some(r => /grid-column:\s*auto/.test(r.body)));
	assert.ok(find(".clockGrid .btn:last-child", "").some(r => /grid-column:\s*1 \/ -1/.test(r.body)), "narrow: 15+10 still spans the row");
});

test("the rail starts at 800px, so tablets get it too: 280px wide there, up to 440px", () => {
	assert.ok(find(".homeGrid", "@media (min-width: 800px)").some(r => /grid-template-columns:\s*minmax\(0, 1fr\) clamp\(280px, 28vw, 440px\)/.test(r.body)));
	assert.ok(!all.some(r => r.media.includes("1100px")), "no 1100px rail breakpoint left");
});

test("Puzzles' Difficulty & Length sit side by side, and stack when a 280px rail can't fit two 140px pickers", () => {
	assert.ok(find(".puzzlePair", "").some(r => /grid-template-columns:\s*repeat\(auto-fit, minmax\(min\(100%, 140px\), 1fr\)\)/.test(r.body)));
});
