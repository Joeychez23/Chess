// friends.css AS TEXT: THE GRID, THE ROSTER'S TWO COLUMNS, THE TITLE FONT, HOVER & THE THEME COLOURS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { stripComments, blockAt } = require("../helpers/cssRules.js");

const css = stripComments(readSrc("css/friends.css"));

/** The body of the block that opens with head, braces balanced */
const block = (head) => blockAt(css, head);

test("one column, then roster beside a rail from 1100px", () => {
	assert.match(block(".friendsGrid {"), /grid-template-columns:\s*minmax\(0, 1fr\);/);
	const wide = block("@media (min-width: 1100px)");
	assert.match(wide, /grid-template-columns:\s*minmax\(0, 1fr\) clamp\(340px, 30vw, 460px\)/);
	assert.match(wide, /#challenge \.friendForm\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/);
});

test("a list's group hides with it", () => {
	assert.match(css, /\.group:has\(> ul\[hidden\]\)\s*\{\s*display:\s*none;\s*\}/);
});

test("the roster splits in two from 680px of box", () => {
	assert.match(css, /#roster\s*\{\s*container-type:\s*inline-size;/);
	assert.match(block("@container (min-width: 680px)"), /\.roster\s*\{\s*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/);
});

test("friend names use the title font", () => {
	assert.match(block(".roster .who a {"), /font-family:\s*var\(--font-title\);/);
});

test("hover only where there is hover", () => {
	const outside = css.replace(/@media \(hover: hover\)\s*\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "");
	assert.doesNotMatch(outside, /:hover/);
	assert.match(css, /@media \(hover: hover\)/);
});

test("no hex colours", () => {
	assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b(?![\w-])/);
	assert.doesNotMatch(css, /\brgba?\(/, "theme tokens or color-mix() of them only");
	assert.doesNotMatch(css, /\.emptyRoster|\.invitesStrip/, "the mockup's empty roster & Home strip are not here");
});

test("the friend game's board is capped like Home's", () => {
	assert.match(css, /#challenge \.boardPicture\s*\{\s*max-width:\s*320px;\s*\}/);
});
