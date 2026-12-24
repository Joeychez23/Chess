// A CLIENT ES MODULE RUN WITH NO BUNDLER (helpers/esModule.js): WHICH EXPORTS ARE DROPPED & NAMED, WHAT AN EXPORT IT CAN'T COMPILE SAYS,
// & THAT A MODULE IS RUN STRICT WHETHER IT IS COMPILED UNDER ITS PATH OR RUN ON A SCOPE
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { SRC } = require("./source.js");
const { dropExports, compileModule, runModule } = require("./esModule.js");

const CARDS = path.join(SRC, "js/gameplay/cards");

test("every exported declaration loses its export & is named, on the file's own lines", () => {
	const all = "export let a = 1, b;\nexport class C {}\nexport async function d() {}\n\texport const e = { x: 1, y: 2 }, f = 3;\nexport function* g() {}\nexport var h;";
	assert.deepEqual(dropExports("a.js", all), { text: all.replaceAll("export", ""), names: ["a", "b", "C", "d", "e", "f", "g", "h"] });
	assert.equal(dropExports("a.js", "export\n/* a\nnote */ const a = 1;\nexport\nfunction b() {}").text.split("\n").length, 5); // THE FILE'S LINES, EVEN AFTER A BARE export
	assert.deepEqual(dropExports("a.js", "const said = `\nexport let no = 1;`; /*\nexport let nor = 2;\n*/").names, []); // TEXT, NOT AN EXPORT
});

test("a text that doesn't parse & an export that declares no plain name are refused by file", () => {
	assert.throws(() => dropExports(path.join(CARDS, "cards.drag.js"), "const a = 1;\nexport const = 2;"), { name: "SyntaxError", message: /^cards\.drag\.js: .*\(2:13\)/ });
	for (const code of ["const a = 1;\nexport { a };", "const a = 1;\nexport{ a };", "const a = 1;\nexport default a;", "export default function a() {}", "export * from \"./b.js\";", "const b = {};\nexport const { a } = b;"]) {
		assert.throws(() => dropExports(path.join(CARDS, "cards.state.js"), code), /^Error: cards\.state\.js has an export this harness can't compile/, code);
	}
});

test("a compiled module is strict, as an ES module runs, its export let reads live & a name of its own is handed back when asked for", () => {
	const sub = compileModule(path.join(CARDS, "made.up.js"), ["own"], "export let n = 1, m = 5;\nexport function bump() { n++; m++; }\nexport class Box {}\nfunction own() { return n; }");
	sub.bump();
	assert.deepEqual([sub.n, sub.m, typeof sub.Box, sub.own()], [2, 6, "function", 2]);
	assert.throws(() => compileModule(path.join(CARDS, "made.up.js"), [], "missing = 1;"), { name: "ReferenceError", message: /missing/ });
});

test("a module run on a scope takes what it imports from the scope, hands back its exports & is strict, on the file's own lines", () => {
	const imports = "import { a } from \"./a.js\";\nimport {\n\tb\n} from \"./b.js\";\n";
	const made = runModule("made.up.js", { a: 1, b: 2, require: () => 3 }, `${imports}export const sum = a + b + require("./c.js");\nexport function twice() { return sum * 2; }`);
	assert.deepEqual([made.sum, made.twice()], [6, 12]);
	const thrownAt = (code) => { try { runModule("made.up.js", {}, code); } catch (error) { return `${error.name} at line ${/<anonymous>:(\d+)/.exec(error.stack)[1]}`; } };
	assert.match(thrownAt(`${imports}missing = 1;`), /^ReferenceError at line \d+$/);
	assert.equal(thrownAt(`${imports}missing = 1;`), thrownAt("\n\n\n\nmissing = 1;")); // THE IMPORTS' LINES STAY, BLANK
});
