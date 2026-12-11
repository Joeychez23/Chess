/*
 *  boardBarOffsets.test.js  --  client tests
 *	style.css on the board pages: everything pinned to the top clears the bar (--bar-top), everything pinned to the foot
 *	sits above the phone's tab bar (--bar-bottom), & with no bar (3D, other pages) nothing moves
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { stripComments, rules, naiveList, finder } = require("../helpers/cssRules.js");

const style = readSrc("css/style.css");

const styleRules = rules(style);
const { body } = finder(naiveList); // EVERY COMMA SPLITS A LIST, EVEN ONE INSIDE :not(...): HOW THIS FILE HAS ALWAYS READ IT

/** The value of one property in a rule's body */
const value = (text, prop) => (text.match(new RegExp(`(?:^|[\\s;])${prop}:\\s*([^;]+);`)) || [])[1] || "";

const PHONE = "@media (max-width: 640px)";
const BOX_OPEN = "body:has(#moveBox:not([hidden]))";

test("the status message, the offers and the move box clear the top bar", () => {
	const tops = [
		["#gameStatus", ""],
		["#drawPrompt", ""],
		["#takebackPrompt", ""],
		["#drawPrompt:not([hidden]) ~ #takebackPrompt", ""],
		["#cardPrompt", ""],
		["#moveBox", ""],
		[`${BOX_OPEN} #gameStatus`, PHONE],
		[`${BOX_OPEN} #drawPrompt`, PHONE],
		[`${BOX_OPEN} #takebackPrompt`, PHONE],
		[`${BOX_OPEN} #drawPrompt:not([hidden]) ~ #takebackPrompt`, PHONE],
	];
	for (const [selector, media] of tops) {
		assert.match(value(body(styleRules, selector, media), "top"), /^calc\(env\(safe-area-inset-top, 0px\) \+ var\(--bar-top, 0px\) \+ \d+px\)$/, selector);
	}
});

test("the clocks and their names get no top from css, the board's own placement moves them", () => {
	for (const selector of [".clock", ".clockName"]) {
		assert.equal(value(body(styleRules, selector), "top"), "", selector);
		assert.equal(value(body(styleRules, selector), "bottom"), "", selector);
	}
});

test("the replay bar and anything pinned to the foot sit above the tab bar", () => {
	assert.equal(value(body(styleRules, "#replayBar"), "bottom"), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px))");
	assert.equal(value(body(styleRules, "#gameInfo"), "bottom"), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px) + var(--replay-bar-height) + 14px)");
	assert.equal(value(body(styleRules, "#moveDeadline"), "bottom"), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px) + 14px)");
	assert.equal(value(body(styleRules, "#moveList.sheet"), "bottom"), "max(var(--chat-sheet-bottom, 0px), var(--bar-bottom, 0px))"); // THE KEYBOARD COVERS THE TAB BAR
	assert.equal(value(body(styleRules, "#moveList.inMenu"), "bottom"), "calc(env(safe-area-inset-bottom, 0px) + var(--bar-bottom, 0px) + 16px) !important");
});

test("the panel in the open menu is pinned under the bar too", () => {
	assert.equal(value(body(styleRules, "#moveList.inMenu"), "top"), "calc(env(safe-area-inset-top, 0px) + var(--bar-top, 0px) + var(--menu-head) + var(--menu-tabs) + 16px) !important");
});

test("with no bar nothing moves: every use of the bar's variables has a 0px fallback and is added", () => {
	const uses = style.match(/var\(--bar-(?:top|bottom)[^)]*\)/g) || [];
	assert.ok(uses.length >= 10, "the bar's variables are used");
	for (const use of uses) assert.match(use, /^var\(--bar-(top|bottom), 0px\)$/);
	const plain = stripComments(style);
	for (const line of plain.split("\n").filter((l) => /var\(--bar-/.test(l))) {
		assert.match(line, /(calc|max)\(.*var\(--bar-(top|bottom), 0px\)/, line.trim()); // ADDED TO TODAY'S VALUE, OR NEVER BELOW IT
	}
});

test("style.css sets neither variable and styles none of the bar's own parts", () => {
	assert.doesNotMatch(style, /--bar-(top|bottom)\s*:/);
	assert.deepEqual(styleRules.filter((r) => /\.boardBar|#siteBack|#boardTabs/.test(r.selector)).map((r) => r.selector), []);
});

test("every rule that sits a set distance from the screen's top or bottom counts the bars, so a new one can't be forgotten", () => {
	// PLACED FROM THE NOTCH OR THE HOME INDICATOR: EACH MUST ADD THE BAR ON THAT SIDE, OR BE NAMED HERE WITH ITS REASON
	const LEFT_ALONE = {
		"#moveList.sheet": "its own padding carries the inset, the keyboard covers the tab bar: max() with the chat sheet's bottom",
	};
	const missed = [];
	for (const r of styleRules) {
		for (const [side, env, bar] of [["top", "env(safe-area-inset-top", "var(--bar-top, 0px)"], ["bottom", "env(safe-area-inset-bottom", "var(--bar-bottom, 0px)"]]) {
			const text = value(r.body, side);
			if (!text.includes(env) || text.includes(bar)) { continue; }
			if (r.selector.split(",").some((s) => s.trim() in LEFT_ALONE)) { continue; }
			missed.push(`${r.media} ${r.selector} { ${side}: ${text} }`.trim());
		}
	}
	assert.deepEqual(missed, []);
});
