/*
 *  homePlayRowStyles.test.js  --  client tests
 *	homeLayout.css: Play the AI & Play online resize by their own widths (container queries), so neither box
 *	stacks its board or stretches with a gap inside when the main column narrows beside the rail; the rail from 800px
 *	(tablets up), and Puzzles' Difficulty & Length stacking in a tablet's narrow rail
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { rules } = require("../helpers/cssRules.js");

const css = readSrc("css/homeLayout.css");

const all = rules(css);
const find = (selector, media) => all.filter(r => r.selector == selector && r.media == media);

test("Play the AI & Play online are size containers", () => {
	for (const box of ["#soloBox", "#onlineBox"]) {
		assert.ok(find(box, "").some(r => /container-type:\s*inline-size/.test(r.body)), box);
	}
});

test("under 800px, AI & Online sit side by side, AI 1.75x as wide, only when the row is 738px or wider; under it they wrap to full width", () => {
	const row = find(".playRow", "");
	assert.ok(row.some(r => /display:\s*flex/.test(r.body) && /flex-wrap:\s*wrap/.test(r.body) && /gap:\s*var\(--home-gap\)/.test(r.body)), "the grid's gap: 16px from 800px");
	assert.ok(find(".playRow > .box", "").some(r => /min-width:\s*0/.test(r.body)));
	assert.ok(find("#soloBox", "").some(r => /flex:\s*7 1 462px/.test(r.body)), "7:4 bases & growth keep the 1.75 ratio");
	assert.ok(find("#onlineBox", "").some(r => /flex:\s*4 1 264px/.test(r.body)), "462 + 264 + 12px gap = 738px: narrower, AI's board would stack & stretch Online to twice its height");
	assert.ok(!all.some(r => r.selector == ".playRow" && /grid-template-columns|flex/.test(r.body) && r.media.startsWith("@")), "no screen-width or container split of the bare row (from 800px it's .homeBand .playRow)");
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

/* ---------------------------------------------------------------- */
// The signed-in Home (.homeBand) from 800px: what stretches so no box is left half empty
/* ---------------------------------------------------------------- */
const WIDE = "@media (min-width: 800px)";

test("the clocks' rows grow with the box at every screen width: beside Play the AI below 800px too, no gap over them", () => {
	assert.ok(find(".clockGrid", "").some(r => /flex:\s*1;/.test(r.body) && /grid-auto-rows:\s*minmax\(58px, 1fr\)/.test(r.body)));
});

test("from 800px, Play the AI's settings & Puzzles' rows share their box's spare height", () => {
	assert.ok(find(".homeBand .aiBody", WIDE).some(r => /flex:\s*1;/.test(r.body)));
	assert.ok(find(".homeBand .aiSettings", WIDE).some(r => /align-self:\s*stretch/.test(r.body)));
	assert.ok(find(".homeBand .aiSettings .field", WIDE).some(r => /flex:\s*1;/.test(r.body) && /justify-content:\s*space-between/.test(r.body)));
	assert.ok(find(".homeBand #puzzleStart", WIDE).some(r => /flex:\s*1;/.test(r.body) && /align-content:\s*space-between/.test(r.body)));
});

test("the guest's Difficulty & Theme share a row in Puzzles' wide column, so Analysis beside it has no gap", () => {
	assert.ok(find(".guestBand #puzzleStart > .puzzlePick", WIDE).some(r => /flex:\s*1 1 200px/.test(r.body)));
	assert.ok(find(".guestBand #puzzleStart > .btn", WIDE).some(r => /flex-basis:\s*100%/.test(r.body)), "Start stays under them, not squeezed in beside them");
});

test("from 1150px with no open AI game, Difficulty & Length sit side by side, so Puzzles is as short as Play the AI", () => {
	assert.ok(find(".homeBand:not(:has(.boardPicture:not([hidden]))) .puzzlePair", "@media (min-width: 1150px)").some(r => /repeat\(2, minmax\(0, 1fr\)\)/.test(r.body)));
});

test("from 800px, the clocks stay two, two & one at every box width", () => {
	assert.ok(find(".homeBand .clockGrid", WIDE).some(r => /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/.test(r.body)));
	assert.ok(find(".homeBand .clockGrid .btn:last-child", WIDE).some(r => /grid-column:\s*1 \/ -1/.test(r.body)), "15+10 spans the row in a wide box too");
});

test("signed in from 800px, Recent Games' rows share the list's spare height, up to 64px each", () => {
	assert.ok(find(".homeBand #finishedList", WIDE).some(r => /flex:\s*1;/.test(r.body)));
	assert.ok(find(".homeBand #finishedList li", WIDE).some(r => /flex:\s*1 1 auto/.test(r.body) && /max-height:\s*64px/.test(r.body)));
});

test("signed in from 800px, Start gauntlet & Unlimited share a row when both fit; from 1150px Puzzles has one picker a row", () => {
	assert.ok(find(".homeBand #puzzleStart", WIDE).some(r => /flex-direction:\s*row/.test(r.body) && /flex-wrap:\s*wrap/.test(r.body)));
	assert.ok(find(".homeBand #puzzleStart > *", WIDE).some(r => /flex:\s*1 1 100%/.test(r.body)), "the pickers keep the full width");
	assert.ok(find(".homeBand #puzzleStart > .btn", WIDE).some(r => /flex:\s*1 1 auto/.test(r.body) && /width:\s*auto/.test(r.body)));
	assert.ok(find(".homeBand .puzzlePair", "@media (min-width: 1150px)").some(r => /grid-template-columns:\s*minmax\(0, 1fr\)/.test(r.body)));
});

test("beside the opened list of all recent games (800 to 1149px), Puzzles keeps its own height", () => {
	const open = find('.homeBand:has(#recentToggle[aria-expanded="true"]) #puzzlesBox', "@media (min-width: 800px) and (max-width: 1149px)");
	assert.ok(open.some(r => /align-self:\s*start/.test(r.body)), "stretched, it was 20 rows tall & mostly empty");
});
