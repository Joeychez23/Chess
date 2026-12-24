// SOURCE TEXT A TEST RUNS IS RUN STRICT: strictFunction & runFunctions (source.js), run() (settingsPage.js), & NO OTHER TEST RUNS TEXT ON ITS OWN
// BUT cardsFlow.test.js, WHICH PROVES ITS OWN COMPILE STRICT.
// A SLOPPY BODY TURNS A WRITE TO A NAME ITS HAND-BUILT SCOPE LACKS INTO A GLOBAL, SO THE TEST GOES ON & THE MISTAKE IS HIDDEN
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { strictFunction, runFunctions } = require("./source.js");
const { run } = require("./settingsPage.js");

test("a body's write to a name its scope lacks throws & makes no global", () => {
	assert.throws(() => strictFunction("a", "missing = a;")(1), { name: "ReferenceError", message: /missing/ });
	assert.throws(() => runFunctions("function leak() {\n\tmissing = 1;\n}", ["leak"], {}).leak(), { name: "ReferenceError", message: /missing/ });
	assert.equal("missing" in globalThis, false);
});

test("a strict body still takes its names in order, writes the ones it was given & starts on the source's first line", () => {
	assert.equal(strictFunction("a", "b", "b = a + b; return b;")(1, 2), 3);
	assert.equal(strictFunction("return this;")(), undefined); // STRICT: NO this IN A PLAIN CALL
	assert.equal(runFunctions("function add(a) {\n\ttotal += a;\n}", ["add"], { total: 1 }, "total: () => total").add(2), undefined);
	assert.match(String(strictFunction("a", "return a;")), /\{\n"use strict"; return a;\n\}$/);
});

test("the settings page's run() throws on a write to a name its scope lacks", () => {
	// levelsIn()'s FIRST LINE WRITES THE PAGE'S LEVELS: SLOPPY, IT WOULD MAKE A GLOBAL & FAIL LATER ON SAVES
	assert.throws(() => run("levelsIn", {}, { levels: [] }), { name: "ReferenceError", message: /LEVELS/ });
	assert.equal("LEVELS" in globalThis, false);
	const scope = { LEVELS: null, aiLevelSelect: { value: "" }, SAVES: { start: { markup: "{}", saved: () => "{}", setSaved() {} } } };
	run("levelsIn", scope, { levels: ["a"] });
	assert.deepEqual(scope.LEVELS, ["a"]); // A NAME THE SCOPE HAS IS STILL WRITTEN ON IT
});

test("no client test runs text as code on its own: only source.js, settingsPage.js & cardsFlow.test.js do, each shown strict by a test", () => {
	const dir = path.join(__dirname, "..");
	const own = ["helpers/source.js", "helpers/settingsPage.js", "cards/cardsFlow.test.js", path.join("helpers", path.basename(__filename))];
	const RUNS_TEXT = /\bFunction\s*\(|AsyncFunction|\{\}\)\.constructor|\beval\)?\(|["'](?:node:)?vm["']|\._compile\(/; // new Function, ITS ASYNC KIN, eval & (0, eval), vm, Module._compile
	const built = fs.readdirSync(dir, { recursive: true }).filter((file) => /\.m?js$/.test(file) && !own.includes(file) && RUNS_TEXT.test(fs.readFileSync(path.join(dir, file), "utf8")));
	assert.deepEqual(built, []);
});
