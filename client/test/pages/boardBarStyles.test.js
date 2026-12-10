/*
 *  boardBarStyles.test.js  --  client tests
 *	nav.css on the board pages: Home's bar across the top in 2D (its tab bar at the foot below 800px), the Back button,
 *	the bars' heights for the rest of the page, the open menu between the bars & no bar at all in the 3D view
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../../..");
const nav = fs.readFileSync(path.join(ROOT, "client/src/css/nav.css"), "utf8");

const BOARD = "body:not(:has(.siteBar))"; // THE BOARD PAGES: play.html HAS NO SITE BAR
const FLAT = "body:has(.boardBar):not(:has(#board3D), .wants3D)"; // A BOARD PAGE IN 2D

/** Every rule as { selector, body, media } with comments dropped; media is the @ header around it, "" at the top level */
function rules(source) {
	const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");
	const out = [];
	const stack = [];
	let start = 0;
	for (let i = 0; i < plain.length; i++) {
		if (plain[i] == "{") {
			const head = plain.slice(start, i).split(";").pop().trim(); // NOT AN @import BEFORE IT
			const close = plain.indexOf("}", i);
			const next = plain.indexOf("{", i + 1);
			if (head.startsWith("@") || (next >= 0 && next < close)) { // AN AT-RULE WRAPS MORE RULES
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

const navRules = rules(nav);
/** A rule's selectors, split on the commas between them (not the ones inside :not(...) or :has(...)) */
function selectors(r) {
	const out = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i <= r.selector.length; i++) {
		const c = r.selector[i];
		if (c == "(") { depth++; } else if (c == ")") { depth--; }
		if (c === undefined || (c == "," && depth == 0)) { out.push(r.selector.slice(start, i).trim()); start = i + 1; }
	}
	return out;
}

/** The rules whose selector list holds exactly `selector` */
const find = (all, selector, media = "") => all.filter((r) => r.media == media && selectors(r).includes(selector));

/** One rule's body, failing when it's missing */
function body(all, selector, media = "") {
	const found = find(all, selector, media);
	assert.ok(found.length > 0, `${selector} has a rule${media ? ` in ${media}` : ""}`);
	return found.map((r) => r.body).join("\n");
}

const VARS = [
	["body:has(.boardBar)", "", /^\s*--bar-top:\s*57px;\s*--bar-bottom:\s*0px;\s*$/], // 56PX & ITS 1PX BORDER
	["body:has(.boardBar)", "@media (max-width: 799px)", /^\s*--bar-bottom:\s*57px;\s*$/],
	["body:has(.boardBar):has(#board3D)", "", /^\s*--bar-top:\s*0px;\s*--bar-bottom:\s*0px;\s*$/],
];
const HIDE_3D = "body:has(#board3D) .boardBar";
const HIDE_3D_ITEMS = "body:has(#board3D) .boardBar > :not(#optBtn)";
const HIDDEN = ".boardBar [hidden]";

test("the board's bar shares the site bar's look", () => {
	const bar = navRules.filter((r) => /height:\s*56px/.test(r.body) && /background-color:\s*var\(--walnut\)/.test(r.body) && /border-bottom:\s*1px solid var\(--line\)/.test(r.body));
	assert.equal(bar.length, 1);
	assert.ok(selectors(bar[0]).includes(".siteBar"));
	assert.ok(selectors(bar[0]).includes(`${FLAT} .boardBar`));
	assert.ok(find(navRules, ".siteBar #optBtn").some((r) => selectors(r).includes(`${FLAT} .boardBar #optBtn`)), "the menu button in the bar");
	assert.ok(find(navRules, ".siteBar #optBtn:hover", "@media (hover: hover)").some((r) => selectors(r).includes(`${FLAT} .boardBar #optBtn:hover`)));
	assert.ok(find(navRules, ".siteBar .tabShort", "@media (min-width: 800px)").some((r) => selectors(r).includes(`${FLAT} .boardBar .tabShort`)));
	assert.ok(find(navRules, ".siteBar .tabLong", "@media (max-width: 799px)").some((r) => selectors(r).includes(`${FLAT} .boardBar .tabLong`)));
	assert.match(body(navRules, `${FLAT} .boardBar`), /z-index:\s*23/);
	assert.match(body(navRules, ".siteBar"), /z-index:\s*20/);
});

test("no page-kind rule learned about the board's bar", () => {
	const count = (text) => navRules.flatMap(selectors).filter((s) => s.includes(text)).length;
	assert.equal(count("body:has(.siteBar)"), 27, "the site pages' rules: 26 from before the board's bar & the sidebar menu's sentence-case items");
	// 54 BEFORE THE BOARD'S BAR, MINUS THE TAB BAR TUCKED INSIDE THE MENU, PLUS THE ACCOUNT GROUP TOPPING ITS COLUMN WHEN GO TO IS EMPTY,
	// PLUS THE PRESSED KEYS: AN ITEM'S EDGE, ITS 2PX SINK & RESUME'S CREAM EDGE, PLUS THE TIGHTER KEYS & GAP FROM 700 TO 799PX (ORTICA RUNS WIDE)
	assert.equal(count("body:not(:has(.siteBar))"), 59, "the board pages' rules");
	assert.deepEqual(navRules.flatMap(selectors).filter((s) => s.includes(".siteBar)") && s.includes(".boardBar")), []);
});

test("the board's bar is drawn over the open menu by its later rule, not the shared one", () => {
	const shared = navRules.findIndex((r) => selectors(r).includes(".siteBar") && selectors(r).includes(`${FLAT} .boardBar`));
	const own = navRules.findIndex((r) => r.media == "" && selectors(r).includes(`${FLAT} .boardBar`) && /z-index:\s*23/.test(r.body));
	assert.match(navRules[shared].body, /z-index:\s*20/);
	assert.ok(own > shared, "same selector, same weight: the later rule wins");
});

test("the Account group tops its column only when the Go to group has nothing to show", () => {
	const wide = "@media (min-width: 700px)";
	const empty = `${BOARD} #menuContainer #menuButtonList:not(:has(.menuNav li:not([hidden]):not(.menuGroupName))) .menuAccount`;
	assert.match(body(navRules, empty, wide), /^\s*grid-area:\s*1 \/ 4 \/ 4;\s*$/, "rows 1 to 3, like the other columns' tall groups");
	assert.match(body(navRules, `${BOARD} #menuContainer .menuAccount`, wide), /^\s*grid-area:\s*3 \/ 4;\s*$/, "under Go to when it shows");
	assert.deepEqual(navRules.filter((r) => r.selector.includes(":not(:has(.menuNav")).map((r) => r.media), [wide]);
});

test("the board pages publish the bars' heights", () => {
	const found = VARS.map(([selector, media, value]) => {
		const rule = find(navRules, selector, media); // THE 3D RULE ALSO LISTS body.wants3D (A PAGE THAT OPENED ON 3D, ITS BOARD NOT UP YET)
		assert.equal(rule.length, 1, `${selector} ${media}`);
		assert.match(rule[0].body, value);
		return navRules.indexOf(rule[0]);
	});
	assert.ok(found[0] < found[1] && found[1] < found[2], "the 3D one comes last");
});

test("the 3D view has no bar", () => {
	assert.match(body(navRules, HIDE_3D), /^\s*display:\s*contents;\s*$/);
	assert.match(body(navRules, HIDE_3D_ITEMS), /^\s*display:\s*none;\s*$/);
	const threeD = [HIDE_3D, HIDE_3D_ITEMS, HIDDEN, ...VARS.map((v) => v[0]), "body.wants3D:has(.boardBar)", "body.wants3D .boardBar", "body.wants3D .boardBar > :not(#optBtn)"];
	const others = navRules.filter((r) => r.selector.includes(".boardBar")).filter((r) => !selectors(r).every((s) => threeD.includes(s)));
	assert.ok(others.length > 0);
	for (const r of others) {
		for (const s of selectors(r)) {
			assert.ok(!s.includes(".boardBar") || s.includes(":not(:has(#board3D), .wants3D)"), `${s} is 2D only`);
		}
	}
});

test("the Back button is a 44px target that hides and dims", () => {
	const back = body(navRules, "#siteBack");
	for (const rule of [/width:\s*44px/, /height:\s*44px/, /flex:\s*none/, /border:\s*none/, /border-radius:\s*var\(--r\)/, /background-color:\s*var\(--walnut-2\)/, /color:\s*var\(--maple\)/]) {
		assert.match(back, rule);
	}
	const svg = body(navRules, "#siteBack svg");
	for (const rule of [/width:\s*16px/, /height:\s*16px/, /stroke:\s*currentColor/, /fill:\s*none/, /stroke-width:\s*1\.8/, /stroke-linecap:\s*round/, /stroke-linejoin:\s*round/]) {
		assert.match(svg, rule);
	}
	assert.match(body(navRules, "#siteBack[hidden]"), /display:\s*none/);
	const dim = body(navRules, '#siteBack[aria-disabled="true"]');
	assert.match(dim, /opacity:\s*0?\.35/);
	assert.match(dim, /cursor:\s*default/);
	const focus = body(navRules, "#siteBack:focus-visible");
	assert.match(focus, /outline:\s*2px solid var\(--gold\)/);
	assert.match(focus, /outline-offset:\s*2px/);
	assert.match(body(navRules, '#siteBack:not([aria-disabled="true"]):hover', "@media (hover: hover)"), /background-color:\s*var\(--walnut-3\)/);
});

test("hidden links in the board's bar are not shown", () => {
	assert.match(body(navRules, HIDDEN), /display:\s*none/);
	// (0,2,0) OUT-RANKS .siteLinks a & .siteAccount a (0,1,1), WHICH SET display
});

test("the open menu sits between the bars", () => {
	const veil = body(navRules, `${BOARD} #menuContainer`);
	assert.match(veil, /inset:\s*var\(--bar-top, 0px\) 0 var\(--bar-bottom, 0px\);/);
	assert.match(veil.match(/padding:([^;]*);/)[1], /^\s*env\(safe-area-inset-top, 0px\)/, "the notch is cleared once, by the padding");
});

test("the menu's title starts at the edge when the X is up in the bar", () => {
	const phone = body(navRules, `${FLAT} #menuContainer:not(.tabs) #resultDisplay`, "@media (max-width: 699px)");
	assert.match(phone, /padding-left:\s*20px/);
	assert.match(body(navRules, `${FLAT} #menuContainer.tabs #resultDisplay`), /padding-left:\s*20px/);
	assert.match(body(navRules, `${BOARD} #menuContainer #resultDisplay`), /padding:\s*6px 20px 0 68px/, "3D keeps the room for the X");
});

test("the tab bar is no longer tucked inside the open menu", () => {
	assert.deepEqual(navRules.filter((r) => r.selector.includes("#boardTabs") && /position:\s*sticky/.test(r.body)).map((r) => r.selector), []);
	assert.ok(!nav.includes("#menuContainer:has(> #boardTabs"));
	assert.ok(!navRules.some((r) => r.selector.includes("#boardTabs:not([hidden])")), "the panel's place is style.css's, from --bar-bottom");
	assert.match(body(navRules, `${FLAT} #boardTabs`), /z-index:\s*23/);
});

test("no hex colours in the new rules", () => {
	const fresh = navRules.filter((r) => /boardBar|#siteBack/.test(r.selector));
	assert.ok(fresh.length > 5);
	assert.deepEqual(fresh.filter((r) => /#[0-9a-f]{3,8}\b/i.test(r.body)).map((r) => r.selector), []);
});

test("a link's inner words keep the link's font on the board pages, where style.css's * gives every element the label face", () => {
	const found = find(navRules, "body:has(.boardBar):not(:has(#board3D), .wants3D) .boardBar a span");
	assert.equal(found.length, 1);
	assert.match(found[0].body, /font-family:\s*inherit/);
});

test("a page that opens on 3D is laid out as 3D before its board is up, so a slow load never shows the 2D bar first", () => {
	assert.match(body(navRules, "body.wants3D:has(.boardBar)"), /--bar-top:\s*0px;\s*--bar-bottom:\s*0px;/);
	assert.match(body(navRules, "body.wants3D .boardBar"), /display:\s*contents/);
	assert.match(body(navRules, "body.wants3D .boardBar > :not(#optBtn)"), /display:\s*none/);
	assert.equal(find(navRules, "body.wants3D:has(.boardBar)")[0], find(navRules, "body:has(.boardBar):has(#board3D)")[0], "the same rule as the mounted 3D board's");
});

test("the wide menu starts 48px under the bar in 2D, and keeps its 72px where the X floats", () => {
	assert.match(body(navRules, `${FLAT} #menuContainer:not(.tabs)`, "@media (min-width: 700px)"), /padding-top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ 48px\)/);
	assert.match(body(navRules, "body:not(:has(.siteBar)) #menuContainer:not(.tabs)", "@media (min-width: 700px)"), /\+ 72px\)/);
});

test("where the links are tight the wordmark gives its room to a shown Back button", () => {
	assert.match(body(navRules, "#siteBack:not([hidden]) + .siteMark", "@media (min-width: 800px) and (max-width: 1099px)"), /display:\s*none/);
});
