/*
 *  boardMenuStyles.test.js  --  client tests
 *	nav.css & style.css on the board pages: the menu button top left, the menu as a full-screen see-through overlay,
 *	its tabs on phones, the move list panel pinned inside it & the z-index ladder that keeps offers above it
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const nav = fs.readFileSync(path.join(__dirname, "../../src/css/nav.css"), "utf8");
const style = fs.readFileSync(path.join(__dirname, "../../src/css/style.css"), "utf8");

const BOARD = "body:not(:has(.siteBar))"; // THE BOARD PAGES: play.html HAS NO SITE BAR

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
const styleRules = rules(style);

/** The rules whose selector list holds exactly `selector` */
const find = (all, selector, media = "") => all.filter((r) => r.media == media && r.selector.split(",").map((s) => s.trim()).includes(selector));

/** One rule's body, failing when it's missing */
function body(all, selector, media = "") {
	const found = find(all, selector, media);
	assert.ok(found.length > 0, `${selector} has a rule${media ? ` in ${media}` : ""}`);
	return found.map((r) => r.body).join("\n");
}

const zIndex = (text) => Number((text.match(/z-index:\s*(\d+)/) || [])[1]);

test("the menu button sits top left, 44px, under the notch", () => {
	const btn = body(navRules, "#optBtn");
	assert.match(btn, /top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ var\(--menu-btn-top\)\)/);
	assert.match(btn, /left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ var\(--menu-btn-left\)\)/);
	assert.match(btn, /width:\s*44px/);
	assert.match(btn, /height:\s*44px/);
	assert.match(btn, /border-radius:\s*var\(--r\)/);
	assert.match(btn, /color-mix\(in srgb, var\(--gold\) 45%, transparent\)/); // THE GOLD EDGE STAYS
	assert.doesNotMatch(btn, /(^|[\s;-])right:/);
	assert.match(nav, /--menu-btn-top:\s*6px;/);
	assert.match(nav, /--menu-btn-left:\s*8px;/);
	assert.match(nav, /--menu-head:\s*56px;/);
	assert.match(nav, /--menu-tabs:\s*48px;/);
	assert.doesNotMatch(nav + style, /--menu-btn-right/);
});

test("the open menu covers the screen between the bars in a see-through walnut veil", () => {
	const veil = body(navRules, `${BOARD} #menuContainer`);
	assert.match(veil, /inset:\s*var\(--bar-top, 0px\) 0 var\(--bar-bottom, 0px\);/); // BOTH 0 IN 3D: THE WHOLE SCREEN
	assert.equal(zIndex(veil), 22);
	assert.match(veil, /background-color:\s*color-mix\(in srgb, var\(--walnut\) 72%, transparent\)/);
	assert.match(veil, /(^|\s)backdrop-filter:\s*blur\(3px\) saturate\(0\.85\)/);
	assert.match(veil, /-webkit-backdrop-filter:\s*blur\(3px\) saturate\(0\.85\)/);
	const padding = veil.match(/padding:([^;]*);/)[1];
	for (const side of ["top", "right", "bottom", "left"]) {
		assert.match(padding, new RegExp(`env\\(safe-area-inset-${side}, 0px\\)`), `padding clears the ${side} inset`);
	}
});

test("the site bar's sidebar keeps its own menu rules, the old dropdown card is gone", () => {
	const base = body(navRules, "#menuContainer");
	assert.equal(zIndex(base), 19); // THE SIDEBAR STAYS UNDER THE BAR (20)
	assert.doesNotMatch(base, /(^|\s)(top|right|width|max-height):/);
	assert.ok(!navRules.some((r) => /:has\(ul:nth-child\([36]\)\)/.test(r.selector)), "no short-screen column rules");
	assert.ok(!styleRules.some((r) => /^body #menuContainer$/.test(r.selector)), "style.css no longer sizes the menu");
	assert.ok(!navRules.some((r) => /column-count/.test(r.body) && !/siteBar/.test(r.selector)), "no column counts outside the sidebar");
});

test("offers and the status message stay above the open menu, the clocks below", () => {
	for (const id of ["#gameStatus", "#drawPrompt", "#takebackPrompt", "#cardPrompt"]) {
		assert.equal(zIndex(body(styleRules, id)), 25, `${id} is 25`);
	}
	assert.equal(zIndex(body(navRules, "#optBtn")), 24);
	assert.equal(zIndex(body(styleRules, "#moveList.inMenu")), 23);
	assert.ok(zIndex(body(styleRules, ".clock")) < 22);
	assert.ok(zIndex(body(styleRules, ".clockName")) < 22);
});

test("the panel in the menu is pinned under the tabs, above the home bar", () => {
	const panel = body(styleRules, "#moveList.inMenu");
	assert.match(panel, /top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ var\(--bar-top, 0px\) \+ var\(--menu-head\) \+ var\(--menu-tabs\) \+ 16px\) !important/); // UNDER THE BOARD PAGES' BAR TOO (0 IN 3D)
	assert.match(panel, /bottom:\s*calc\(env\(safe-area-inset-bottom, 0px\) \+ var\(--bar-bottom, 0px\) \+ 16px\) !important/); // & ABOVE THE PHONE'S TAB BAR
	assert.match(panel, /left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ 16px\) !important/);
	assert.match(panel, /right:\s*calc\(env\(safe-area-inset-right, 0px\) \+ 16px\) !important/);
	assert.match(panel, /width:\s*auto !important/); // OVER THE INLINE width & max-height movelist SETS BESIDE THE BOARD
	assert.match(panel, /max-height:\s*none !important/);
	assert.match(body(styleRules, "#moveList.inMenu #moveListTabs"), /display:\s*none/);
});

test("the status message starts right of the button", () => {
	const status = body(styleRules, "#gameStatus");
	assert.match(status, /left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ 64px\)/);
	const sides = " - env\\(safe-area-inset-left, 0px\\) - env\\(safe-area-inset-right, 0px\\)\\)";
	assert.match(status, new RegExp(`max-width:\\s*calc\\(100vw - 80px${sides}`)); // A LANDSCAPE NOTCH DOESN'T PUSH IT OFF THE RIGHT EDGE
	const boxOpen = "body:has(#moveBox:not([hidden])) #gameStatus";
	assert.match(body(styleRules, boxOpen), new RegExp(`max-width:\\s*calc\\(100vw - 438px${sides}`));
	assert.match(body(styleRules, boxOpen, "@media (max-width: 640px)"), new RegExp(`max-width:\\s*calc\\(100vw - 64px${sides}`));
});

test("the move box no longer follows the button's variables", () => {
	const box = styleRules.filter((r) => /#moveBox(?![\w-])/.test(r.selector) && !/:has\(#moveBox/.test(r.selector));
	assert.ok(box.length > 0);
	assert.deepEqual(box.filter((r) => /var\(--menu-btn-/.test(r.body)).map((r) => r.selector), []);
	const main = body(styleRules, "#moveBox");
	assert.match(main, /top:\s*calc\(env\(safe-area-inset-top, ?0px\) \+ var\(--bar-top, 0px\) \+ 14px\)/); // UNDER THE BOARD PAGES' BAR
	assert.match(main, /right:\s*calc\(env\(safe-area-inset-right, ?0px\) \+ 16px\)/);
});

test("tabs show only in tabs mode, and the phone's groups are two to a row", () => {
	const tabRules = navRules.filter((r) => /#menuTabs$/.test(r.selector));
	assert.ok(tabRules.length >= 2);
	for (const r of tabRules) {
		if (/display:\s*none/.test(r.body)) { assert.doesNotMatch(r.selector, /\.tabs/); }
		if (/display:\s*(flex|grid)/.test(r.body)) { assert.match(r.selector, /#menuContainer\.tabs /); }
	}
	assert.ok(tabRules.some((r) => /display:\s*none/.test(r.body)), "hidden outside tabs mode");
	assert.ok(tabRules.some((r) => /display:\s*flex/.test(r.body)), "shown in tabs mode");
	const tab = body(navRules, `${BOARD} #menuContainer #menuTabs [role="tab"]`);
	assert.match(tab, /min-height:\s*var\(--menu-tabs\)/);
	assert.match(tab, /font-size:\s*14\.5px/);
	assert.doesNotMatch(tab, /text-transform/);
	assert.match(tab, /color:\s*var\(--maple\)/);
	const on = body(navRules, `${BOARD} #menuContainer #menuTabs [role="tab"][aria-selected="true"]`);
	assert.ok(Number(on.match(/font-weight:\s*(\d+)/)[1]) > Number(tab.match(/font-weight:\s*(\d+)/)[1]), "the selected tab is heavier");
	assert.match(on, /box-shadow:\s*inset 0 -2px 0 var\(--gold\)/);

	const phone = navRules.filter((r) => r.media == "@media (max-width: 699px)");
	assert.ok(phone.some((r) => /#menuButtonList ul$/.test(r.selector) && /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/.test(r.body)), "two columns");
	const span = phone.find((r) => /#optResume/.test(r.selector) && /li\.menuGroupName/.test(r.selector));
	assert.ok(span, "the group names & Resume span the row");
	assert.match(span.body, /grid-column:\s*1 \/ -1/);
});

test("the panel tab hides the button list, which the hidden attribute also hides", () => {
	assert.match(body(navRules, `${BOARD} #menuContainer.tabs[data-tab="panel"] #menuButtonList`), /display:\s*none/);
	assert.match(body(navRules, `${BOARD} #menuContainer #menuButtonList[hidden]`), /display:\s*none/);
});

test("the wide menu is four columns with the legal links and keys at its foot", () => {
	const wide = "@media (min-width: 700px)";
	const list = body(navRules, `${BOARD} #menuContainer #menuButtonList`, wide);
	assert.match(list, /grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
	assert.match(list, /column-gap:\s*32px/);
	assert.match(body(navRules, `${BOARD} #menuContainer:not(.tabs) #resultDisplay`, wide), /font-size:\s*64px/);
	assert.match(body(navRules, `${BOARD} #menuContainer #menuButtonList .menuLegal`, wide), /border-top:\s*1px solid var\(--line\)/);
	const keys = navRules.filter((r) => /#menuKeys$/.test(r.selector) && /display:\s*(block|flex)/.test(r.body));
	assert.ok(keys.length > 0 && keys.every((r) => /\(hover: hover\) and \(pointer: fine\)/.test(r.media)), "the keys show only with a mouse");
});

test("group names, the state word, the cream key and the quiet keys", () => {
	const name = body(navRules, `${BOARD} #menuContainer #menuButtonList li.menuGroupName`);
	assert.match(name, /font-family:\s*var\(--font-title\)/);
	assert.match(name, /font-size:\s*24px/);
	assert.doesNotMatch(name, /text-transform|letter-spacing/);
	assert.match(name, /color:\s*var\(--maple\)/);
	assert.match(name, /border-bottom:\s*1px solid color-mix\(in srgb, var\(--gold\) 55%, transparent\)/);
	const state = body(navRules, "#menuContainer .menuButton .menuState");
	assert.match(state, /margin-left:\s*auto/);
	assert.match(state, /font-family:\s*var\(--font-label\)/); // A WORD, NOT A NUMBER
	assert.match(state, /font-size:\s*13\.5px/);
	assert.match(state, /color:\s*var\(--gold\)/);
	const resume = body(navRules, `${BOARD} #menuContainer #optResume`);
	assert.match(resume, /background-color:\s*var\(--maple\)/);
	assert.match(resume, /color:\s*var\(--walnut\)/);
	const line = body(navRules, `${BOARD} #menuContainer #optReview`);
	assert.match(line, /box-shadow:\s*inset 0 0 0 1px color-mix\(in srgb, var\(--maple\) 42%, transparent\)/); // A QUIET KEY
	assert.match(line, /background-color:\s*color-mix\(in srgb, var\(--walnut\) 70%, transparent\)/);
});

test("menu buttons wrap long words instead of clipping, and hold their screen-reader copy", () => {
	const item = body(navRules, `${BOARD} #menuContainer .menuButton`);
	assert.match(item, /min-width:\s*0/);
	assert.match(item, /position:\s*relative/); // THE STATE WORD'S .srOnly COPY IS PLACED AGAINST ITS BUTTON, NOT THE OVERLAY
	const all = navRules.filter((r) => /#menuContainer \.menuButton$/.test(r.selector) && !/siteBar/.test(r.selector));
	assert.deepEqual(all.filter((r) => /white-space:\s*nowrap/.test(r.body)).map((r) => r.selector), []);
});

test("the overlay's fade is motion-safe", () => {
	const moving = navRules.filter((r) => /#menuContainer$/.test(r.selector) && /(animation|transition)\s*:/.test(r.body));
	assert.ok(moving.length > 0, "the overlay fades in");
	for (const r of moving) { assert.match(r.media, /prefers-reduced-motion: no-preference/); }
	assert.match(nav, /@keyframes menuFade\s*\{\s*from\s*\{\s*opacity:\s*0\.\d+/); // FROM AN ALREADY-VISIBLE STATE
	assert.match(moving.map((r) => r.body).join(), /160ms ease-out/);
});

test("a group whose buttons are all hidden hides its name and rule too", () => {
	const empty = navRules.filter((r) => /#menuButtonList ul:not\(:has\(/.test(r.selector));
	assert.equal(empty.length, 1);
	assert.match(empty[0].selector, /ul:not\(:has\(li:not\(\[hidden\]\):not\(\.menuGroupName\)\)\)$/); // THE NAME ISN'T CONTENT
	assert.match(empty[0].body, /display:\s*none !important/); // OVER THE BOARD'S GRID, WHICH SETS display AT THE SAME WEIGHT
});

test("small text on the veil is maple, which holds 4.5:1 over the board's light squares", () => {
	const small = navRules.filter((r) => r.selector.includes(BOARD) && /li\.menuGroupName|\.menuLegal \.menuButton|#menuKeys|#menuTabs \[role="tab"\]/.test(r.selector));
	assert.ok(small.length >= 4);
	assert.deepEqual(small.filter((r) => /(^|[\s;])color:\s*var\(--muted\)/.test(r.body)).map((r) => r.selector), []);
	for (const selector of [`${BOARD} #menuContainer #menuButtonList .menuLegal .menuButton`, `${BOARD} #menuContainer #menuKeys`]) {
		assert.match(body(navRules, selector), /(^|[\s;])color:\s*var\(--maple\)/, selector);
	}
});

test("only the width picks two to a row or four columns, tabs mode included", () => {
	const twoUp = navRules.filter((r) => /#menuButtonList ul$/.test(r.selector) && /repeat\(2, minmax\(0, 1fr\)\)/.test(r.body));
	assert.ok(twoUp.length > 0 && twoUp.every((r) => r.media == "@media (max-width: 699px)"), "two to a row only under 700px");
	const fourUp = navRules.filter((r) => /#menuButtonList$/.test(r.selector) && /repeat\(4, minmax\(0, 1fr\)\)/.test(r.body));
	assert.ok(fourUp.length > 0 && fourUp.every((r) => !/\.tabs/.test(r.selector)), "the four columns don't skip tabs mode");
	const placed = navRules.filter((r) => /\.menu(Game|Actions|View|End|Nav|Account)$/.test(r.selector) && /grid-area/.test(r.body));
	assert.equal(placed.length, 7);
	assert.ok(placed.every((r) => !/\.tabs/.test(r.selector)), "each group keeps its column in tabs mode");
});

test("under 700px a button alone on its row takes the whole row, counting only the shown buttons", () => {
	const phone = "@media (max-width: 699px)";
	const lone = body(navRules, `${BOARD} #menuContainer #menuButtonList li:nth-child(odd of :not([hidden]):not(.menuGroupName)):nth-last-child(1 of :not([hidden]))`, phone);
	assert.match(lone, /grid-column:\s*1 \/ -1/);
});

test("in tabs mode a two-line title fits the header, and the panel sits 16px under the tabs", () => {
	const title = body(navRules, `${BOARD} #menuContainer.tabs #resultDisplay`);
	assert.match(title, /height:\s*var\(--menu-head\)/);
	const size = Number(title.match(/font-size:\s*(\d+)px/)[1]);
	const lineHeight = Number(title.match(/line-height:\s*([\d.]+);/)[1]);
	assert.equal(size, 28);
	assert.equal(lineHeight, 1);
	assert.match(title, /padding:\s*0 /); // NO PADDING ABOVE OR BELOW
	assert.ok(2 * size * lineHeight <= 56, "two lines fit in --menu-head (56px)");
	const titles = navRules.filter((r) => /#resultDisplay$/.test(r.selector) && r.selector.includes(BOARD));
	assert.deepEqual(titles.filter((r) => /overflow|text-overflow|white-space/.test(r.body)).map((r) => r.selector), [], "the title is never cut off");
	const strip = body(navRules, `${BOARD} #menuContainer.tabs #menuTabs`);
	assert.doesNotMatch(strip, /(^|\s)border(-bottom)?:/); // A BORDER WOULD MAKE THE STRIP 49PX, NOT --menu-tabs
	assert.match(strip, /box-shadow:\s*inset 0 -1px 0 var\(--line\)/);
	assert.match(body(navRules, `${BOARD} #menuContainer #menuTabs [role="tab"]`), /border:\s*none/);
});

test("the wide menu's padding and the short-screen rules stay in the sidebar", () => {
	const wide = body(navRules, `${BOARD} #menuContainer:not(.tabs)`, "@media (min-width: 700px)");
	assert.match(wide, /padding:\s*calc\(env\(safe-area-inset-top, 0px\) \+ 72px\) calc\(env\(safe-area-inset-right, 0px\) \+ 64px\) calc\(env\(safe-area-inset-bottom, 0px\) \+ 40px\) calc\(env\(safe-area-inset-left, 0px\) \+ 64px\)/);
	const short = navRules.filter((r) => /max-height: 500px/.test(r.media));
	assert.ok(short.length > 0);
	assert.deepEqual(short.filter((r) => !r.selector.split(",").every((s) => /body:has\(\.siteBar\)/.test(s))).map((r) => r.selector), []);
});

test("the hidden attribute hides the button list even in the wide grid", () => {
	assert.match(body(navRules, `${BOARD} #menuContainer #menuButtonList[hidden]`), /display:\s*none !important/);
});

test("the comments name the menu's layer and widths as they are now", () => {
	assert.doesNotMatch(style, /UNDER THE MENU \(19\)/);
	assert.doesNotMatch(nav, /OVER THE MENU'S 2 COLUMN WIDTH/);
});

test("the move box's X is a 44px target that looks 28px and stays off the input", () => {
	const x = body(styleRules, "#moveBoxClose");
	assert.match(x, /width:\s*28px/);
	assert.match(x, /position:\s*relative/);
	const margin = Number(x.match(/margin:\s*(\d+)px/)[1]);
	const hit = body(styleRules, "#moveBoxClose::before");
	assert.match(hit, /content:\s*""/);
	assert.match(hit, /position:\s*absolute/);
	const reach = Number(hit.match(/inset:\s*-(\d+)px/)[1]);
	assert.ok(28 + 2 * reach >= 44, "at least 44px");
	assert.ok(reach <= margin, "it stays inside the X's own margin, off the input");
});

test("no hex colours in the new rules", () => {
	const fresh = [...navRules, ...styleRules].filter((r) => /:not\(:has\(\.siteBar\)\)|#menuTabs|\.inMenu|\.menuState/.test(r.selector));
	assert.ok(fresh.length > 5);
	assert.deepEqual(fresh.filter((r) => /#[0-9a-f]{3,6}\b/i.test(r.body)).map((r) => r.selector), []);
});

test("the friend game's ratings line under the title is maple on the veil, not muted", () => {
	assert.match(nav, /body:not\(:has\(\.siteBar\)\) #menuContainer #ratingDisplay \{[^}]*color: var\(--maple\)/);
});
