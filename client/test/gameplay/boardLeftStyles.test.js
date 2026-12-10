/*
 *  boardLeftStyles.test.js  --  chess frontend tests
 *	The board-on-the-left layout's look (css/boardLeft.css), read as text: every rule is under body.boardLeft, colours only from the
 *	theme tokens, the player rows & Hint & Takeback are tall enough to touch, hover only where there is a pointer
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CSS = fs.readFileSync(path.join(__dirname, "../../src/css/boardLeft.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Every rule as { selector, body, media }, @media blocks opened one level */
function rules(css) {
	const found = [];
	const walk = (text, media) => {
		let i = 0;
		while (i < text.length) {
			const open = text.indexOf("{", i);
			if (open === -1) { break; }
			const head = text.slice(i, open).trim();
			let depth = 1;
			let j = open + 1;
			while (depth && j < text.length) { depth += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0; j++; }
			const inner = text.slice(open + 1, j - 1);
			if (head.startsWith("@media")) { walk(inner, head); } else { found.push({ selector: head, body: inner, media }); }
			i = j;
		}
	};
	walk(css, null);
	return found;
}

const RULES = rules(CSS);

/** A selector list's selectors, split on the commas outside brackets (:has(a, b) is one) */
function selectors(list) {
	const parts = [];
	let depth = 0;
	let start = 0;
	for (let i = 0; i < list.length; i++) {
		if (list[i] === "(") { depth++; } else if (list[i] === ")") { depth--; } else if (list[i] === "," && !depth) { parts.push(list.slice(start, i)); start = i + 1; }
	}
	return [...parts, list.slice(start)].map((part) => part.trim());
}

/** The declarations of every rule whose selector names this */
const bodiesFor = (...names) => RULES.filter((rule) => selectors(rule.selector).some((part) => names.every((name) => part.includes(name)))).map((rule) => rule.body).join("\n");

test("the file has rules", () => {
	assert.ok(RULES.length > 10);
});

test("every rule starts with body.boardLeft", () => {
	for (const rule of RULES) {
		for (const part of selectors(rule.selector)) {
			assert.match(part, /^body\.boardLeft\b/, `"${part}" is outside the layout`);
		}
	}
});

test("no hex colour, and rgb() only inside color-mix() or as black at an alpha (a well)", () => {
	for (const rule of RULES) {
		assert.doesNotMatch(rule.body, /#[0-9a-fA-F]{3,8}\b/, `${rule.selector} has a hex colour`);
		const outside = rule.body.replace(/color-mix\([^;]*\)/g, "").replace(/rgba\(0, 0, 0, [\d.]+\)/g, "");
		assert.doesNotMatch(outside, /\brgba?\(/, `${rule.selector} has rgb()`);
	}
});

test("a player row is at least 60px tall", () => {
	assert.match(bodiesFor(".playerRow"), /min-height:\s*60px/);
});

test("Hint and Takeback are 44px touch targets", () => {
	for (const id of ["#panelHint", "#panelTakeback"]) {
		assert.match(bodiesFor(id), /min-height:\s*44px/, `${id} is under 44px`);
	}
});

test("hover rules sit inside @media (hover: hover)", () => {
	const hovers = RULES.filter((rule) => rule.selector.includes(":hover"));
	assert.ok(hovers.length > 0);
	for (const rule of hovers) { assert.match(rule.media || "", /\(hover:\s*hover\)/, `${rule.selector} hovers on touch`); }
});

test("transitions sit inside prefers-reduced-motion: no-preference", () => {
	for (const rule of RULES.filter((r) => /transition|animation/.test(r.body))) {
		assert.match(rule.media || "", /prefers-reduced-motion:\s*no-preference/, `${rule.selector} moves without asking`);
	}
});

test("no panel bar: the site bar stays, the menu button keeps its place", () => {
	for (const name of ["#panelBar", "#panelBack", "#panelKind", "#panelMenuSlot", "#optBtn", "--panel-"]) {
		assert.ok(!CSS.includes(name), `${name} is styled`);
	}
});

test("two columns: no tablist, the moves and the chat side by side 5 to 6", () => {
	assert.match(bodiesFor(".twoColumns", "#moveListTablist"), /display:\s*none/);
	assert.match(bodiesFor(".twoColumns"), /grid-template-columns:\s*minmax\(0, 5fr\) minmax\(0, 6fr\)/);
});

test("two columns: the chat only with its tab, the moves even while hidden", () => {
	const chat = RULES.filter((rule) => selectors(rule.selector).some((part) => part.includes(".twoColumns") && part.endsWith("#chatPane")));
	assert.ok(chat.length > 0);
	for (const rule of chat) {
		assert.match(rule.selector, /:has\(#chatTab:not\(\[hidden\]\)\)/, "an AI game or a game without chat gets no empty chat column");
		assert.match(rule.body, /display:\s*flex/);
	}
	assert.match(bodiesFor(".twoColumns", "#moveListRows"), /display:\s*block/);
});

test("the clock: a well with a hairline ring, gold while it runs, the site face at 20px", () => {
	const clock = RULES.filter((rule) => selectors(rule.selector).some((part) => /\.clock$/.test(part))).map((rule) => rule.body).join("\n"); // .clock ITSELF, NOT .clockRunning OR .clockLow
	assert.match(clock, /border:\s*1px solid var\(--line\)/);
	assert.match(clock, /font-family:\s*var\(--font-mono\)/);
	assert.match(clock, /font-size:\s*20px/);
	assert.match(clock, /font-variant-numeric:\s*tabular-nums/);
	assert.match(clock, /background-color:\s*rgba\(0, 0, 0, 0\.28\)/);
	assert.match(bodiesFor(".clockRunning"), /(^|[^-])color:\s*var\(--gold\)/);
});

/** The declarations of every rule with a selector that ends with this */
const bodiesEnding = (end) => RULES.filter((rule) => selectors(rule.selector).some((part) => part.endsWith(end))).map((rule) => rule.body).join("\n");

test("an empty avatar slot takes no room in either row", () => {
	assert.match(bodiesEnding("body.boardLeft .playerAvatar"), /display:\s*contents/);
});

test("the bot's tag is styled in whichever row holds it, never only the top one", () => {
	for (const rule of RULES) {
		for (const part of selectors(rule.selector)) {
			if (/#bot(Tag|Avatar|Initial|Words|Name|Line)/.test(part)) { assert.doesNotMatch(part, /#playerTop/, `"${part}" only works in the top row`); }
		}
	}
	assert.match(bodiesFor(".playerRow:has(#botTag)"), /display:\s*grid/);
});

test("an empty #gameStatus is never display: none, it stays a live region", () => {
	for (const rule of RULES.filter((r) => selectors(r.selector).some((part) => part.includes("#gameStatus")))) {
		assert.doesNotMatch(rule.body, /display:\s*none/, `${rule.selector} drops the live region`);
	}
});

test("one column: top row, prompts, tabs, the lists, status, the opening, bottom row", () => {
	const tabs = RULES.filter((rule) => selectors(rule.selector).some((part) => part.endsWith("#moveListTabs") && part.includes("#moveList:not(:has(#panelTitle:not([hidden])))") && !part.includes("twoColumns")));
	assert.ok(tabs.some((rule) => /order:\s*0/.test(rule.body)), "panel.css's order: -1 is undone, as specific as its rule");
	assert.match(bodiesEnding("#panelHead"), /order:\s*1/);
	assert.match(bodiesEnding("#playerBottom"), /order:\s*2/);
});

test("two columns only while the panel shows and is its own, not hidden or in the menu", () => {
	for (const rule of RULES) {
		for (const part of selectors(rule.selector).filter((sel) => /(?<!:not\()\.twoColumns/.test(sel))) { // :not(.twoColumns) IS ONE COLUMN, NOT A GRID
			assert.match(part, /\.twoColumns:not\(\[hidden\]\):not\(\.inMenu\)/, `"${part}" shows a hidden panel as a grid`);
		}
	}
});

test("two columns: the moves and the chat are titled from their tab's words (dock.js data-title)", () => {
	for (const id of ["#moveListRows", "#chatPane"]) {
		const title = bodiesEnding(`${id}[data-title]::before`);
		assert.match(title, /content:\s*attr\(data-title\)/, `${id} has no title`);
		assert.doesNotMatch(title, /text-transform:\s*uppercase/);
		assert.match(title, /font-family:\s*var\(--font-label\)/);
	}
});

/** A selector's specificity as [ids, classes, types], enough for these selectors: :not() & :has() count their most specific argument */
function specificity(selector) {
	let rest = selector;
	const score = [0, 0, 0];
	for (;;) { // INNERMOST FIRST: :not(x) & :has(x) REPLACED BY THEIR SCORE
		const match = rest.match(/:(not|has)\(([^()]*)\)/);
		if (!match) { break; }
		const best = selectors(match[2]).map(specificity).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
		for (let i = 0; i < 3; i++) { score[i] += best[i]; }
		rest = rest.replace(match[0], " ");
	}
	score[0] += (rest.match(/#[\w-]+/g) || []).length;
	score[1] += (rest.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
	score[2] += (rest.match(/(^|[\s>+~])[a-z][\w-]*/g) || []).length;
	return score;
}
const beats = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

test("the panel's width: one column at most 420px, two columns their whole inline width, both over panel.css's 340px", () => {
	const PANEL_CSS = [1, 1, 0]; // #moveList:not(.below) { max-width: 340px }
	const one = RULES.filter((rule) => /max-width:\s*420px/.test(rule.body) && selectors(rule.selector).some((part) => part.endsWith("#moveList") || /#moveList(:not\([^)]*\))+$/.test(part)));
	assert.ok(one.length > 0, "a one-column max-width");
	for (const part of selectors(one[0].selector)) {
		assert.doesNotMatch(part, /twoColumns/);
		assert.ok(beats(specificity(part), PANEL_CSS) > 0, `"${part}" loses to panel.css`);
	}
	const two = RULES.filter((rule) => /max-width:\s*none/.test(rule.body) && rule.selector.includes(".twoColumns"));
	assert.ok(two.length > 0, "a two-column max-width");
	for (const part of selectors(two[0].selector)) {
		assert.match(part, /:has\(#chatTab:not\(\[hidden\]\), #botAboutTitle:not\(:empty\)\)$/, "only with a second column to show");
		assert.ok(beats(specificity(part), specificity(selectors(one[0].selector)[0])) > 0, `"${part}" loses to the one-column width`);
	}
});

test("the two-column grid only with a second column to show, whatever the class says", () => {
	for (const rule of RULES.filter((r) => /display:\s*grid/.test(r.body) && r.selector.includes(".twoColumns"))) {
		for (const part of selectors(rule.selector)) { assert.match(part, /:has\((#chatTab:not\(\[hidden\]\), #botAboutTitle:not\(:empty\)|#analysisPanel:not\(\[hidden\]\), #puzzlePanel:not\(\[hidden\]\)|#replayAnalyze:not\(\[hidden\]\))\)$/); } // THE CHAT OR BOT BIO, THE ENGINE OR PUZZLE PANEL, OR A REPLAY'S REVIEW & LINK
	}
});
