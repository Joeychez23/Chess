// THE PUZZLE THEMES, SHARED BY /puzzles AND HOME'S PUZZLES BOX, AND THE PAGE A THEME, RANGE & MODE OPEN
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { THEMES, puzzlesHref } = require("../../src/js/gameplay/puzzle/themes.js");

test("puzzlesHref opens /puzzles with no settings", () => {
	assert.equal(puzzlesHref({}), "/puzzles");
	assert.equal(puzzlesHref(), "/puzzles");
});

test("puzzlesHref adds a known theme", () => {
	assert.equal(puzzlesHref({ theme: "fork" }), "/puzzles?theme=fork");
	assert.equal(puzzlesHref({ theme: "" }), "/puzzles");
});

test("puzzlesHref adds the mode, range and theme in that order", () => {
	assert.equal(puzzlesHref({ mode: "unlimited", range: "1400-1600", theme: "fork" }), "/puzzles?mode=unlimited&range=1400-1600&theme=fork");
});

test("puzzlesHref leaves out an unknown theme, range or mode", () => {
	assert.equal(puzzlesHref({ theme: "<x>" }), "/puzzles");
	assert.equal(puzzlesHref({ range: "1400-1500" }), "/puzzles");
	assert.equal(puzzlesHref({ range: "x", theme: "pin" }), "/puzzles?theme=pin");
	assert.equal(puzzlesHref({ mode: "rated" }), "/puzzles");
});

test("the twelve themes keep their order", () => {
	assert.equal(THEMES.length, 12);
	assert.deepEqual(THEMES[0], ["mateIn1", "Mate in 1"]);
	assert.deepEqual(THEMES[11], ["endgame", "Endgame"]);
});

test("the puzzles page takes its theme list from the shared module", () => {
	const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/puzzle/index.js"), "utf8");
	assert.match(source, /require\("\.\/themes\.js"\)/);
	assert.doesNotMatch(source, /const THEMES = \[/);
});
