/*
 *  cssRules.js  --  chess frontend tests
 *	Reading stylesheets as text: every rule as { selector, body, media }, a rule list's selectors, the rules (& bodies) whose
 *	selector list holds a selector, and a block's body with its braces balanced. One copy of each reading, so every test that
 *	checks a stylesheet reads it the same way
 *
 */

const assert = require("node:assert/strict");

/** The css with its comments dropped */
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** The stack parser: every rule with comments dropped; media is every @ header around it joined by a space, "" at the top level */
function parse(source, squash) {
	const plain = stripComments(source);
	const out = [];
	const stack = [];
	let start = 0;
	for (let i = 0; i < plain.length; i++) {
		if (plain[i] === "{") {
			const head = plain.slice(start, i).split(";").pop().trim(); // NOT AN @import BEFORE IT
			const close = plain.indexOf("}", i);
			const next = plain.indexOf("{", i + 1);
			if (head.startsWith("@") || (next >= 0 && next < close)) { // AN AT-RULE WRAPS MORE RULES
				stack.push(head);
			} else {
				out.push({ selector: squash ? head.replace(/\s+/g, " ") : head, body: plain.slice(i + 1, close), media: stack.join(" ") });
				i = close;
			}
			start = i + 1;
		} else if (plain[i] === "}") {
			stack.pop();
			start = i + 1;
		}
	}
	return out;
}

/** Every rule as { selector, body, media }, the selector as written */
const rules = (css) => parse(css, false);

/** Every rule as { selector, body, media }, each run of whitespace in the selector made one space */
const rulesSquashed = (css) => parse(css, true);

/** The recursive walk, comments dropped first: rules inside the @ blocks `opens` takes get that block's head as media (the innermost only), other @ blocks are dropped */
function walk(source, opens, squash) {
	const css = stripComments(source);
	const out = [];
	const step = (text, media) => {
		let i = 0;
		while (i < text.length) {
			const open = text.indexOf("{", i);
			if (open === -1) { break; }
			const head = text.slice(i, open).trim();
			let depth = 1;
			let j = open + 1;
			while (depth && j < text.length) { depth += text[j] === "{" ? 1 : text[j] === "}" ? -1 : 0; j++; }
			const inner = text.slice(open + 1, j - 1);
			if (head.startsWith("@")) {
				if (opens(head)) { step(inner, head); }
			} else {
				out.push({ selector: squash ? head.replace(/\s+/g, " ") : head, body: inner, media });
			}
			i = j;
		}
	};
	step(css, "");
	return out;
}

/** Every rule, every @ block opened, selectors' whitespace squashed */
const rulesNested = (css) => walk(css, () => true, true);

/** Every rule outside @ blocks or inside @media ones (other @ blocks dropped), selectors as written */
const rulesInMedia = (css) => walk(css, (head) => head.startsWith("@media"), false);

/** Splits a selector list on its top-level commas only (not the ones inside :has() or :not()) */
function selectorList(list) {
	const out = [];
	let depth = 0;
	let from = 0;
	for (let i = 0; i < list.length; i++) {
		if (list[i] === "(") { depth++; } else if (list[i] === ")") { depth--; } else if (list[i] === "," && depth === 0) {
			out.push(list.slice(from, i).trim());
			from = i + 1;
		}
	}
	out.push(list.slice(from).trim());
	return out;
}

/** Splits a selector list on every comma, even inside :not(...) (what boardBarOffsets & boardMenuStyles always used) */
const naiveList = (list) => list.split(",").map((s) => s.trim());

/**
 * @description find & body over a rule list, with this way of splitting a selector list
 * @param  {[function]} split [selectorList or naiveList]
 * @return {[object]} { find(all, selector, media = ""): the rules whose list holds exactly selector, body(...): their bodies joined, failing when none }
 */
function finder(split) {
	const find = (all, selector, media = "") => all.filter((r) => r.media === media && split(r.selector).includes(selector));
	function body(all, selector, media = "") {
		const found = find(all, selector, media);
		assert.ok(found.length > 0, `${selector} has a rule${media ? ` in ${media}` : ""}`);
		return found.map((r) => r.body).join("\n");
	}
	return { find, body };
}

const { find, body } = finder(selectorList);

/** The body of the first block that opens with `opener`, braces balanced */
function blockAt(source, opener) {
	const start = source.indexOf(opener);
	assert.ok(start >= 0, `${opener} is in the sheet`);
	let depth = 0;
	for (let i = source.indexOf("{", start); i < source.length; i++) {
		if (source[i] === "{") { depth++; }
		if (source[i] === "}" && --depth === 0) { return source.slice(source.indexOf("{", start) + 1, i); }
	}
	assert.fail(`${opener} is never closed`);
}

/** Every rule body (innermost blocks only, matched by regex) whose selector list, split on every comma, holds `selector` exactly */
function ruleBodies(text, selector) {
	return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter(([, sel]) => sel.split(",").some((s) => s.trim() === selector))
		.map(([, , body]) => body);
}

/** The inside of every block in `css` that opens with `query`, braces balanced */
function mediaBlocks(css, query) {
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

module.exports = { stripComments, rules, rulesSquashed, rulesNested, rulesInMedia, selectorList, naiveList, finder, find, body, blockAt, ruleBodies, mediaBlocks };
