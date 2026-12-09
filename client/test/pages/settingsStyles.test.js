/*
 *  settingsStyles.test.js  --  client tests
 *	settings.css: the Settings page's look. Groups that fold beside "Your table" (1024px & up) or under a small board beside the title,
 *	the theme's colours only (but the theme tiles' swatches), segmented radios, 44px touch targets, gold focus,
 *	hover & motion only where they belong, & home.css's box rules kept out
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/css/settings.css"), "utf8");
const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule as { selector, body, media } with comments dropped; media is the @ header around it, "" at the top level */
function rules(css) {
	const out = [];
	const stack = [];
	let start = 0;
	for (let i = 0; i < css.length; i++) {
		if (css[i] == "{") {
			const head = css.slice(start, i).split(";").pop().trim();
			const close = css.indexOf("}", i);
			const next = css.indexOf("{", i + 1);
			if (head.startsWith("@") || (next >= 0 && next < close)) { // AN AT-RULE WRAPS MORE RULES
				stack.push(head);
			} else {
				out.push({ selector: head, body: css.slice(i + 1, close), media: stack.join(" ") });
				i = close;
			}
			start = i + 1;
		} else if (css[i] == "}") {
			stack.pop();
			start = i + 1;
		}
	}
	return out;
}

/** Splits a selector list on its top-level commas only (not the ones inside :has() or :not()) */
function selectors(list) {
	const out = [];
	let depth = 0;
	let from = 0;
	for (let i = 0; i < list.length; i++) {
		if (list[i] == "(") { depth++; } else if (list[i] == ")") { depth--; } else if (list[i] == "," && depth == 0) {
			out.push(list.slice(from, i).trim());
			from = i + 1;
		}
	}
	out.push(list.slice(from).trim());
	return out;
}

const all = rules(plain);
const find = (selector, media = "") => all.filter((r) => r.media == media && selectors(r.selector).includes(selector));

/** One rule's body, failing when it's missing */
function body(selector, media = "") {
	const found = find(selector, media);
	assert.ok(found.length > 0, `${selector} has a rule${media ? ` in ${media}` : ""}`);
	return found.map((r) => r.body).join("\n");
}

const WIDE = "@media (min-width: 1024px)";
const NARROW = "@media (max-width: 1023px)";
const PHONE = "@media (max-width: 799px)";
const HOVER = "@media (hover: hover)";
const MOTION = "@media (prefers-reduced-motion: no-preference)";
const TALL = "@media (min-width: 1024px) and (min-height: 720px)";
const FORCED = "@media (forced-colors: active)";
const SWATCH = /^\.settingsPage \.themeTile\[data-theme-id="[a-z]+"\]$/;
const FOCUS = /outline:\s*2px solid var\(--gold\)[\s\S]*outline-offset:\s*2px/;

test("every rule stays on the Settings page, so nothing leaks to other pages", () => {
	all.filter((r) => !r.media.startsWith("@keyframes")).forEach((r) => selectors(r.selector).forEach((s) => {
		assert.match(s, /^(\.settingsPage\b|html:has\(\.settingsPage\))/, `${s} is scoped`);
	}));
});

test("colours come from the theme's variables: hex only in the theme tiles' swatches, no rgb()", () => {
	all.filter((r) => !selectors(r.selector).every((s) => SWATCH.test(s))).forEach((r) => {
		assert.doesNotMatch(r.body, /#[0-9a-f]{3,8}\b/i, `${r.selector} has no hex`);
		assert.doesNotMatch(r.body, /rgba?\(/, `${r.selector} has no rgb()`);
	});
});

/** The property: value pairs of a rule's body */
const declarations = (text) => text.split(";").map((d) => d.split(":")).filter((d) => d.length > 1).map(([prop, ...value]) => ({ prop: prop.trim(), value: value.join(":").trim() }));

const COLOUR_PROPS = /^(color|background(-color)?|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|box-shadow|text-decoration(-color)?|caret-color|accent-color|fill|stroke)$/;
const SYSTEM_COLOURS = "Canvas|CanvasText|Highlight|HighlightText|ButtonFace|ButtonText|ButtonBorder|LinkText|VisitedText|ActiveText|GrayText|Field|FieldText|Mark|MarkText|SelectedItem|SelectedItemText|AccentColor|AccentColorText";

test("colour values are theme variables, color-mix of them, transparent, currentColor or forced-colors system colours: no named colours", () => {
	const allowed = new RegExp(`\\b(solid|dashed|dotted|none|inset|transparent|currentColor|inherit|${SYSTEM_COLOURS})\\b`, "g");
	all.forEach((r) => declarations(r.body).filter((d) => COLOUR_PROPS.test(d.prop)).forEach((d) => {
		const left = d.value.replace(/var\(--[a-z0-9-]+\)/g, "").replace(/color-mix\(in srgb,/g, "").replace(allowed, "").replace(/-?\d*\.?\d+(px|%|em|rem)?/g, "").replace(/[(),\s]/g, "");
		assert.equal(left, "", `${r.selector} { ${d.prop}: ${d.value} } uses only the theme's colours`);
		if (!r.media.includes(FORCED)) { assert.doesNotMatch(d.value, new RegExp(`\\b(${SYSTEM_COLOURS})\\b`), `${r.selector}: system colours only under forced colours`); }
	}));
});

test("gold is never a large fill: at most an 18% tint, except the checked notify box (a state mark)", () => {
	all.forEach((r) => declarations(r.body).filter((d) => /^background(-color)?$/.test(d.prop) && /var\(--gold\)/.test(d.value)).forEach((d) => {
		if (r.selector == ".settingsPage .notifyTable input[type=\"checkbox\"]:checked::before") { return; }
		const mix = d.value.match(/^color-mix\(in srgb, var\(--gold\) (\d+)%/) || d.value.match(/^color-mix\(in srgb, [^,]+ (\d+)%, var\(--gold\)\)$/);
		assert.ok(mix, `${r.selector}: gold only as a color-mix tint`);
		const gold = d.value.startsWith("color-mix(in srgb, var(--gold)") ? Number(mix[1]) : 100 - Number(mix[1]);
		assert.ok(gold <= 18, `${r.selector}: gold at ${gold}%`);
	}));
});

test("each theme tile carries its own theme's three colours, whatever the site's theme is", () => {
	const ids = ["classic", "olympus", "armory", "club"];
	ids.forEach((id) => {
		const tile = body(`.settingsPage .themeTile[data-theme-id="${id}"]`);
		["--tile-green", "--tile-wood", "--tile-cream"].forEach((name) => assert.match(tile, new RegExp(`${name}:\\s*#[0-9a-f]{6}`, "i"), `${id} sets ${name}`));
	});
	assert.match(body(".settingsPage .swatch i:nth-child(1)"), /var\(--tile-green\)/);
	assert.match(body(".settingsPage .swatch i:nth-child(2)"), /var\(--tile-wood\)/);
	assert.match(body(".settingsPage .swatch i:nth-child(3)"), /var\(--tile-cream\)/);
	assert.match(body(".settingsPage .themeTiles"), /grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
	assert.match(body(".settingsPage .themeTiles", PHONE), /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
});

test("the chosen theme tile gets a gold ring and a focused one the gold outline", () => {
	assert.match(body(".settingsPage .themeTile:has(input:checked)"), /border-color:\s*var\(--gold\)/);
	assert.match(body(".settingsPage .themeTile:has(input:focus-visible)"), FOCUS);
});

test("1024px and up: the groups and a 400px sticky aside below the site bar; under that the aside hides", () => {
	const page = body(".settingsPage", WIDE);
	assert.match(page, /display:\s*grid/);
	assert.match(page, /grid-template-columns:\s*minmax\(0, 1fr\) 400px/);
	assert.match(page, /gap:\s*56px/);
	const aside = body(".settingsPage .tablePreview", TALL);
	assert.match(aside, /position:\s*sticky/);
	assert.match(aside, /top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ 57px/); // THE BAR IS 56PX + ITS 1PX BORDER UNDER THE NOTCH (nav.css)
	assert.match(body(".settingsPage .tablePreview", NARROW), /display:\s*none/);
});

test("the aside sticks only in windows tall enough for all of it (about 585px under the bar), else it scrolls with the page", () => {
	assert.doesNotMatch(body(".settingsPage .tablePreview"), /position:\s*sticky/);
	all.filter((r) => /position:\s*sticky/.test(r.body) && selectors(r.selector).includes(".settingsPage .tablePreview")).forEach((r) => {
		const tall = r.media.match(/min-height:\s*(\d+)px/);
		assert.ok(tall && Number(tall[1]) >= 57 + 32 + 585, `the aside sticks only from ${r.media || "any height"}`);
	});
});

test("under 1024px a small board sits beside the title, on the baize; it is hidden on wide screens", () => {
	const row = body(".settingsPage .titleRow");
	assert.match(row, /display:\s*flex/);
	assert.match(row, /align-items:\s*center/);
	assert.match(row, /justify-content:\s*space-between/);
	assert.match(row, /gap:\s*\d+px/);
	assert.match(body(".settingsPage .titlePreview"), /display:\s*none/);
	assert.equal(find(".settingsPage .titlePreview", WIDE).length, 0, "nothing shows it again from 1024px");
	const figure = body(".settingsPage .titlePreview", NARROW);
	assert.match(figure, /display:\s*grid/);
	assert.match(figure, /justify-items:\s*end/);
	assert.match(figure, /flex:\s*none/);
	assert.doesNotMatch(figure, /background|position:\s*sticky/); // ON THE BAIZE, SCROLLING AWAY WITH THE TITLE
	const board = body(".settingsPage #titleBoard", NARROW);
	assert.match(board, /width:\s*84px/);
	assert.match(board, /height:\s*auto/);
	assert.match(board, /border-radius:\s*var\(--r-pic\)/);
	assert.match(board, /border:\s*1px solid var\(--line\)/);
	const caption = body(".settingsPage #titleTheme", NARROW);
	assert.match(caption, /font-family:\s*var\(--font-label\)/);
	assert.doesNotMatch(caption, /text-transform/);
	assert.match(caption, /color:\s*var\(--muted\)/);
});

test("the title & the 84px board fit side by side at 320px wide", () => {
	const title = body(".settingsPage .titleRow .title", NARROW);
	assert.match(title, /min-width:\s*0/);
	const vw = title.match(/font-size:\s*min\(clamp\(56px, 9vw, 104px\),\s*(\d+)vw\)/); // home.css'S SIZE, CAPPED ON THE SMALLEST PHONES
	assert.ok(vw, "the title's size is capped by the window's width");
	const size = 320 * Number(vw[1]) / 100;
	assert.ok(size * 0.45 * "Settings".length + 16 + 84 <= 320 - 32, `"Settings" at ${size}px, the gap & the board fit 288px`); // THE TITLE FACE RUNS UNDER 0.45EM A LETTER: "SETTINGS" IS 3.42EM (ORTICA'S 3.99EM AT 85.7%)
});

test("no sticky strip is left: only the aside sticks, and a focused field stops just below the site bar", () => {
	assert.doesNotMatch(plain, /tableStrip|stripBoard|stripTheme|stripText/);
	all.filter((r) => /position:\s*sticky/.test(r.body)).forEach((r) => assert.equal(r.selector, ".settingsPage .tablePreview"));
	assert.match(body("html:has(.settingsPage)", NARROW), /scroll-padding-top:\s*calc\(env\(safe-area-inset-top, 0px\) \+ 57px\);/);
});

test("the aside is a hairline panel in the flow: no drop shadows anywhere on the page", () => {
	assert.match(body(".settingsPage .tablePreview"), /border:\s*1px solid var\(--line\)/);
	all.forEach((r) => {
		const shadow = r.body.match(/box-shadow:\s*([^;]+)/);
		if (shadow) { assert.match(shadow[1], /^(none|inset\b)/, `${r.selector}'s shadow is inset`); }
	});
});

test("groups are split by hairlines and fold from a summary with a gold chevron", () => {
	assert.match(body(".settingsPage .group"), /border-top:\s*1px solid var\(--line\)/);
	assert.match(body(".settingsPage .group:last-of-type"), /border-bottom:\s*1px solid var\(--line\)/);
	const summary = body(".settingsPage .group > summary");
	assert.match(summary, /list-style:\s*none/);
	assert.match(summary, /min-height:\s*(4[4-9]|[5-9]\d)px/);
	assert.match(body(".settingsPage .group > summary::-webkit-details-marker"), /display:\s*none/);
	assert.match(body(".settingsPage .group > summary::after"), /var\(--gold\)/);
	assert.match(body(".settingsPage .group[open] > summary::after"), /rotate\(-135deg\)/);
	assert.match(body(".settingsPage .group[open] .groupSum"), /visibility:\s*hidden/);
	assert.match(body(".settingsPage summary:focus-visible"), FOCUS);
});

test("names are the title face, labels the label face at weight 650 in sentence case, notes and summaries the label face", () => {
	assert.match(body(".settingsPage .groupTitle"), /font-family:\s*var\(--font-title\)/);
	const label = body(".settingsPage .label");
	assert.match(label, /font-family:\s*var\(--font-label\)/);
	assert.match(label, /font-weight:\s*650/);
	assert.doesNotMatch(label, /text-transform/);
	const note = body(".settingsPage .note");
	assert.match(note, /font-family:\s*var\(--font-label\)/);
	assert.match(note, /(^|[^-])color:\s*var\(--muted\)/); // NOT home.css'S GOLD NOTE
	assert.match(body(".settingsPage .groupSum"), /font-family:\s*var\(--font-label\)/);
});

test("the saved mark is gold, a refusal stands out, the theme's own colours", () => {
	assert.match(body(".settingsPage .saveNote"), /font-family:\s*var\(--font-label\)/);
	assert.match(body(".settingsPage .saveNote.isSaved"), /(^|[^-])color:\s*var\(--gold\)/);
	assert.match(body(".settingsPage .saveNote.isError"), /(^|[^-])color:\s*var\(--maple\)/);
});

test("fields are a column of label, note and control, not home.css's wrapping row", () => {
	const field = body(".settingsPage .field");
	assert.match(field, /display:\s*grid/);
	assert.match(field, /justify-items:\s*start/);
	const fieldset = body(".settingsPage fieldset.field");
	assert.match(fieldset, /border:\s*0/);
	assert.match(fieldset, /min-inline-size:\s*0/); // A FIELDSET'S min-content WOULD WIDEN THE PAGE ON A PHONE
});

test("segmented radios: hidden inputs, 44px labels, the checked one maple, focus on the label", () => {
	const hidden = body(".settingsPage .seg input");
	assert.match(hidden, /position:\s*absolute/);
	assert.match(hidden, /opacity:\s*0/);
	assert.match(hidden, /width:\s*1px/);
	assert.match(hidden, /height:\s*1px/);
	all.filter((r) => selectors(r.selector).some((s) => /\.(seg|themeTile) input$/.test(s))).forEach((r) => {
		assert.doesNotMatch(r.body, /display:\s*none/, `${r.selector} stays focusable by the keyboard`);
		assert.doesNotMatch(r.body, /visibility:\s*hidden/, `${r.selector} stays in the tab order & the accessibility tree`);
	});
	assert.match(body(".settingsPage .seg label"), /min-height:\s*44px/);
	const checked = body(".settingsPage .seg label:has(input:checked)");
	assert.match(checked, /background(-color)?:\s*var\(--maple\)/);
	assert.match(checked, /(^|[^-])color:\s*var\(--walnut\)/);
	assert.match(body(".settingsPage .seg label:has(input:focus-visible)"), FOCUS);
	assert.match(body(".settingsPage .themeTile input"), /opacity:\s*0/);
});

test("inputs and the bot dropdown are 16px and 48px tall", () => {
	const control = body(".settingsPage .field input[type=\"text\"]");
	assert.match(control, /font-size:\s*16px/);
	assert.match(control, /min-height:\s*48px/);
	assert.match(body(".settingsPage .field .dropdown"), /max-width:\s*440px/);
});

test("the notify checkboxes are 44px targets around a 22px box, gold when on", () => {
	const box = body(".settingsPage .notifyTable input[type=\"checkbox\"]");
	assert.match(box, /appearance:\s*none/);
	assert.match(box, /width:\s*44px/);
	assert.match(box, /height:\s*44px/);
	assert.match(body(".settingsPage .notifyTable input[type=\"checkbox\"]:checked::before"), /var\(--gold\)/);
});

test("no outline is taken away without a gold :focus-visible ring in its place", () => {
	all.filter((r) => /outline:\s*(none|0)\b/.test(r.body)).forEach((r) => selectors(r.selector).forEach((s) => {
		assert.match(body(`${s}:focus-visible`, r.media), FOCUS, `${s} keeps a focus ring`);
	}));
});

test("forced colours (high contrast): the checked segment & tile stay marked, focus rings stay a system colour", () => {
	const seg = body(".settingsPage .seg label:has(input:checked)", FORCED);
	const tile = body(".settingsPage .themeTile:has(input:checked)", FORCED);
	[seg, tile].forEach((rule) => {
		assert.match(rule, /outline:\s*2px solid Highlight/);
		assert.match(rule, /forced-color-adjust:\s*none/);
	});
	assert.match(seg, /background-color:\s*Highlight/); // STILL MARKED WHEN THE FOCUS RING TAKES THE OUTLINE (THE FOCUSED RADIO IS THE CHECKED ONE)
	assert.match(seg, /(^|[^-])color:\s*HighlightText/);
	assert.match(tile, /border-color:\s*Highlight/);
	assert.match(tile, /box-shadow:\s*inset 0 0 0 1px Highlight/);
	[".settingsPage .seg label:has(input:focus-visible)", ".settingsPage .themeTile:has(input:focus-visible)"].forEach((s) => {
		assert.match(body(s, FORCED), /outline:\s*2px solid CanvasText[\s\S]*outline-offset:\s*2px/, `${s}'s ring`);
		const order = all.filter((r) => r.media == FORCED);
		assert.ok(order.findIndex((r) => selectors(r.selector).includes(s)) > order.findIndex((r) => r.selector.includes(":has(input:checked)")), `${s} comes after the checked mark, so it wins`);
	});
});

test("the blocked list rules use the page's hairline, not the old maple box's", () => {
	assert.match(body(".settingsPage .blockedList li + li"), /border-top-color:\s*var\(--line\)/);
});

test("hover only on devices that hover", () => {
	all.filter((r) => /:hover/.test(r.selector)).forEach((r) => assert.ok(r.media.includes(HOVER), `${r.selector} is inside ${HOVER}`));
});

test("motion only when allowed, 150 to 250ms ease-out", () => {
	all.filter((r) => /transition|animation/.test(r.body)).forEach((r) => {
		assert.ok(r.media.includes(MOTION) || r.media.startsWith("@keyframes"), `${r.selector} moves only inside ${MOTION}`);
		(r.body.match(/\d+ms/g) || []).forEach((ms) => assert.ok(parseInt(ms) >= 150 && parseInt(ms) <= 250, `${r.selector}: ${ms}`));
		if (!r.media.startsWith("@keyframes")) { assert.match(r.body, /ease-out/); }
	});
});
