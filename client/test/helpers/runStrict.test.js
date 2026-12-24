// SOURCE TEXT A TEST RUNS IS RUN STRICT: runStrict & runFunctions (source.js), run() (settingsPage.js), compileModule & runModule (esModule.js, SHOWN STRICT
// BY esModule.test.js), & NO TEST RUNS TEXT ON ITS OWN.
// A SLOPPY BODY TURNS A WRITE TO A NAME ITS HAND-BUILT SCOPE LACKS INTO A GLOBAL, SO THE TEST GOES ON & THE MISTAKE IS HIDDEN
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { runStrict, runFunctions } = require("./source.js");
const { run } = require("./settingsPage.js");

test("a body's write to a name its scope lacks throws & makes no global", () => {
	assert.throws(() => runStrict("missing = a;", { a: 1 }), { name: "ReferenceError", message: /missing/ });
	assert.throws(() => runFunctions("function leak() {\n\tmissing = 1;\n}", ["leak"], {}).leak(), { name: "ReferenceError", message: /missing/ });
	assert.equal("missing" in globalThis, false);
});

test("a strict body still reads its scope's names, writes the ones it was given & starts on the source's first line", () => {
	assert.equal(runStrict("b = a + b; return b;", { a: 1, b: 2 }), 3);
	assert.equal(runStrict("return this;"), undefined); // STRICT: NO this IN A PLAIN CALL
	assert.equal(runFunctions("function add(a) {\n\ttotal += a;\n}", ["add"], { total: 1 }, "total: () => total").add(2), undefined);
	const line = (stack) => /<anonymous>:(\d+)/.exec(stack)[1];
	assert.equal(line(runStrict("return new Error().stack;")), line(new Function("return new Error().stack;")())); // THE DIRECTIVE TAKES NO LINE OF ITS OWN
});

test("the settings page's run() throws on a write to a name its scope lacks", () => {
	// levelsIn()'s FIRST LINE WRITES THE PAGE'S LEVELS: SLOPPY, IT WOULD MAKE A GLOBAL & FAIL LATER ON SAVES
	assert.throws(() => run("levelsIn", {}, { levels: [] }), { name: "ReferenceError", message: /LEVELS/ });
	assert.equal("LEVELS" in globalThis, false);
	const scope = { LEVELS: null, aiLevelSelect: { value: "" }, SAVES: { start: { markup: "{}", saved: () => "{}", setSaved() {} } } };
	run("levelsIn", scope, { levels: ["a"] });
	assert.deepEqual(scope.LEVELS, ["a"]); // A NAME THE SCOPE HAS IS STILL WRITTEN ON IT
});

test("no client test runs text as code on its own: only the helpers source.js, settingsPage.js & esModule.js do, each shown strict by a test", () => {
	const dir = path.join(__dirname, "..");
	const own = ["helpers/source.js", "helpers/settingsPage.js", "helpers/esModule.js", path.join("helpers", path.basename(__filename))];
	const RUNS_TEXT = /\bFunction\s*\(|AsyncFunction|\{\}\)\.constructor|\beval\)?\(|["'](?:node:)?vm["']|\._compile\(/; // new Function, ITS ASYNC KIN, eval & (0, eval), vm, Module._compile
	const built = fs.readdirSync(dir, { recursive: true }).filter((file) => /\.m?js$/.test(file) && !own.includes(file) && RUNS_TEXT.test(fs.readFileSync(path.join(dir, file), "utf8")));
	assert.deepEqual(built, []);
});
