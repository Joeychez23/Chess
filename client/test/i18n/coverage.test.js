/*
 *  coverage.test.js  --  chess frontend
 *	Translation coverage
 *	Every text the scripts & pages show has its Spanish, and the Spanish files agree with their English & with each other
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src/js");
const ES = path.join(SRC, "i18n/es");
const FLAT = ["home", "pages", "game", "monitor", "cardsUi"]; // THE FILES KEYED BY ENGLISH TEXT (cards & bots ARE KEYED BY CARD KEY & BOT LEVEL)
const SKIP = new Set(["Chess", "Chess Cards", "Elo"]); // STAY ENGLISH BY DECISION
const LABELS = ["aria-label", "title", "placeholder", "alt"];
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(ES, `${name}.json`), "utf8"));
const server = readJson("server");
const flatFiles = FLAT.map((name) => [`${name}.json`, readJson(name)]).concat([["server.json messages", server.messages]]);
const words = Object.assign({}, ...flatFiles.map(([, w]) => w));
const has = (key, context) => (context && Object.hasOwn(words, `${key}|${context}`)) || Object.hasOwn(words, key); // OWN KEYS ONLY: "constructor" IS NOT A TRANSLATION
const keyOf = (value) => value.replace(/\s+/g, " ").trim(); // THE SAME KEY applyPage LOOKS UP
const slots = (text) => (text.match(/\{\w+\}/g) || []).sort().join(" ");

function files(dir, ext, out = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) { files(full, ext, out); } else if (entry.name.endsWith(ext)) { out.push(full); }
	}
	return out;
}

// MISSES GROUPED BY FILE, ONE QUOTED TEXT A LINE, READY TO PASTE INTO A JSON FILE AS KEYS
function report(misses) {
	const byFile = new Map();
	for (const [file, text] of misses) {
		if (!byFile.has(file)) { byFile.set(file, []); }
		if (!byFile.get(file).includes(text)) { byFile.get(file).push(text); }
	}
	return [...byFile].map(([file, texts]) => `${file} (${texts.length})\n${texts.map((x) => `\t${JSON.stringify(x)}`).join("\n")}`).join("\n\n");
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", middot: "·", lsaquo: "‹", rsaquo: "›", rarr: "→", larr: "←", mdash: "—", ndash: "–", hellip: "…", copy: "©" };
function decode(text) {
	return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name) => {
		if (name[0] === "#") { return String.fromCodePoint(name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)); }
		return name in ENTITIES ? ENTITIES[name] : whole;
	});
}

/**
 * @description The texts & labels a page's static HTML shows, as applyPage would see them
 * @param  {[string]} html [a page file: double-quoted attributes, <%= %> slots, comments]
 * @return {[array]} texts [[text, context], ...], skipping translate="no", data-lang blocks, <script> and <style>
 */
function pageTexts(html) {
	html = html.replace(/<%[\s\S]*?%>/g, ""); // TEMPLATE SLOTS ONLY EVER HOLD URLS HERE
	const out = [];
	const stack = []; // { tag, skip, context }
	const top = () => stack[stack.length - 1] || { skip: false, context: undefined };
	const add = (value) => {
		const key = keyOf(decode(value));
		if (!top().skip && /\p{L}/u.test(key)) { out.push([key, top().context]); }
	};
	let i = 0;
	while (i < html.length) {
		const lt = html.indexOf("<", i);
		if (lt === -1) { add(html.slice(i)); break; }
		add(html.slice(i, lt));
		if (html.startsWith("<!--", lt)) { const end = html.indexOf("-->", lt); i = end === -1 ? html.length : end + 3; continue; }
		if (html[lt + 1] === "!") { i = html.indexOf(">", lt) + 1; continue; } // <!DOCTYPE>
		const close = /^<\/([a-zA-Z][\w-]*)\s*>/.exec(html.slice(lt));
		if (close) {
			const tag = close[1].toLowerCase();
			const at = stack.map((s) => s.tag).lastIndexOf(tag);
			if (at !== -1) { stack.length = at; }
			i = lt + close[0].length;
			continue;
		}
		const open = /^<([a-zA-Z][\w-]*)((?:\s+[^\s"'=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/.exec(html.slice(lt));
		if (!open) { add("<"); i = lt + 1; continue; } // A LONE "<" IN TEXT
		const tag = open[1].toLowerCase();
		const attrs = {};
		for (const a of open[2].matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
			attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? "");
		}
		i = lt + open[0].length;
		const skip = top().skip || tag === "script" || tag === "style" || attrs.translate === "no" || "data-lang" in attrs;
		const context = "data-i18n-context" in attrs ? attrs["data-i18n-context"] : top().context;
		if (!skip) {
			const labels = tag === "meta" ? (attrs.name === "description" ? ["content"] : []) : LABELS;
			for (const name of labels) {
				const key = name in attrs ? keyOf(attrs[name]) : "";
				if (/\p{L}/u.test(key)) { out.push([key, context]); }
			}
		}
		if (tag === "script" || tag === "style") { // RAW TEXT: SKIP TO ITS END TAG
			const end = html.toLowerCase().indexOf(`</${tag}`, i);
			i = end === -1 ? html.length : html.indexOf(">", end) + 1;
			continue;
		}
		if (!VOID.has(tag) && !open[3]) { stack.push({ tag, skip, context }); }
	}
	return out;
}

test("the page scanner reads text, labels and context and skips what applyPage skips", () => {
	const html = `<!DOCTYPE html>\n<html><head><title>Settings // Chess</title><meta name="description" content="A board &amp; you" />
	<style>p { color: red; }</style><script>if (a < b) { x("Hidden"); }</script></head>
	<body><!-- Comment text --><button aria-label="Menu" title="<%= process.env.X %>Open">\n\t\tPlay\n\t\tnow\n\t</button>
	<span translate="no">Kept <b>English</b></span><p data-i18n-context="result">Draw</p><input placeholder="Username"><img alt="Board" src="<%= x %>/a.png">
	<div data-lang="es" lang="es">Hola</div><p>12 // 34</p><p>You sign in with <span>your email</span>. Done.</p></body></html>`;
	assert.deepEqual(pageTexts(html), [
		["Settings // Chess", undefined], ["A board & you", undefined], ["Menu", undefined], ["Open", undefined], ["Play now", undefined],
		["Draw", "result"], ["Username", undefined], ["Board", undefined], ["You sign in with", undefined], ["your email", undefined], [". Done.", undefined],
	]);
});

test("a key on Object.prototype does not count as translated", () => {
	for (const key of ["constructor", "toString", "__proto__", "hasOwnProperty"]) { assert.equal(has(key), false, key); }
	assert.equal(has("constructor", "result"), false);
});

test("every text passed to t and tn has a Spanish entry", () => {
	const lit = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')`;
	const callT = new RegExp(String.raw`(?<![\w$])t\(\s*${lit}(?:\s*,\s*(?:\{[^{}]*\}|[\w$.]+)\s*,\s*${lit})?\s*[,)]`, "g");
	const callTn = new RegExp(String.raw`(?<![\w$])tn\(\s*${lit}\s*,\s*${lit}`, "g");
	const unquote = (s) => (s[0] === "\"" ? JSON.parse(s) : JSON.parse(`"${s.slice(1, -1).replace(/\\[^]|"/g, (m) => (m === "\\'" ? "'" : m === "\"" ? "\\\"" : m))}"`)); // ONE PASS, SO AN ESCAPED BACKSLASH STAYS A PAIR
	const misses = [];
	for (const file of files(SRC, ".js")) {
		if (file.startsWith(path.join(SRC, "i18n") + path.sep)) { continue; }
		const source = fs.readFileSync(file, "utf8");
		const rel = path.relative(SRC, file);
		for (const m of source.matchAll(callT)) {
			const text = unquote(m[1]);
			const context = m[2] ? unquote(m[2]) : undefined;
			if (!SKIP.has(text) && !has(text, context)) { misses.push([rel, context ? `${text}|${context}` : text]); }
		}
		for (const m of source.matchAll(callTn)) {
			const other = unquote(m[2]);
			if (!Object.hasOwn(words, other)) { misses.push([rel, other]); }
		}
	}
	assert.equal(misses.length, 0, `Texts with no Spanish entry:\n\n${report(misses)}`);
});

test("every static text and label in the pages has a Spanish entry", () => {
	const misses = [];
	for (const file of files(path.join(SRC, "pages"), ".html")) {
		if (path.basename(file) === "reports.html") { continue; } // THE ADMIN REPORTS PAGE STAYS ENGLISH
		for (const [text, context] of pageTexts(fs.readFileSync(file, "utf8"))) {
			if (!SKIP.has(text) && !has(text, context)) { misses.push([path.relative(SRC, file), context ? `${text}|${context}` : text]); }
		}
	}
	assert.equal(misses.length, 0, `Page texts with no Spanish entry:\n\n${report(misses)}`);
});

test("a Spanish text keeps the placeholders of its English", () => {
	const misses = [];
	for (const [name, file] of flatFiles) {
		for (const [key, value] of Object.entries(file)) {
			const forms = typeof value === "object" && value ? Object.values(value) : [value];
			for (const form of forms) {
				if (slots(String(form)) !== slots(key.split("|")[0])) { misses.push([name, `${key} -> ${form}`]); }
			}
		}
	}
	assert.equal(misses.length, 0, `Spanish texts whose {slots} differ from their English:\n\n${report(misses)}`);
});

test("two files never give one text two translations", () => {
	const seen = new Map();
	const misses = [];
	for (const [name, file] of flatFiles) {
		for (const [key, value] of Object.entries(file)) {
			const json = JSON.stringify(value);
			if (seen.has(key) && seen.get(key).json !== json) { misses.push([name, `${key} (also in ${seen.get(key).name})`]); }
			else if (!seen.has(key)) { seen.set(key, { name, json }); }
		}
	}
	assert.equal(misses.length, 0, `Texts translated two ways:\n\n${report(misses)}`);
});

test("no Spanish text is empty", () => {
	const misses = [];
	const visit = (name, where, value) => {
		if (typeof value === "string") { if (!/\p{L}/u.test(value)) { misses.push([name, where]); } return; }
		if (value && typeof value === "object") { for (const [k, v] of Object.entries(value)) { visit(name, where ? `${where} > ${k}` : k, v); } }
	};
	for (const file of fs.readdirSync(ES).filter((f) => f.endsWith(".json"))) {
		const data = readJson(file.slice(0, -5));
		if (file === "server.json") {
			visit(file, "messages", data.messages);
			(data.patterns || []).forEach(([source, spanish]) => visit(file, `patterns > ${source}`, spanish));
		} else {
			visit(file, "", data);
		}
	}
	assert.equal(misses.length, 0, `Spanish texts with no letter in them:\n\n${report(misses)}`);
});
