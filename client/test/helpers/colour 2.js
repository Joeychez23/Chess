/*
 *  colour.js  --  chess frontend tests
 *	Colour maths for the theme checks: the variables a css block sets, a colour's rgb, the WCAG contrast of two colours, & a sheet with
 *	the Wood recipes' tokens written out
 *
 */

const assert = require("node:assert/strict");
const { readSrc } = require("./source.js");

/** The variables a css block sets, by name */
function variables(body) {
	const vars = {};
	for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) { vars[m[1]] = m[2].trim(); }
	return vars;
}

/** The rule body of the first block whose selector holds selector, up to its first } (no nesting) */
function firstBlock(css, selector) {
	const at = css.indexOf(selector);
	assert.ok(at >= 0, `${selector} is missing`);
	const open = css.indexOf("{", at);
	return css.slice(open + 1, css.indexOf("}", open));
}

/** A colour's [r, g, b] from #rrggbb or rgb(a)(r, g, b, ...) */
function rgb(color) {
	const hex = color.match(/^#([0-9a-f]{6})$/i);
	if (hex) { return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)); }
	const fn = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
	assert.ok(fn, `can't read the colour ${color}`);
	return fn.slice(1, 4).map(Number);
}

/** WCAG 2 contrast ratio of two opaque colours */
function contrast(a, b) {
	const lum = (c) => {
		const [r, g, bl] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
		return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
	};
	const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

/** The Wood recipes (--well-fill, --key-edge, --quiet-ring...): every variable of tokens.css's :root blocks after the first (the palette's) */
function recipes() {
	const blocks = [...readSrc("css/tokens.css").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/:root\s*\{([^}]*)\}/g)].slice(1);
	return Object.fromEntries(blocks.flatMap(([, body]) => Object.entries(variables(body)).map(([name, value]) => [name, value.replace(/\s+/g, " ")])));
}

/** css with each var(--recipe) written out as its definition, recipes inside recipes too: a check on a recipe's colours & sizes reads the
 * literal it always did, so it pins the token's definition as well as its use */
function withRecipes(css) {
	const defined = recipes();
	let out = css;
	for (let previous = ""; previous !== out;) { previous = out; out = out.replace(/var\((--[\w-]+)\)/g, (use, name) => defined[name] ?? use); }
	return out;
}

module.exports = { variables, firstBlock, rgb, contrast, withRecipes };
