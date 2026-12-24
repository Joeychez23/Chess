/*
 *  source.js  --  chess frontend tests
 *	Reading the client's source as text: the one place a test names client/src and cuts a function out of a file by name.
 *	A moved source file changes the path a test passes to readSrc; how a function is found lives here
 *
 */

const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src");
const texts = new Map();

/** The client/src path a text was read from, for an error message; a text not read through readSrc names itself "the source" */
function fileOf(source) {
	for (const [rel, text] of texts) { if (text === source) { return rel; } }
	return "the source";
}

/** A cut that came back empty would let a doesNotMatch on it pass with nothing checked, so an empty cut throws */
function nonEmpty(text, name, source) {
	if (!text.trim()) { throw new Error(`function ${name} in ${fileOf(source)} cuts to an empty text`); }
	return text;
}

/** A stylesheet split into parts (style.css, panel.css, nav.css) reads as one: each `@import "./part.css";` line becomes that part's text, one level deep */
const withParts = (rel, text) => rel.endsWith(".css") ? text.replace(/^@import "\.\/([\w-]+\.css)";.*\n/gm, (line, part) => fs.readFileSync(path.join(SRC, path.dirname(rel), part), "utf8")) : text;

/** The text of client/src/<rel>, read once per path */
function readSrc(rel) {
	if (!texts.has(rel)) { texts.set(rel, withParts(rel, fs.readFileSync(path.join(SRC, rel), "utf8"))); }
	return texts.get(rel);
}

/** The .js files of client/src/<dir> (not of its subfolders), as paths for readSrc */
const srcFiles = (dir) => fs.readdirSync(path.join(SRC, dir)).filter((file) => file.endsWith(".js")).map((file) => `${dir}/${file}`);

/** Every way a script writes text as markup: a source that writes server text only as text matches none */
const HTML_WRITES = /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|createContextualFragment|document\.write/;

/** What's between `function name(...) {` & the first closing brace at a line's start */
function functionBody(source, name) {
	const match = new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source);
	if (!match) { throw new Error(`no function ${name} in ${fileOf(source)}, or none closed by a } at a line's start`); }
	return nonEmpty(match[1], name, source);
}

/** Everything between a function's own braces, found by counting them: unlike functionBody it keeps the last line's newline, so a body that
 * ends in a // comment can be wrapped in more code */
function bracedBody(source, name) {
	const at = source.search(new RegExp(`function ${name}\\(`));
	if (at < 0) { throw new Error(`no function ${name} in ${fileOf(source)}`); }
	const start = source.indexOf("{", at);
	if (start < 0) { throw new Error(`function ${name} has no { in ${fileOf(source)}`); }
	let depth = 0;
	for (let i = start; i < source.length; i++) {
		if (source[i] === "{") { depth++; }
		if (source[i] === "}" && --depth === 0) { return nonEmpty(source.slice(start + 1, i), name, source); }
	}
	throw new Error(`function ${name} is never closed in ${fileOf(source)}`);
}

/** A top-level function's whole text, from `function name(` at a line's start (export & async allowed) through its closing brace, `export ` dropped */
function cutFunction(source, name) {
	const start = source.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
	if (start < 0) { throw new Error(`no top-level function ${name} in ${fileOf(source)}`); }
	const end = source.indexOf("\n}", start);
	if (end < 0) { throw new Error(`function ${name} in ${fileOf(source)} is not closed by a } at a line's start`); }
	return source.slice(start, end + 2).replace(/^export /, "");
}

/** cutFunction's text from its `function` keyword (`async ` dropped too) up to its closing brace's line, not that line: what a regex anchored at ^function or $ reads */
const functionSource = (source, name) => nonEmpty(cutFunction(source, name).replace(/^async /, "").slice(0, -"\n}".length), name, source);

/** Runs code as a strict function body with scope's names as its free variables, & returns what it returns. Strict: a write to a name the hand-built scope
 * lacks throws a ReferenceError, where a sloppy body would make a global of it & the test would go on. The directive shares the code's first line, so line
 * numbers stay the source's */
const runStrict = (code, scope = {}) => new Function(...Object.keys(scope), `"use strict"; ${code}`)(...Object.values(scope));

/**
 * @description Top-level functions cut from a source & built together, with scope's names as their free variables
 * @param  {[string]} source [a file's text, from readSrc]
 * @param  {[array]} names [the functions to cut]
 * @param  {[object]} scope [name: value for every free name they read or write]
 * @param  {[string]} extra [more entries for the returned object, e.g. "placedFor: () => placedFor" to read a scope name they write]
 * @return {[object]} { name: the function } for every name, plus extra
 */
function runFunctions(source, names, scope, extra = "") {
	return runStrict(`${names.map((name) => cutFunction(source, name)).join("\n")} return { ${[...names, extra].filter(Boolean).join(", ")} };`, scope);
}

module.exports = { SRC, readSrc, srcFiles, HTML_WRITES, functionBody, bracedBody, cutFunction, functionSource, runStrict, runFunctions };
