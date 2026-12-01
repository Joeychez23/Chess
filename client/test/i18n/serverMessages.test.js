// EVERY MESSAGE THE CHESS SERVER & THE DATA SERVICE CAN ANSWER WITH HAS ITS SPANISH IN i18n/es/server.json (A TEXT, A PATTERN, OR A REASON NO BROWSER SEES IT)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "../../..");
const { messages, patterns, notShown } = require("../../src/js/i18n/es/server.json");

function jsFiles(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.name === "test" || entry.name === "node_modules") return [];
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return jsFiles(full);
		return entry.name.endsWith(".js") ? [full] : [];
	});
}

const STRING = String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\]|\\\\.)*`)";

// WHERE A PLAYER-VISIBLE TEXT IS WRITTEN. EACH SITE IS AN EXPRESSION: EVERY STRING LITERAL IN IT (BOTH SIDES OF A TERNARY, A `|| "fallback"`)
// AND EVERY const NAME = "…" OF THE SAME FILE IT NAMES (NO_PLAYER, BLOCKED_GAME, …) IS A TEXT. A LITERAL BEING COMPARED (== "Not your turn") IS NOT
const SITES = [
	{ finder: /\b(?:message|error):\s*/g, stops: ",;" }, // { message: … } AND serverError.js's { error: … }
	{ finder: /\bmessage\s*=(?!=)\s*/g, stops: ";\n" } // const message = cond ? "A" : "B"; saved.message = "…"
];
// HELPERS THAT ANSWER WITH ONE OF THEIR ARGUMENTS: name, THE FIRST ARGUMENT THAT IS TEXT, AND THE FILE WHEN THE NAME IS TOO COMMON TO SCAN EVERYWHERE
const HELPERS = [
	{ name: "refuse", from: 3 }, // data-service/utils/refuse.js: refuse(req, res, status, reason)
	{ name: "updateOrConflict", from: 1 }, // data-service/db/db.client.js: the 409's message
	{ name: "answer", from: 2, file: "server/controllers/notifyController.js" } // answer(res, response, saved)
];
// A ${…} WHOSE RUN-TIME VALUES ARE READ FROM THE SOURCE: rateLimit.js's `Too many ${refused}, …` TAKES EACH limiter()'S NOUN
const RATE_LIMIT = fs.readFileSync(path.join(ROOT, "server/middleware/rateLimit.js"), "utf8");
const SLOT_VALUES = { refused: [...new Set([...RATE_LIMIT.matchAll(/\blimiter\(\w+, "[^"]+", "([^"]+)"/g)].map((match) => match[1]))] }; // TWO LIMITERS MAY SHARE A NOUN

// THE INDEX OF THE STRING'S CLOSING QUOTE
function stringEnd(source, i) {
	const quote = source[i];
	for (i++; i < source.length; i++) {
		if (source[i] === "\\") i++;
		else if (source[i] === quote) return i;
		else if (quote === "`" && source.startsWith("${", i)) i = expressionEnd(source, i + 2, "");
	}
	return i;
}

// THE INDEX WHERE THE EXPRESSION FROM i ENDS: ONE OF stops, OR A CLOSING BRACKET, OUTSIDE BRACKETS, STRINGS & LINE COMMENTS
function expressionEnd(source, i, stops) {
	let depth = 0;
	for (; i < source.length; i++) {
		const c = source[i];
		if (c === '"' || c === "'" || c === "`") i = stringEnd(source, i);
		else if (c === "/" && source[i + 1] === "/") { const end = source.indexOf("\n", i); if (end < 0) return source.length; if (depth === 0 && stops.includes("\n")) return end; i = end; }
		else if ("([{".includes(c)) depth++;
		else if (")]}".includes(c)) { if (depth === 0) return i; depth--; }
		else if (depth === 0 && stops.includes(c)) return i;
	}
	return i;
}

// THE TEXTS ONE EXPRESSION CAN ANSWER WITH
function literalsIn(expression, constants) {
	const found = [];
	for (const match of expression.matchAll(new RegExp(STRING, "g"))) {
		const before = expression.slice(0, match.index), after = expression.slice(match.index + match[0].length);
		if (/[=!]==?\s*$/.test(before) || /^\s*[=!]==?/.test(after)) continue;
		found.push(match[1]);
	}
	const code = expression.replace(new RegExp(STRING, "g"), "");
	for (const [name] of code.matchAll(/\b[A-Z][A-Z0-9_]*\b/g)) if (name in constants) found.push(constants[name]);
	return found;
}

// EACH FOUND TEXT AS { literal, where }, literal STILL IN ITS QUOTES
function collect() {
	const found = [];
	for (const file of [...jsFiles(path.join(ROOT, "server")), ...jsFiles(path.join(ROOT, "data-service"))]) {
		const source = fs.readFileSync(file, "utf8");
		const where = path.relative(ROOT, file);
		const constants = Object.fromEntries([...source.matchAll(new RegExp(String.raw`\bconst ([A-Z][A-Z0-9_]*) = ` + STRING, "g"))].map((m) => [m[1], m[2]]));
		const add = (expression) => { for (const literal of literalsIn(expression, constants)) found.push({ literal, where }); };
		for (const { finder, stops } of SITES) {
			for (const match of source.matchAll(finder)) {
				const start = match.index + match[0].length;
				add(source.slice(start, expressionEnd(source, start, stops)));
			}
		}
		for (const { name, from, file: only } of HELPERS) {
			if (only && only !== where) continue;
			for (const match of source.matchAll(new RegExp(String.raw`\b${name}\(`, "g"))) {
				let i = match.index + match[0].length;
				for (let arg = 0; i < source.length; arg++) {
					const end = expressionEnd(source, i, ",");
					if (arg >= from) add(source.slice(i, end));
					if (source[end] !== ",") break;
					i = end + 1;
				}
			}
		}
	}
	return found;
}

// THE RUN-TIME FORMS OF ONE TEXT: A TEMPLATE IS TRIED SINGULAR ("1 second", A WORD-ENDING ${…} AS "") AND PLURAL ("12 seconds", AS "s"),
// ONCE FOR EACH VALUE OF A SLOT IN SLOT_VALUES. value IS THAT SLOT'S VALUE: THE PATTERN THAT CATCHES THE FORM FIRST MUST NAME IT
function formsOf(literal) {
	const raw = literal.slice(1, -1);
	const unescape = (text) => text.replace(/\\(.)/g, "$1");
	if (literal[0] !== "`" || !/\$\{/.test(raw)) return [{ text: unescape(raw), source: raw, template: false }];
	const known = [...raw.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1].trim()).find((slot) => slot in SLOT_VALUES);
	const forms = [];
	for (const value of known ? SLOT_VALUES[known] : [null]) {
		for (const [number, plural] of [["1", ""], ["12", "s"]]) {
			const text = raw.replace(/([A-Za-z])?\$\{([^}]*)\}/g, (slot, letter, expression) => {
				if (value !== null && expression.trim() === known) return (letter || "") + value;
				return letter ? letter + plural : number;
			});
			forms.push({ text: unescape(text), source: raw, template: true, value });
		}
	}
	return forms;
}

// THE TEXTS THAT WOULD SHOW IN ENGLISH WITH THIS DICTIONARY
function missingFor(found, dictionary) {
	const compiled = dictionary.patterns.map(([source]) => new RegExp(source));
	const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const missing = [];
	for (const { literal, where } of found) {
		for (const { text, source, template, value } of formsOf(literal)) {
			if (!template) { if (!(text in dictionary.messages || text in dictionary.notShown)) missing.push(`${where}: ${text}`); continue; }
			if (source in dictionary.notShown || text in dictionary.messages) continue;
			const first = compiled.find((pattern) => pattern.test(text));
			if (!first) missing.push(`${where}: ${text}`);
			else if (value !== null && !first.source.includes(escape(value))) missing.push(`${where}: ${text} (caught by ${first.source}, not a pattern of its own)`);
		}
	}
	return [...new Set(missing)];
}

test("every message the servers can answer with has a Spanish text, a pattern, or a reason it is never shown", () => {
	const found = collect();
	assert.ok(found.length > 150, `only ${found.length} messages found, the scan is broken`);
	assert.ok(SLOT_VALUES.refused.length > 10, "the rate limit nouns were not read from rateLimit.js");
	assert.deepEqual(missingFor(found, { messages, patterns, notShown }), []);
});

test("the scan sees texts held in ternaries, constants, variables and helpers", () => {
	const texts = new Set(collect().map(({ literal }) => literal.slice(1, -1)));
	for (const text of ["That's your own message", "No such message", "You can't invite this player", "This game isn't open to you", "Notification settings saved", "Notifications are on for this device", "Already claimed", "Validation Successful", "Request is too large.", "Rematch failed", "No player has that username"]) {
		assert.ok(texts.has(text), `the scan misses "${text}"`);
	}
});

test("the scan notices a plural form or a rate limit that loses its own pattern", () => {
	const found = collect();
	const dropped = patterns.filter(([source]) => source === "^Took back 1 move$" || (source.startsWith("^Too many ") && !source.startsWith("^Too many .+")));
	assert.ok(dropped.length >= 2 * SLOT_VALUES.refused.length + 1, `only ${dropped.length} patterns to drop`);
	for (const [source] of dropped) {
		const missing = missingFor(found, { messages, patterns: patterns.filter(([other]) => other !== source), notShown });
		assert.ok(missing.length > 0, `removing ${source} goes unnoticed`);
	}
});

test("every position error chess.js can answer with has a Spanish text", () => {
	const dist = require.resolve("chess.js", { paths: [path.join(ROOT, "server")] }); // THE COPY server/utils/validate.js LOADS
	const { validateFen } = require(dist);
	const source = fs.readFileSync(dist, "utf8");
	const texts = [...source.matchAll(/"(Invalid FEN: [^"]*)"|'(Invalid FEN: [^']*)'|`(Invalid FEN: [^`]*)`/g)]
		.map((m) => m[1] ?? m[2] ?? m[3])
		.flatMap((text) => (text.includes("${color}") ? ["white", "black"].map((color) => text.replace("${color}", color)) : [text]));
	assert.ok(texts.length >= 14, `only ${texts.length} chess.js FEN errors found`);
	assert.deepEqual(texts.filter((text) => text.includes("${")), [], "a chess.js FEN error has a slot this test does not fill");
	// THE KING TEMPLATES PRINT "white" / "black": ASK THE LIBRARY ITSELF
	for (const fen of ["8/8/8/8/8/8/8/8 w - - 0 1", "k7/8/8/8/8/8/8/KK6 w - - 0 1", "K7/8/8/8/8/8/8/8 w - - 0 1", "kk6/8/8/8/8/8/8/K7 w - - 0 1", "8/8/8/8/8/8/8 w - - 0 1", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1"]) {
		const { error } = validateFen(fen);
		assert.ok(texts.includes(error), `chess.js answers "${error}", which this test did not read out of it`);
	}
	assert.deepEqual(texts.filter((text) => !(text in messages)), []);
});

test("every pattern is a whole-line pattern that compiles", () => {
	for (const [source] of patterns) {
		assert.ok(source.startsWith("^") && source.endsWith("$"), `not whole-line: ${source}`);
		assert.doesNotThrow(() => new RegExp(source), source);
	}
});

test("a pattern's text uses only the groups its pattern has", () => {
	for (const [source, spanish] of patterns) {
		const groups = new RegExp(`${source}|`).exec("").length - 1;
		for (const [, n] of spanish.matchAll(/\{(\d+)\}/g)) assert.ok(Number(n) >= 1 && Number(n) <= groups, `${source} has no group ${n}`);
	}
});

test("a Spanish text is never empty and a reason is never empty", () => {
	for (const [english, spanish] of Object.entries(messages)) assert.ok(spanish.trim(), english);
	for (const [english, reason] of Object.entries(notShown)) assert.ok(reason.trim(), english);
	for (const [source, spanish] of patterns) assert.ok(spanish.trim(), source);
});
