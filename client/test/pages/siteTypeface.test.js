/*
 *  siteTypeface.test.js  --  client tests
 *	Ortica Linear is the site's one typeface: one regular file declared twice in nav.css (the title face at 85.7%), the three font
 *	variables on it, nothing faked bold or slanted, no italics or tracking, no Google Fonts. The clocks are Ortica too: its digits are
 *	proportional, so each clock's box keeps a width in em and the time starts at its left. The board's canvas labels name Ortica
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src");
const read = (file) => fs.readFileSync(path.join(SRC, file), "utf8");
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const cssFiles = fs.readdirSync(path.join(SRC, "css")).filter((f) => f.endsWith(".css"));
const nav = strip(read("css/nav.css"));
const faces = [...nav.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
const face = (family) => faces.find((body) => body.includes(`font-family: "${family}"`));
const templates = fs.readdirSync(path.join(SRC, "js/pages"), { recursive: true }).filter((f) => f.endsWith(".html"));

test("nav.css declares the two Ortica faces from the one regular file, every weight, the title face at 85.7%", () => {
	assert.equal(faces.length, 2);
	for (const family of ["Ortica Linear", "Ortica Title"]) {
		const body = face(family);
		assert.ok(body, family);
		assert.match(body, /src:\s*url\("\.\.\/fonts\/ortica\/OrticaLinear-Regular\.woff2"\) format\("woff2"\)/, family);
		assert.match(body, /font-weight:\s*100 900;/, family);
		assert.match(body, /font-display:\s*swap;/, family);
	}
	assert.match(face("Ortica Title"), /size-adjust:\s*85\.7%;/);
	assert.doesNotMatch(face("Ortica Linear"), /size-adjust/);
});

test("the three font variables resolve to Ortica, and html fakes no bold or slant", () => {
	const root = /:root\s*\{([^}]*)\}/.exec(nav)[1];
	assert.match(root, /--font-title:\s*"Ortica Title", Georgia, serif;/);
	assert.match(root, /--font-label:\s*"Ortica Linear", Georgia, serif;/);
	assert.match(root, /--font-mono:\s*"Ortica Linear", Georgia, serif;/);
	assert.match(/(?:^|\})\s*html\s*\{([^}]*)\}/.exec(nav)[1], /font-synthesis:\s*none;/);
});

test("each clock keeps a width in em and starts its time at the left, so only the last digit moves", () => {
	const rules = { "style.css": [".clock"], "boardLeft.css": ["body.boardLeft .playerClock .clock", "body.boardLeft.boardSheet #panelPeekClocks .clock"] };
	for (const [file, selectors] of Object.entries(rules)) {
		const css = strip(read(`css/${file}`));
		for (const selector of selectors) {
			const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((m) => m[1].trim() === selector);
			assert.ok(found, selector);
			assert.match(found[2], /font-family:\s*var\(--font-mono\);/, selector);
			// 3em holds every time under an hour: the widest, "0:00.0", is 2.99em of Ortica. Past an hour the box grows
			assert.match(found[2], /min-width:\s*(calc\()?3em\b/, selector);
			assert.match(found[2], /text-align:\s*start;/, selector);
		}
	}
});

test("no stylesheet sets italics, tracking, a clock face or another font by name", () => {
	for (const file of cssFiles) {
		const css = strip(read(`css/${file}`));
		assert.doesNotMatch(css, /font-style:\s*italic/, file);
		assert.doesNotMatch(css, /letter-spacing/, file);
		assert.doesNotMatch(css, /Archivo|Instrument Serif|IBM Plex Mono|--font-clock/, file);
	}
});

test("the slab heading is 27px", () => {
	const head = /\.boxHead \.label\s*\{([^}]*)\}/.exec(strip(read("css/home.css")))[1];
	assert.match(head, /font-size:\s*27px;/);
});

test("no page template loads anything from Google Fonts", () => {
	assert.ok(templates.length >= 16);
	for (const file of templates) { assert.doesNotMatch(read(`js/pages/${file}`), /fonts\.googleapis|fonts\.gstatic/, file); }
});

test("the trial stylesheet is gone and nothing imports it; the regular file and its licence ship, the bold file does not", () => {
	assert.ok(!fs.existsSync(path.join(SRC, "css/orticaTrial.css")));
	assert.doesNotMatch(read("js/pages/home/index.js"), /orticaTrial/);
	assert.ok(fs.existsSync(path.join(SRC, "fonts/ortica/OrticaLinear-Regular.woff2")));
	assert.ok(fs.existsSync(path.join(SRC, "fonts/ortica/OFL.txt")));
	assert.ok(!fs.existsSync(path.join(SRC, "fonts/ortica/OrticaLinear-Bold.woff2")));
});

test("the board's canvas labels name Ortica at 400, and they are drawn again once the font has loaded", () => {
	for (const file of ["js/gameplay/layout/index.js", "js/gameplay/draw/taken.js"]) {
		const fonts = read(file).match(/ctx\.font = [^;]+;/g);
		assert.equal(fonts.length, 1, file);
		assert.match(fonts[0], /`400 \$\{game\.tileHeight \* 0\.\d+\}px "Ortica Linear", Georgia, serif`/, file);
	}
	assert.match(read("js/gameplay/index.js"), /document\.fonts\?\.load\('[^']*"Ortica Linear"'\)\.then\(function \(\) \{ game\.refresh = true; \}, function \(\) \{\}\)/);
	const atlas = read("js/gameplay/three/board/board.js");
	assert.match(atlas, /ctx\.font = "400 44px \\"Ortica Linear\\", Georgia, serif";/);
	assert.match(atlas, /document\.fonts\.load\(ctx\.font\)\.then\(function \(\) \{ draw\(\); texture\.needsUpdate = true; requestRender\(\); \}/);
	assert.match(atlas, /import \{ requestRender \} from "\.\.\/three\.mount\.js";/); // The 3D view draws on demand

});

test("the licences page credits Ortica Linear under the SIL Open Font License", () => {
	const html = read("js/pages/legal/licenses.html");
	assert.match(html, /Ortica Linear/);
	assert.match(html, /Collletttivo/);
	assert.match(html, /SIL Open Font License/);
});
