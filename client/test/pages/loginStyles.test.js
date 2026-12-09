/*
 *  loginStyles.test.js  --  client tests
 *	login.css: the one page for Sign in, Create account & Reset password. Scoped to .authPage, the theme's colours only,
 *	16px inputs, the forms' box look removed, hover & motion only where they belong, the name fields stacked on the smallest phones
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/css/login.css"), "utf8");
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

const HOVER = "@media (hover: hover)";
const MOTION = "@media (prefers-reduced-motion: no-preference)";

test("every rule stays on the sign-in page, so nothing leaks to other pages", () => {
	all.filter((r) => !r.media.startsWith("@keyframes")).forEach((r) => selectors(r.selector).forEach((s) => {
		assert.match(s, /^\.authPage\b/, `${s} is scoped`);
	}));
});

test("no hex colours and no rgb(): the theme's variables only", () => {
	assert.doesNotMatch(plain, /#[0-9a-f]{3,8}\b/i);
	assert.doesNotMatch(plain, /rgba?\(/);
});

test("gold is never a large fill: at most an 18% tint", () => {
	all.forEach((r) => {
		const fill = r.body.match(/background(-color)?:\s*([^;]+)/);
		if (!fill || !/var\(--gold\)/.test(fill[2])) { return; }
		const mix = fill[2].match(/^color-mix\(in srgb, var\(--gold\) (\d+)%/);
		assert.ok(mix && Number(mix[1]) <= 18, `${r.selector}: gold at most an 18% tint`);
	});
});

test("every font-size on an input rule is 16px, so iOS doesn't zoom in", () => {
	const inputs = all.filter((r) => selectors(r.selector).some((s) => /\binput\b(?![^(]*\))/.test(s)) && /font-size/.test(r.body));
	assert.ok(inputs.length > 0, "the inputs set a font size");
	inputs.forEach((r) => assert.match(r.body, /font-size:\s*16px\s*(;|$)/, `${r.selector}`));
});

test("every :hover sits inside @media (hover: hover)", () => {
	all.filter((r) => /:hover/.test(r.selector)).forEach((r) => assert.ok(r.media.includes(HOVER), `${r.selector} is under ${HOVER}`));
});

test("transitions & animations run only when motion is welcome", () => {
	all.filter((r) => /(^|[;\s])(transition|animation)(-[a-z]+)?:/.test(r.body)).forEach((r) => {
		const reset = /(transition|animation):\s*none/.test(r.body) && r.media.includes("prefers-reduced-motion: reduce");
		assert.ok(r.media.includes(MOTION) || reset, `${r.selector} moves only under ${MOTION}`);
	});
});

test("the forms keep .box for arrow keys only: no background, border, radius, shadow or padding", () => {
	const box = body(".authPage .box");
	assert.match(box, /background:\s*(none|transparent)/);
	assert.match(box, /border:\s*(none|0)/);
	assert.match(box, /border-radius:\s*0/);
	assert.match(box, /box-shadow:\s*none/);
	assert.match(box, /padding:\s*0/);
});

test("one centred column 432px wide, 28px between title, switch & form", () => {
	const page = body(".authPage");
	assert.match(page, /width:\s*min\(100% - 32px, 432px\)/);
	assert.match(page, /margin:\s*0 auto/);
	assert.match(page, /display:\s*grid/);
	assert.match(page, /gap:\s*28px/);
});

test("the switch: a 4px inset, 44px tabs, the chosen one weight 600 over a gold line", () => {
	assert.match(body(".authPage .authSwitch"), /padding:\s*4px/);
	assert.match(body(".authPage .authSwitch [role=\"tab\"]"), /min-height:\s*44px/);
	const chosen = body(".authPage .authSwitch [aria-selected=\"true\"]");
	assert.match(chosen, /font-weight:\s*600/);
	assert.match(chosen, /box-shadow:\s*inset 0 -2px 0 var\(--gold\)/);
});

test("a wrong username: gold text & a gold edge round the well", () => {
	assert.match(body(".authPage .fieldMsg[data-state=\"bad\"]"), /color:\s*var\(--gold\)/);
	assert.match(body(".authPage .authField:has(.fieldMsg[data-state=\"bad\"]) input"), /box-shadow:\s*inset 0 0 0 1px var\(--gold\)/);
});

test("the name fields stack in one column under 360px", () => {
	assert.match(body(".authPage .namePair"), /grid-template-columns:\s*1fr 1fr/);
	assert.match(body(".authPage .namePair", "@media (max-width: 359px)"), /grid-template-columns:\s*1fr\s*(;|$)/);
});

test("a note with words: a gold edge at 50% & a 9% gold wash", () => {
	const note = body(".authPage .authNote:not(:empty)");
	assert.match(note, /border:\s*1px solid color-mix\(in srgb, var\(--gold\) 50%, transparent\)/);
	assert.match(note, /background(-color)?:\s*color-mix\(in srgb, var\(--gold\) 9%, transparent\)/);
});

test("the name tag preview sits in a dashed hairline", () => {
	assert.match(body(".authPage .nameTagRow"), /border:\s*1px dashed var\(--line\)/);
});

test("controls are 44px or more to tap", () => {
	[".authPage .showPassword", ".authPage .textBtn", ".authPage #forgotLink"].forEach((s) => assert.match(body(s), /min-height:\s*(4[4-9]|5\d)px/, s));
	assert.match(body(".authPage .field input"), /min-height:\s*(4[89]|5\d)px/);
});

test("a wrong username keeps its 2px gold focus ring while focused", () => {
	assert.match(body(".authPage .authField:has(.fieldMsg[data-state=\"bad\"]) input:focus-visible"), /box-shadow:\s*inset 0 0 0 2px var\(--gold\)/);
});

test("an autofilled field's focus ring is 2px like every other field's", () => {
	assert.match(body(".authPage .field input:-webkit-autofill:focus-visible"), /box-shadow:\s*inset 0 0 0 2px var\(--gold\),/);
});

test("the Show button draws no frame inside the password well", () => {
	assert.match(body(".authPage .showPassword"), /box-shadow:\s*none/);
});

test("the switch tabs transition what their selected & hover states change", () => {
	const tab = body(".authPage .authSwitch [role=\"tab\"]", "@media (prefers-reduced-motion: no-preference)");
	assert.match(tab, /transition:[^;]*box-shadow/); // SELECTED: THE GOLD UNDERLINE
	assert.match(tab, /transition:[^;]*background-color/); // HOVER: THE WASH FADES IN
	assert.doesNotMatch(tab, /[:,]\s*color 200ms/, "the text colour no longer changes"); // NOT background-color
});
