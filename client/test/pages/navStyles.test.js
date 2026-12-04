/*
 *  navStyles.test.js  --  client tests
 *	nav.css: the top bar at 900px & up on bar pages, the dropdown everywhere else, only palette variables & no tiny text
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(path.join(__dirname, "../../src/css/nav.css"), "utf8");
const menuRules = css.slice(css.indexOf("#optBtn {")); // EVERYTHING AFTER :root & THE SCROLLBARS

/** The body of the first block that opens with `opener`, braces balanced */
function block(source, opener) {
	const start = source.indexOf(opener);
	assert.ok(start >= 0, `${opener} is in nav.css`);
	let depth = 0;
	for (let i = source.indexOf("{", start); i < source.length; i++) {
		if (source[i] == "{") { depth++; }
		if (source[i] == "}" && --depth == 0) { return source.slice(source.indexOf("{", start) + 1, i); }
	}
	assert.fail(`${opener} is never closed`);
}

const bar = () => block(css, "@media (min-width: 900px)");

test("the bar shows the menu as a flex row on bar pages at 900px and up", () => {
	assert.match(block(bar(), "body.barPage #menuContainer"), /display:\s*flex\s*!important/);
	assert.match(block(bar(), "body.barPage #optBtn"), /display:\s*none/);
});

test("the bar hides the Legal group and shows the site footer, which is hidden otherwise", () => {
	assert.match(block(bar(), "body.barPage #menuContainer #menuButtonList > ul:last-child"), /display:\s*none/); // LEGAL IS THE LAST GROUP
	assert.match(block(bar(), "body.barPage .siteFoot"), /display:\s*flex/);
	assert.match(block(css, "\n.siteFoot {"), /display:\s*none/);
});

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

test("dropdown items are 17px serif lines with an 11px mono number", () => {
	const item = block(css, "#menuContainer .menuButton {");
	assert.match(item, /font-family:\s*var\(--font-title\)/);
	assert.ok(Number(item.match(/font-size:\s*(\d+)px/)[1]) >= 17);
	const number = block(css, "#menuContainer .navNo {");
	assert.match(number, /font-family:\s*var\(--font-mono\)/);
	assert.match(number, /font-size:\s*11px/);
});

test("the menu button keeps its place, the 3D move box reads it", () => {
	assert.match(css, /--menu-btn-top:\s*14px;/);
	assert.match(css, /--menu-btn-right:\s*16px;/);
});

/** [ids, classes, elements] of one selector; :has/:not/:is count their argument, :where counts nothing */
function specificity(selector) {
	const score = [0, 0, 0];
	let rest = selector.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, "");
	rest = rest.replace(/:(?:has|not|is)\(((?:[^()]|\([^()]*\))*)\)/g, (_, inner) => {
		specificity(inner).forEach((n, i) => { score[i] += n; });
		return "";
	});
	rest = rest.replace(/\([^()]*\)/g, ""); // :nth-child(3) COUNTS AS ONE PSEUDO-CLASS
	score[0] += (rest.match(/#[\w-]+/g) || []).length;
	score[1] += (rest.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):[\w-]+/g) || []).length;
	score[2] += (rest.match(/(?:^|[\s>+~])[a-z][\w-]*|::[\w-]+/gi) || []).length;
	return score;
}

/** Every rule as { selector, body, at } (comments dropped, @media headers skipped) */
function rules(source) {
	const plain = source.replace(/\/\*[\s\S]*?\*\//g, "");
	return [...plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2], at: m.index }));
}

const beats = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

test("no short-window rule overrides the bar's width (later rules win ties)", () => {
	const all = rules(css);
	const barRule = all.find((r) => /body\.barPage #menuContainer$/.test(r.selector) && /display:\s*flex\s*!important/.test(r.body));
	assert.ok(barRule, "the bar's #menuContainer rule");
	assert.match(barRule.body, /width:\s*auto/);
	const barScore = specificity(barRule.selector);
	const rivals = all.filter((r) => r !== barRule && /(^|[^-])width:/.test(r.body))
		.flatMap((r) => r.selector.split(",").map((s) => ({ ...r, selector: s.trim() })))
		.filter((r) => /#menuContainer(?::has\((?:[^()]|\([^()]*\))*\))*$/.test(r.selector));
	assert.ok(rivals.some((r) => r.selector.includes(":has(ul:nth-child(3))")), "the short-window rule is checked");
	for (const r of rivals) {
		const order = beats(barScore, specificity(r.selector));
		assert.ok(order > 0 || (order == 0 && barRule.at > r.at), `${r.selector} would set the bar's width`);
	}
});

test("in the bar the numbers are hidden and the padding is tight enough for the English bar at 900px", () => {
	assert.match(block(bar(), "body.barPage #menuContainer .navNo"), /display:\s*none/);
	const pad = block(bar(), "body.barPage #menuContainer .menuButton {").match(/padding:\s*0\s+(\d+)px/);
	assert.ok(pad && Number(pad[1]) <= 6, "item padding 0 6px or less");
	const gap = block(bar(), "body.barPage #menuContainer {").match(/gap:\s*(\d+)px/);
	assert.ok(Number(gap[1]) <= 12);
});

test("the bar's Navigation group shows a thin scrollbar in the theme's gold", () => {
	const nav = block(bar(), "body.barPage #menuContainer #menuButtonList > ul:first-child {");
	assert.match(nav, /overflow-x:\s*auto/);
	assert.doesNotMatch(nav, /scrollbar-width:\s*none/);
	assert.match(nav, /align-self:\s*stretch/); // THE SCROLLBAR STAYS INSIDE THE BAR, UNDER THE ITEMS
	assert.match(block(bar(), "body.barPage #menuContainer #menuButtonList ul {"), /gap:\s*0;/); // NOT THE SHORT-WINDOW DROPDOWN'S 4px
	const track = block(bar(), "ul:first-child::-webkit-scrollbar {");
	assert.doesNotMatch(track, /display:\s*none/);
	assert.ok(Number(track.match(/height:\s*(\d+)px/)[1]) <= 4);
	assert.match(block(bar(), "ul:first-child::-webkit-scrollbar-thumb {"), /var\(--gold\)/);
});

test("a long username in the bar ends in an ellipsis at about 12 characters", () => {
	const profile = block(bar(), "body.barPage #menuContainer #menuProfile");
	assert.match(profile, /max-width:\s*12ch/);
	assert.match(profile, /text-overflow:\s*ellipsis/);
	assert.match(profile, /overflow:\s*hidden/);
});

test("the 44px bar holds its items and their 2px underline inside its 1px bottom border", () => {
	const container = block(bar(), "body.barPage #menuContainer {");
	assert.match(container, /height:\s*44px/);
	assert.match(container, /border-bottom:\s*1px/);
	const item = block(bar(), "body.barPage #menuContainer .menuButton {");
	const line = Number(item.match(/line-height:\s*(\d+)px/)[1]);
	assert.match(item, /border-bottom:\s*2px/);
	assert.ok(line + 2 <= 44 - 1, `${line}px + 2px fits in 43px`);
});

test("footer links are 44px tall touch targets", () => {
	assert.match(block(bar(), "body.barPage .siteFoot a {"), /min-height:\s*44px/);
});
