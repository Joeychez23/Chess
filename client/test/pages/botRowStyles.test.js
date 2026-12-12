/*
 *  botRowStyles.test.js  --  client tests
 *	style.css: the bot's row in AI games (#botDisplay). Its line shows inside the tag, not in a bubble above it,
 *	& the row keeps one size whether the bot talks or not, so the move panel can stop above it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { rules, body: bodyIn } = require("../helpers/cssRules.js");

const style = readSrc("css/style.css");

const all = rules(style);
const body = (selector, media = "") => bodyIn(all, selector, media);

const TALK = "#botTag:has(#botLine:not(:empty))";
const MOTION = "@media (prefers-reduced-motion: no-preference)";
const botRules = all.filter((r) => /#bot/.test(r.selector));

test("the bot's row is a fixed 80px high and up to 320px wide, its tag at the bottom left", () => {
	const row = body("#botDisplay");
	assert.match(row, /--bot-row:\s*80px/);
	assert.match(row, /(^|[^-])height:\s*var\(--bot-row\)/);
	assert.match(row, /(^|[^-])width:\s*min\(320px, calc\(100vw - 32px\)\)/);
	assert.match(row, /flex-direction:\s*column/);
	assert.match(row, /justify-content:\s*flex-end/);
	assert.match(row, /align-items:\s*flex-start/);
	assert.doesNotMatch(row, /min-height|max-height/); // ONE HEIGHT, OR THE PANEL ABOVE COULD BE COVERED
});

test("a talking tag turns maple with walnut text and a 1px gold ring", () => {
	const tag = body(TALK);
	assert.match(tag, /background(-color)?:\s*var\(--maple\)/);
	assert.match(tag, /(^|[^-])color:\s*var\(--walnut\)/);
	assert.match(tag, /box-shadow:\s*inset 0 0 0 1px var\(--gold\)/);
});

test("while the bot talks its name is an 11px sentence-case walnut-3 label", () => {
	const name = body(`${TALK} #botName`);
	assert.match(name, /font-size:\s*11px/);
	assert.doesNotMatch(name, /text-transform|letter-spacing/);
	assert.match(name, /(^|[^-])color:\s*var\(--walnut-3\)/);
	assert.match(body("#botName"), /white-space:\s*nowrap/); // A LONG NAME STAYS ONE LINE, TALKING OR NOT, THE TAG FITS THE ROW
	assert.match(body("#botName"), /text-overflow:\s*ellipsis/);
});

test("the line is 14px walnut at line-height 1.3, clamped to 3 lines", () => {
	const line = body("#botLine");
	assert.match(line, /font-size:\s*14px/);
	assert.match(line, /line-height:\s*1\.3/);
	assert.match(line, /(^|[^-])color:\s*var\(--walnut\)/);
	assert.match(line, /display:\s*-webkit-box/); // THE CLAMP ONLY WORKS ON A -webkit-box
	assert.match(line, /-webkit-box-orient:\s*vertical/);
	assert.match(line, /-webkit-line-clamp:\s*3/);
	assert.match(line, /overflow:\s*hidden/);
});

test("the name and line stack in a column", () => {
	assert.match(body("#botWords"), /flex-direction:\s*column/);
	assert.match(body("#botWords"), /min-width:\s*0/); // WITHOUT IT THE LINE WON'T WRAP INSIDE THE ROW
});

test("the name, line and initial set the label face themselves", () => {
	assert.match(body("#botTag *"), /font-family:\s*var\(--font-label\)/);
});

test("an empty line is not shown", () => {
	assert.match(body("#botLine:empty"), /display:\s*none/);
});

test("the old bubble's arrow is gone", () => {
	assert.equal(all.filter((r) => /#botLine::after/.test(r.selector)).length, 0);
});

test("while the bot talks its initial circle inverts to walnut with a maple letter", () => {
	const initial = body(`${TALK} #botInitial`);
	assert.match(initial, /background(-color)?:\s*var\(--walnut\)/);
	assert.match(initial, /(^|[^-])color:\s*var\(--maple\)/);
});

test("the avatar and initial stay 40px circles", () => {
	const circle = body("#botAvatar");
	assert.match(circle, /width:\s*40px/);
	assert.match(circle, /height:\s*40px/);
	assert.match(circle, /border-radius:\s*50%/);
	assert.match(body("#botInitial"), /width:\s*40px/);
});

test("the tag's colour change only animates when motion is allowed, ease-out within 200ms", () => {
	botRules.filter((r) => r.media != MOTION).forEach((r) => assert.doesNotMatch(r.body, /transition/, `${r.selector} has no transition outside ${MOTION}`));
	const moving = body("#botTag", MOTION);
	const times = [...(moving.match(/transition:[^;]*/)?.[0] || "").matchAll(/(\d+)ms/g)].map((m) => Number(m[1]));
	assert.ok(times.length > 0, "the tag has a transition");
	times.forEach((ms) => assert.ok(ms <= 200, `every part of the transition is 200ms or less (${ms}ms)`));
	assert.match(moving, /ease-out/);
});

test("the bot's rules use theme colours, no hex", () => {
	botRules.forEach((r) => assert.doesNotMatch(r.body, /#[0-9a-fA-F]{3,8}\b/, `${r.selector} has no hex colour`));
});
