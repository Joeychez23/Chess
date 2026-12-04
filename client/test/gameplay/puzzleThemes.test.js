// THE PUZZLE THEMES, SHARED BY /puzzles AND HOME'S PUZZLES BOX, AND THE PAGE A THEME OPENS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { THEMES, puzzlesHref } = require("../../src/js/gameplay/puzzle/themes.js");

test("puzzlesHref opens /puzzles for any theme, or with ?theme= for a known one", () => {
	assert.equal(puzzlesHref(""), "/puzzles");
	assert.equal(puzzlesHref("fork"), "/puzzles?theme=fork");
	assert.equal(puzzlesHref("<x>"), "/puzzles");
});

test("the twelve themes keep their order", () => {
	assert.equal(THEMES.length, 12);
	assert.deepEqual(THEMES[0], ["mateIn1", "Mate in 1"]);
	assert.deepEqual(THEMES[11], ["endgame", "Endgame"]);
});

test("the puzzles page takes its theme list and links from the shared module", () => {
	const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/puzzle/index.js"), "utf8");
	assert.match(source, /require\("\.\/themes\.js"\)/);
	assert.doesNotMatch(source, /const THEMES = \[/);
	assert.match(source, /window\.location\.assign\(puzzlesHref\(themeSelect\.value\)\)/);
});
