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
const PHONE = "@media (max-width: 799px)";
const WIDE = "@media (min-width: 800px)";
const homeCss = fs.readFileSync(path.join(__dirname, "../../../client/src/css/home.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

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

/** `text` with every @media / @supports block removed, however deeply nested: top level rules only */
function topLevel(text) {
	let out = "";
	let i = 0;
	for (let at = text.indexOf("@", i); at !== -1; at = text.indexOf("@", i)) {
		out += text.slice(i, at);
		const semi = text.indexOf(";", at), open = text.indexOf("{", at);
		if (semi !== -1 && (open === -1 || semi < open)) { i = semi + 1; continue; } // @import ...; HAS NO BLOCK
		i = open + 1;
		for (let depth = 1; depth; i++) depth += text[i] === "{" ? 1 : text[i] === "}" ? -1 : 0;
	}
	return out + text.slice(i);
}

/** [ids, classes, elements] of one selector such as `body:has(.a) #b li.c`: :is/:not/:has count their argument only (no :where) */
function specificity(selector) {
	const ids = (selector.match(/#[\w-]+/g) || []).length;
	const classes = (selector.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)(?!(?:is|not|has)\()[\w-]+/g) || []).length;
	const elements = (selector.replace(/[#.:][\w-]+|\[[^\]]*\]/g, " ").match(/[a-z][\w-]*/gi) || []).length;
	return [ids, classes, elements];
}

const atLeast = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] >= b[2];

/** Bodies of rules in `text` whose selector names `cls` and out-ranks (or ties, coming later) `rival` */
function winningRules(text, cls, rival) {
	return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter(([, sel]) => sel.split(",").some((s) => s.includes(cls) && atLeast(specificity(s.trim()), specificity(rival))))
		.map(([, , body]) => body);
}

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
		assert.ok(has(rules(css, '.siteLinks a[aria-current="page"]'), /text-decoration-color:\s*var\(--gold\)/));
		assert.ok(!css.includes('.siteMark[aria-current'), "the Chess wordmark is never underlined");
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

	test("rules for the menu button & the menu only reach pages with the site bar, or a board page's own bar in 2D", () => {
		const selectors = [...siteBarSection().matchAll(/([^{}]+)\{/g)]
			.filter(([, sel]) => !sel.trim().startsWith("@"))
			.flatMap(([, sel]) => sel.split(/,(?![^()]*\))/).map((s) => s.trim())); // NOT THE COMMA INSIDE :not(:has(#board3D), .wants3D)
		const board = selectors.filter((s) => /#optBtn|#menuContainer/.test(s));
		assert.ok(board.length > 0);
		for (const s of board) assert.match(s, /\.siteBar\b|^body:has\(\.boardBar\):not\(:has\(#board3D\), \.wants3D\) \.boardBar /, s); // THE BOARD'S BAR SHARES THE LOOK, NEVER IN 3D
	});

	test("the skip link hides until focused, then shows above the bar with a gold ring", () => {
		const link = rules(css, "body:has(.siteBar) .skipLink");
		assert.ok(has(link, /position:\s*fixed/));
		assert.ok([...link.join(";").matchAll(/z-index:\s*(\d+)/g)].some(([, z]) => Number(z) > 20), "z-index above the bar's 20");
		assert.ok(has(rules(css, "body:has(.siteBar) .skipLink:not(:focus)"), /clip-path:\s*inset\(50%\)/), "visually hidden");
		const focused = rules(css, "body:has(.siteBar) .skipLink:focus");
		assert.ok(has(focused, /outline:\s*2px solid var\(--gold\)/));
		assert.ok(has(link, /background-color:\s*var\(--walnut\)/));
	});

	test("Home shows at every width, the short Leaderboard label only on phones", () => {
		const wide = mediaBlocks(WIDE);
		assert.ok(!has(rules(css, ".siteLinks .siteHome"), /display:\s*none/), "nothing hides .siteHome");
		assert.ok(!wide.some((block) => has(rules(block, ".siteLinks .siteHome"), /display:\s*none/)), ".siteHome not hidden from 800px");
		assert.ok(wide.some((block) => has(rules(block, ".siteBar .tabShort"), /display:\s*none/)), ".tabShort hidden from 800px");
		assert.ok(mediaBlocks(PHONE).some((block) => has(rules(block, ".siteBar .tabLong"), /display:\s*none/)), ".tabLong hidden on phones");
	});

	test("below 800px Analysis & Leaderboard leave the tab bar for the sidebar's More group", () => {
		assert.ok(mediaBlocks(PHONE).some((block) => has(rules(block, ".siteLinks .tabWide"), /display:\s*none/)), ".tabWide hidden on phones");
		const sidebarItem = "#menuContainer #menuButtonList li"; // display: flex, SO A PLAIN .menuNarrow LOSES TO IT
		assert.deepEqual(specificity(sidebarItem), [2, 0, 1]);
		assert.ok(has(winningRules(topLevel(css), ".menuNarrow", sidebarItem), /display:\s*none/), ".menuNarrow hidden from 800px, beating the sidebar item rule");
		assert.ok(mediaBlocks(PHONE).some((block) => has(winningRules(block, ".menuNarrow", sidebarItem), /display:\s*flex/)), ".menuNarrow shown on phones as flex, like the other sidebar items");
	});

	test("five tabs fit a 360px phone: tab padding stays small", () => {
		const links = mediaBlocks(PHONE).flatMap((block) => rules(block, ".siteLinks a"));
		assert.ok(has(links, /padding:\s*0 2px[;\s]/));
		assert.ok(!has(rules(css, ".siteLinks a"), /letter-spacing/), "no letter-spacing on tab labels");
		assert.ok(has(links, /font-stretch:\s*100%/), "tab labels at normal width");
		assert.ok(has(links, /text-overflow:\s*ellipsis/), "ellipsis safety kept");
	});

	test("the tab bar starts below 800px, not 640px (the wide bar needs about 715px, 745px in Spanish)", () => {
		const section = siteBarSection();
		assert.doesNotMatch(section, /(?:max|min)-width:\s*6[34]\dpx/);
		assert.ok(mediaBlocks(PHONE).length > 0 && mediaBlocks(WIDE).length > 0);
	});

	test("the account area is a row of links styled like the site links", () => {
		assert.ok(has(rules(css, ".siteAccount"), /display:\s*flex/));
		assert.ok(has(rules(css, ".siteAccount"), /margin-left:\s*auto/));
		assert.ok(has(rules(css, ".siteAccount a"), /min-height:\s*44px/), "same rule as .siteLinks a");
		assert.ok(has(rules(css, ".siteLinks a"), /min-height:\s*44px/));
		assert.ok(has(rules(css, '.siteAccount a[aria-current="page"]'), /text-decoration-color:\s*var\(--gold\)/));
		assert.ok(has(rules(css, ".siteAccount a:focus-visible"), /outline:\s*2px solid var\(--gold\)/));
		assert.equal(mediaBlocks(PHONE).flatMap((block) => rules(block, ".siteAccount")).length, 0, "stays in the top bar on phones");
	});

	test("sidebar groups show their label above them", () => {
		const label = rules(css, 'body:has(.siteBar) #menuContainer #menuButtonList ul[role="group"][aria-label]::before');
		assert.ok(has(label, /content:\s*attr\(aria-label\)\s*\/\s*""/));
		for (const re of [/font-family:\s*var\(--font-label\)/, /font-size:\s*13px/, /color:\s*var\(--muted\)/]) assert.ok(has(label, re), String(re));
	});

	test("legal & help items are small text links with a 44px hit area", () => {
		for (const group of [".menuLegal", ".menuHelp"]) {
			const item = rules(css, `body:has(.siteBar) #menuContainer ${group} .menuButton`);
			for (const re of [/font-family:\s*var\(--font-label\)/, /font-size:\s*13\.5px/, /color:\s*var\(--muted\)/, /min-height:\s*44px/, /background-color:\s*transparent/]) assert.ok(has(item, re), `${group} ${re}`);
		}
	});

	test("the shortcut hint is small muted text", () => {
		const keys = rules(css, "body:has(.siteBar) #menuContainer .siteKeys");
		for (const re of [/font-family:\s*var\(--font-label\)/, /font-size:\s*13px/, /color:\s*var\(--muted\)/]) assert.ok(has(keys, re), String(re));
	});

	test("the shortcut hint hides on touch-only devices", () => {
		assert.ok(mediaBlocks("@media (hover: none)").some((block) => has(rules(block, "body:has(.siteBar) #menuContainer .siteKeys"), /display:\s*none/)));
	});

	test("the bar & the phone tab bar lift off the page", () => {
		assert.ok(has(rules(css, ".siteBar"), /box-shadow:\s*0 6px 18px rgba\(0,\s*0,\s*0,\s*0\.35\)/));
		const tabs = mediaBlocks(PHONE).flatMap((block) => rules(block, ".siteLinks"));
		assert.ok(has(tabs, /box-shadow:\s*0 -6px 18px rgba\(0,\s*0,\s*0,\s*0\.35\)/));
	});
});

describe("home text contrast", () => {
	test("spec text in a box takes the box's --ink2, as weak as .spec so .note still wins", () => {
		assert.ok(has(rules(homeCss, ".box :where(.spec)"), /color:\s*var\(--ink2\)/));
		assert.equal(rules(homeCss, ".boxBaize .spec").length, 0, "no box rule that outranks .note");
	});

	test("spec text on maple boxes mixes walnut into maple, no fixed brown", () => {
		assert.ok(has(rules(homeCss, ".boxMaple"), /--ink2:\s*color-mix\(in srgb, var\(--walnut\) 72%, var\(--maple\)\)/));
		assert.doesNotMatch(homeCss, /#7a6648/i);
	});

	test("spec text on green boxes is mostly maple", () => {
		assert.ok(has(rules(homeCss, ".boxBaize"), /--ink2:\s*color-mix\(in srgb, var\(--maple\) 78%, var\(--baize-2\)\)/));
	});

	test("a status note keeps a gold diamond, the text's own colour on maple", () => {
		assert.ok(has(rules(homeCss, ".spec.note:not(:empty)::before"), /background-color:\s*var\(--gold\)/));
		assert.ok(has(rules(homeCss, ".boxMaple .spec.note::before"), /background-color:\s*currentColor/));
	});
});
