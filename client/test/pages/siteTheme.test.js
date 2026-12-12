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
const { SRC, readSrc } = require("../helpers/source.js");
const { stripComments } = require("../helpers/cssRules.js");
const { variables, firstBlock, rgb, contrast } = require("../helpers/colour.js");

const PAGES = path.join(SRC, "js/pages");
const NAMES = ["--baize", "--baize-2", "--baize-3", "--walnut", "--walnut-2", "--walnut-3", "--maple", "--maple-2", "--muted", "--gold", "--line"];
const THEMED = ["olympus", "armory", "club"];
const read = (file) => stripComments(readSrc(`css/${file}`)); // COMMENTS OUT

test("each theme sets all eleven site colours", () => {
	const css = read("themes.css");
	for (const id of THEMED) {
		const vars = variables(firstBlock(css, `html[data-theme="${id}"]`));
		assert.deepEqual(Object.keys(vars).sort(), [...NAMES].sort(), id);
	}
	assert.match(read("nav.css"), /@import\s+(url\()?["']\.\/themes\.css["']/, "nav.css imports themes.css");
});

test("the site colours read well", () => {
	const css = read("themes.css");
	const palettes = { classic: variables(firstBlock(read("nav.css"), ":root")) };
	for (const id of THEMED) { palettes[id] = variables(firstBlock(css, `html[data-theme="${id}"]`)); }
	for (const [id, v] of Object.entries(palettes)) {
		assert.ok(contrast(v["--maple"], v["--baize"]) >= 4.5, `${id}: maple on baize`);
		assert.ok(contrast(v["--maple"], v["--walnut"]) >= 4.5, `${id}: maple on walnut`);
		assert.ok(contrast(v["--walnut"], v["--maple"]) >= 4.5, `${id}: walnut on maple`);
		assert.ok(contrast(v["--muted"], v["--baize"]) >= 3, `${id}: muted on baize`);
	}
});

test("no stylesheet hard-codes a palette colour", () => {
	const classic = variables(firstBlock(read("nav.css"), ":root"));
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
		const source = readSrc(`js/pages/${name}/index.js`);
		const theme = source.search(/^require\("\.\.\/\.\.\/gameplay\/themes\/index\.js"\)\.applySiteTheme\(\);|^applySiteTheme\(\);/m);
		const first = source.search(/^(startLanguage|startNav|startBoxNav|startDropdowns|startLogoutButtons|preloadImages|showPageWhenDrawn|showLoginFailure|renderCanvas)\(|^const .*require\("\.\.\/\.\.\/gameplay\/index\.js"\)/m);
		if (theme < 0 || (first >= 0 && theme > first)) { late.push(name); }
	}
	assert.deepEqual(late, []);
});
