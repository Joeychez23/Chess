/*
 *  navStyles.test.js  --  client tests
 *	nav.css: the site bar across the top of every regular page, its tab bar on phones, only palette variables & no tiny text
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { blockAt: block } = require("../helpers/cssRules.js");

const css = readSrc("css/nav.css");
const menuRules = css.slice(css.indexOf("#optBtn {")); // EVERYTHING AFTER :root & THE SCROLLBARS

test("the menu's rules use no hex colours, only the palette variables", () => {
	assert.ok(menuRules.length > 0);
	const values = [...menuRules.matchAll(/:[^;{}]*;/g)].map((m) => m[0]);
	assert.deepEqual(values.filter((v) => /#[0-9a-f]{3,8}\b/i.test(v)), []);
});

test("no font size under 11px", () => {
	const sizes = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
	assert.ok(sizes.length > 0);
	assert.deepEqual(sizes.filter((size) => size < 11), []);
});

test("the menu button sits top left, 6px down and 8px in", () => {
	assert.match(css, /--menu-btn-top:\s*6px;/);
	assert.match(css, /--menu-btn-left:\s*8px;/);
});

test("the site bar is fixed across the top, 56px tall under the notch, over a 1px line", () => {
	const siteBar = block(css, ".siteBar,\nbody:has(.boardBar):not(:has(#board3D), .wants3D) .boardBar {"); // THE BOARD BAR SHARES IT IN 2D
	assert.match(siteBar, /position:\s*fixed/);
	assert.match(siteBar, /box-sizing:\s*content-box/);
	assert.match(siteBar, /height:\s*56px/);
	assert.match(siteBar, /border-bottom:\s*1px solid var\(--line\)/);
	assert.match(block(css, "html:has(.siteBar) {"), /scroll-padding-top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ 57px\)/, "anchors stop below the bar and its line");
});

test("below 800px the site links are a 56px tab bar fixed to the bottom, above the home indicator", () => {
	const tabBar = block(block(css, "@media (max-width: 799px) {"), ".siteLinks {");
	assert.match(tabBar, /position:\s*fixed/);
	assert.match(tabBar, /bottom:\s*0/);
	assert.match(tabBar, /height:\s*56px/);
	assert.match(tabBar, /env\(safe-area-inset-bottom, 0px\)/);
});

test("the wordmark, the account links and the sidebar's small links are 44px touch targets", () => {
	for (const opener of [".siteMark {", ".siteAccount a {", "body:has(.siteBar) #menuContainer .menuHelp .menuButton {"]) {
		assert.match(block(css, opener), /min-height:\s*44px/, opener);
	}
});

test("the page you are on has a 2px gold line under its link", () => {
	const current = block(css, '.siteAccount a[aria-current="page"] {');
	assert.match(css, /\.siteLinks a\[aria-current="page"\],\s*\.siteAccount a\[aria-current="page"\] \{/);
	assert.match(current, /text-decoration-color:\s*var\(--gold\)/);
	assert.match(current, /text-decoration-thickness:\s*2px/);
});
