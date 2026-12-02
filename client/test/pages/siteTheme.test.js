/*
 *  siteTheme.test.js  --  chess frontend tests
 *	The site's colours follow the theme: themes.css gives each theme the 11 colour variables nav.css names, they read well
 *	(WCAG contrast), no stylesheet hard-codes a Classic colour instead of its variable, and every page marks <html> with the
 *	theme before it draws. The checks read the source, the pages only load in the browser
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CSS = path.join(__dirname, "../../src/css");
const PAGES = path.join(__dirname, "../../src/js/pages");
const NAMES = ["--baize", "--baize-2", "--baize-3", "--walnut", "--walnut-2", "--walnut-3", "--maple", "--maple-2", "--muted", "--gold", "--line"];
const THEMED = ["olympus", "armory", "club"];
const read = (file) => fs.readFileSync(path.join(CSS, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""); // COMMENTS OUT

/** The variables a css block sets, by name */
function variables(body) {
	const vars = {};
	for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) { vars[m[1]] = m[2].trim(); }
	return vars;
}

/** The rule body of the first block whose selector matches */
function block(css, selector) {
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

test("each theme sets all eleven site colours", () => {
	const css = read("themes.css");
	for (const id of THEMED) {
		const vars = variables(block(css, `html[data-theme="${id}"]`));
		assert.deepEqual(Object.keys(vars).sort(), [...NAMES].sort(), id);
	}
	assert.match(read("nav.css"), /@import\s+(url\()?["']\.\/themes\.css["']/, "nav.css imports themes.css");
});

test("the site colours read well", () => {
	const css = read("themes.css");
	const palettes = { classic: variables(block(read("nav.css"), ":root")) };
	for (const id of THEMED) { palettes[id] = variables(block(css, `html[data-theme="${id}"]`)); }
	for (const [id, v] of Object.entries(palettes)) {
		assert.ok(contrast(v["--maple"], v["--baize"]) >= 4.5, `${id}: maple on baize`);
		assert.ok(contrast(v["--maple"], v["--walnut"]) >= 4.5, `${id}: maple on walnut`);
		assert.ok(contrast(v["--walnut"], v["--maple"]) >= 4.5, `${id}: walnut on maple`);
		assert.ok(contrast(v["--muted"], v["--baize"]) >= 3, `${id}: muted on baize`);
	}
});

test("no stylesheet hard-codes a palette colour", () => {
	const classic = variables(block(read("nav.css"), ":root"));
	const palette = new Set(NAMES.filter((n) => n != "--line").map((n) => rgb(classic[n]).join(","))); // --line IS --maple'S rgb
	const files = { "nav.css": read("nav.css").replace(/:root\s*{[^}]*}/, ""), "home.css": read("home.css"), "style.css": read("style.css"), "board3D.css": read("board3D.css"), "profile.css": read("profile.css") };
	const found = [];
	for (const [file, css] of Object.entries(files)) {
		for (const m of css.matchAll(/#[0-9a-f]{6}\b|rgba?\([^)]*\)/gi)) {
			if (palette.has(rgb(m[0]).join(","))) { found.push(`${file}: ${m[0]}`); }
		}
	}
	assert.deepEqual(found, []);
});

test("every page takes the site theme before it draws", () => {
	const pages = fs.readdirSync(PAGES).filter((name) => name != "utils" && fs.existsSync(path.join(PAGES, name, "index.js")));
	assert.ok(pages.length >= 14);
	const late = [];
	for (const name of pages) {
		const source = fs.readFileSync(path.join(PAGES, name, "index.js"), "utf8");
		const theme = source.search(/^require\("\.\.\/\.\.\/gameplay\/themes\/index\.js"\)\.applySiteTheme\(\);|^applySiteTheme\(\);/m);
		const first = source.search(/^(startLanguage|startNav|startBoxNav|startDropdowns|startLogoutButtons|preloadImages|showPageWhenDrawn|showLoginFailure|renderCanvas)\(|^const .*require\("\.\.\/\.\.\/gameplay\/index\.js"\)/m);
		if (theme < 0 || (first >= 0 && theme > first)) { late.push(name); }
	}
	assert.deepEqual(late, []);
});
