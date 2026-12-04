/*
 *  siteBarStyles.test.js  --  chess server tests
 *	The site bar on every regular page (client/src/css/nav.css): the fixed top bar, the menu as a left sidebar & the phone tab bar
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../../client/src/css/nav.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const PHONE = "@media (max-width: 639px)";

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

const has = (bodies, re) => bodies.some((body) => re.test(body));

/** The Site Bar section of nav.css, comments removed */
function siteBarSection() {
	const raw = fs.readFileSync(path.join(__dirname, "../../../client/src/css/nav.css"), "utf8");
	const start = raw.indexOf("/* Site Bar */");
	assert.ok(start !== -1, "a /* Site Bar */ section");
	const next = raw.indexOf("/* ----", raw.indexOf("\n", raw.indexOf("/* ----", start) + 1));
	return raw.slice(start, next === -1 ? undefined : next).replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("the site bar styles", () => {
	test("the site bar is fixed at the top and 56px tall", () => {
		const bar = rules(css, ".siteBar");
		assert.ok(has(bar, /position:\s*fixed/) && has(bar, /\btop:/) && has(bar, /(?:^|[;\s])(?:min-)?height:\s*56px/));
	});

	test("the menu button sits in the bar, not fixed at the top right", () => {
		assert.ok(has(rules(css, ".siteBar #optBtn"), /position:\s*(?:static|relative)/));
	});

	test("the sidebar opens from the left edge", () => {
		const side = rules(css, "body:has(.siteBar) #menuContainer");
		for (const re of [/\bleft:\s*0[;\s]/, /\btop:\s*0[;\s]/, /\bbottom:\s*0[;\s]/, /width:\s*min\(300px,\s*85vw\)/]) assert.ok(has(side, re), String(re));
	});

	test("phones put the site links in a bottom tab bar", () => {
		const links = mediaBlocks(PHONE).flatMap((block) => rules(block, ".siteLinks"));
		assert.ok(links.some((body) => /position:\s*fixed/.test(body) && /\bbottom:/.test(body) && /env\(safe-area-inset-bottom/.test(body)));
	});

	test("phone pages leave room for the tab bar", () => {
		const body = mediaBlocks(PHONE).flatMap((block) => rules(block, "body:has(.siteBar)"));
		assert.ok(has(body, /padding-bottom:[^;]*env\(safe-area-inset-bottom/));
	});

	test("tab bar links share the width and cut long words", () => {
		const links = mediaBlocks(PHONE).flatMap((block) => rules(block, ".siteLinks a"));
		for (const re of [/flex:\s*1 1 0[;\s]/, /min-width:\s*0[;\s]/, /text-overflow:\s*ellipsis/]) assert.ok(has(links, re), String(re));
	});

	test("anchors & focus scrolls land clear of the bar and the phone tab bar", () => {
		const clears = (bodies, side, inset) => bodies.some((body) => {
			const value = body.match(new RegExp(`scroll-padding-${side}:([^;}]*)`))?.[1] ?? "";
			return value.includes(`env(safe-area-inset-${inset}`) && [...value.matchAll(/(\d+)px/g)].some(([, px]) => Number(px) >= 56);
		});
		assert.ok(clears(rules(css, "html:has(.siteBar)"), "top", "top"), "scroll-padding-top on html:has(.siteBar)");
		assert.ok(clears(mediaBlocks(PHONE).flatMap((block) => rules(block, "html:has(.siteBar)")), "bottom", "bottom"), "scroll-padding-bottom on phones");
		assert.doesNotMatch(css, /scroll-margin/, "scroll-padding only: a margin would add to it");
	});

	test("the site bar uses theme colours only", () => {
		const section = siteBarSection();
		assert.doesNotMatch(section, /#[0-9a-f]{3,8}\b/i);
		for (const [colour] of section.matchAll(/rgba?\([^)]*\)/g)) assert.match(colour, /^rgba\(0,\s*0,\s*0,/);
	});

	test("the current link is marked", () => {
		for (const selector of ['.siteLinks a[aria-current="page"]', '.siteMark[aria-current="page"]']) {
			assert.ok(has(rules(css, selector), /text-decoration-color:\s*var\(--gold\)/), selector);
		}
	});

	test("the wordmark is a 44px touch target", () => {
		const mark = rules(css, ".siteMark");
		assert.ok([...mark.join(";").matchAll(/(?:^|[;\s])(?:min-)?height:\s*(\d+)px/g)].some(([, px]) => Number(px) >= 44));
	});

	test("transitions only run when reduced motion is off", () => {
		const section = siteBarSection();
		const query = /@media[^{]*prefers-reduced-motion:\s*no-preference[^{]*\{/;
		let outside = section;
		for (let at = outside.search(query); at !== -1; at = outside.search(query)) {
			let i = outside.indexOf("{", at) + 1;
			for (let depth = 1; depth; i++) depth += outside[i] === "{" ? 1 : outside[i] === "}" ? -1 : 0;
			outside = outside.slice(0, at) + outside.slice(i);
		}
		assert.doesNotMatch(outside, /\btransition(?:-[a-z]+)?\s*:/);
	});

	test("rules for the menu button & the menu only reach pages with the site bar", () => {
		const selectors = [...siteBarSection().matchAll(/([^{}]+)\{/g)]
			.filter(([, sel]) => !sel.trim().startsWith("@"))
			.flatMap(([, sel]) => sel.split(",").map((s) => s.trim()));
		const board = selectors.filter((s) => /#optBtn|#menuContainer/.test(s));
		assert.ok(board.length > 0);
		for (const s of board) assert.match(s, /\.siteBar\b/, s);
	});
});
