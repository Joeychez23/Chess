// HOME LEDGER IN SPANISH: EVERY TEXT THE NEW HOME & THE SITE MENU SHOW HAS A SPANISH ENTRY. EVERY PAGE LOADS ALL THE es FILES
// MERGED (i18n/index.js), SO A KEY IN home.json OR pages.json RESOLVES ON HOME & ON EVERY OTHER PAGE
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const PAGES = path.join(__dirname, "../../src/js/pages");
const src = (file) => fs.readFileSync(path.join(PAGES, file), "utf8");
const words = Object.assign({}, ...["home", "pages", "game", "monitor", "cardsUi"].map((n) => require(`../../src/js/i18n/es/${n}.json`)), require("../../src/js/i18n/es/server.json").messages);
const has = (key, context) => (context && Object.hasOwn(words, `${key}|${context}`)) || Object.hasOwn(words, key);
const SCRIPTS = ["utils/siteNav.js", "home/preview.js", "home/ledger.js", "home/continue.js", "home/panels.js", "home/friends.js", "home/invites.js", "home/index.js"];
const LIT = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')`;
const unquote = (s) => (s[0] === "\"" ? JSON.parse(s) : s.slice(1, -1).replace(/\\'/g, "'"));

test("every text the Home scripts and the site menu pass to t and tn has a Spanish entry", () => {
	const callT = new RegExp(String.raw`(?<![\w$.])t\(\s*${LIT}(?:\s*,\s*(?:\{[^{}]*\}|[\w$.]+)\s*,\s*${LIT})?\s*[,)]`, "g");
	const callTn = new RegExp(String.raw`(?<![\w$.])tn\(\s*${LIT}\s*,\s*${LIT}`, "g");
	const misses = [];
	for (const file of SCRIPTS) {
		const source = src(file);
		for (const m of source.matchAll(callT)) {
			const context = m[2] ? unquote(m[2]) : undefined;
			if (!has(unquote(m[1]), context)) { misses.push(`${file}: ${unquote(m[1])}${context ? `|${context}` : ""}`); }
		}
		for (const m of source.matchAll(callTn)) {
			if (!Object.hasOwn(words, unquote(m[2]))) { misses.push(`${file}: ${unquote(m[2])}`); }
		}
	}
	assert.deepEqual(misses, []);
});

test("the site menu's link, group and legal texts have Spanish entries", () => {
	const nav = src("utils/siteNav.js");
	const texts = [...nav.matchAll(/text: "([^"]+)"/g), ...nav.matchAll(/group\("([^"]+)"/g), ...nav.matchAll(/\["\/\w+", "([^"]+)"\]/g)].map((m) => m[1]);
	assert.ok(texts.includes("Experimental") && texts.includes("Navigation") && texts.includes("Licenses"), "the scan finds the menu texts");
	assert.deepEqual(texts.filter((x) => !has(x)), []);
});

test("the recent results' marks and their full words have Spanish entries", () => {
	const panels = src("home/panels.js");
	assert.match(panels, /t\(row\.mark, \{\}, "mark"\)/);
	const marks = ["W", "L", "D", "A"];
	assert.deepEqual(marks.filter((m) => !Object.hasOwn(words, `${m}|mark`)), []);
	assert.deepEqual(marks.map((m) => words[`${m}|mark`]), ["G", "P", "T", "A"]);
	const full = JSON.parse(`{${/MARK_WORDS = \{([^}]*)\}/.exec(panels)[1].replace(/(\w+):/g, "\"$1\":")}}`);
	assert.deepEqual(Object.values(full).filter((w) => !has(w, w === "Draw" ? "result" : undefined)), []);
});

test("every text and label in home.html has a Spanish entry", () => {
	const ENT = { amp: "&", middot: "·", nbsp: " ", quot: "\"", rarr: "→", mdash: "—", hellip: "…" };
	const decode = (s) => s.replace(/&(\w+);/g, (w, n) => ENT[n] ?? w).replace(/&#(\d+);/g, (w, n) => String.fromCodePoint(+n));
	const key = (s) => decode(s).replace(/\s+/g, " ").trim();
	const html = src("home/home.html").replace(/<!--[\s\S]*?-->/g, "").replace(/<%[\s\S]*?%>/g, "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");
	const texts = [];
	for (const m of html.matchAll(/<[a-zA-Z][^>]*>/g)) {
		for (const a of m[0].matchAll(/\s(aria-label|title|placeholder|alt)="([^"]*)"/g)) { texts.push(key(a[2])); }
		if (/^<meta\b/i.test(m[0]) && /name="description"/.test(m[0])) { texts.push(key(/content="([^"]*)"/.exec(m[0])[1])); }
	}
	for (const m of html.split(/<[^>]*>/)) { texts.push(key(m)); }
	const shown = texts.filter((x) => /\p{L}/u.test(x));
	assert.ok(shown.includes("Continue") && shown.includes("At a glance"), "the scan finds the ledger's texts");
	assert.deepEqual([...new Set(shown.filter((x) => !["Chess", "Chess Cards", "Elo"].includes(x) && !has(x)))], []);
});
