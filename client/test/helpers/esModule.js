/*
 *  esModule.js  --  chess frontend tests
 *	Running a client ES module's text with no bundler: a parse drops its export keywords & its exports are handed back.
 *	compileModule loads it as CommonJS under its own path, so its require()s resolve (or are stubbed through Module._load);
 *	runModule runs it on a hand-built scope, for a module that reads its page as it loads
 *
 */

const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const { parse } = require("acorn"); // THE PARSER webpack READS THE CLIENT'S MODULES WITH
const { readSrc, runStrict } = require("./source.js");

/** A module's top-level statements. acorn's own error names no file, so a text that doesn't parse is named */
function statements(file, code) {
	try { return parse(code, { ecmaVersion: "latest", sourceType: "module" }).body; } catch (error) { throw new SyntaxError(`${path.basename(file)}: ${error.message}`, { cause: error }); }
}

/** An ES module's text with `export ` dropped from each declaration, & every name those declare (a list's too: export let a, b). Parsed, so text that only
 * looks like an export is left alone. An export that declares no plain name (export { }, export default, export *, export const { }) throws here by file &
 * reason: left in the text, Node takes the file for an ES module & the load stops at "module is not defined", far from the cause */
function dropExports(file, code) {
	const names = [];
	let text = code;
	const exports = statements(file, code).filter((node) => node.type.startsWith("Export"));
	for (const node of exports.reverse()) { // THE LAST ONE FIRST, SO THE EARLIER ONES KEEP THEIR PLACE IN THE TEXT
		const ids = node.declaration?.declarations?.map((declared) => declared.id) ?? [node.declaration?.id];
		if (node.type !== "ExportNamedDeclaration" || ids.some((id) => id?.type !== "Identifier")) {
			throw new Error(`${path.basename(file)} has an export this harness can't compile: only an exported function, class, const, let or var with plain names`);
		}
		names.unshift(...ids.map((id) => id.name));
		text = text.slice(0, node.start) + text.slice(node.start + "export".length); // ONLY THE WORD: A LINE BREAK AFTER IT STAYS, SO LINE NUMBERS DO
	}
	return { text, names };
}

/** code with each import statement blanked down to its line breaks, so line numbers stay the file's. The last one first, so the earlier ones keep their place */
const dropImports = (file, code) => statements(file, code).filter((node) => node.type === "ImportDeclaration")
	.reduceRight((text, node) => text.slice(0, node.start) + text.slice(node.start, node.end).replace(/[^\n]/g, "") + text.slice(node.end), code);

/**
 * @description An ES module that also require()s, loaded as CommonJS under its own path: strict as an ES module is, each export read live (an export let too)
 * @param  {[string]} file [the module's full path: its require()s resolve from there, through Module._load, where a test stubs them]
 * @param  {[array]} own [names it declares but doesn't export, handed back too: for a test that calls one]
 * @param  {[string]} code [its text: the file's own unless given]
 * @return {[object]} its exports, & own's names
 */
function compileModule(file, own = [], code = fs.readFileSync(file, "utf8")) {
	const { text, names } = dropExports(file, code);
	const compiled = new Module(file, module);
	compiled.filename = file;
	compiled.paths = Module._nodeModulePaths(path.dirname(file));
	// THE DIRECTIVE SHARES THE TEXT'S FIRST LINE, SO LINE NUMBERS STAY THE FILE'S
	compiled._compile(`"use strict"; ${text}\nmodule.exports = { ${[...names, ...own].map((name) => `get ${name}() { return ${name}; }`).join(", ")} };`, file);
	return compiled.exports;
}

/**
 * @description An ES module's text run strict on a hand-built scope, for a module that reads its page as it loads. Its import statements are dropped:
 * 				what they named comes from the scope, as its require & its page's globals do
 * @param  {[string]} rel [the module's path under client/src, as readSrc takes it]
 * @param  {[object]} scope [name: value for every free name the module reads as it loads: require, document, what it imports]
 * @param  {[string]} code [its text: the file's own unless given]
 * @return {[object]} its exports, as they stand once it has run
 */
function runModule(rel, scope, code = readSrc(rel)) {
	const { text, names } = dropExports(rel, dropImports(rel, code));
	return runStrict(`${text}\nreturn { ${names.join(", ")} };`, scope);
}

module.exports = { dropExports, compileModule, runModule };
