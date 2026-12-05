// HOME'S PUZZLES BOX: THE THEME LIST, START, AND THE PUZZLE RATING IN THE HEAD AND THE BOX. HOME HAS NO HERO PICTURE.
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeFinishedGames.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE
const { puzzlesHref } = require("../../src/js/gameplay/puzzle/themes.js");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];

test("Start goes to the picked theme's puzzles page through goToPage", () => {
	for (const [value, href] of [["fork", "/puzzles?theme=fork"], ["", "/puzzles"]]) {
		const went = [], loading = [];
		const e = { preventDefault() { this.prevented = true; }, submitter: { id: "start" } };
		new Function("e", "puzzleThemeSelect", "puzzlesHref", "goToPage", "startLoading", body("handlePuzzleStart"))(
			e, { value }, puzzlesHref, (to) => went.push(to), (btn) => loading.push(btn));
		assert.equal(e.prevented, true);
		assert.deepEqual(went, [href]);
		assert.deepEqual(loading, [e.submitter]);
	}
	assert.match(source, /puzzleStartForm\.addEventListener\("submit", handlePuzzleStart\)/);
});

test("the theme list is filled from THEMES, labels through t(), before the dropdowns start", () => {
	assert.match(source, /require\("\.\.\/\.\.\/gameplay\/puzzle\/themes\.js"\)/);
	const fill = source.indexOf("for (const [name, label] of THEMES) { puzzleThemeSelect.append(new Option(t(label), name)); }");
	assert.ok(fill > 0, "fills #puzzleTheme");
	assert.ok(fill < source.indexOf("\nstartDropdowns();"), "before startDropdowns()");
	assert.match(source, /getElementById\("puzzleTheme"\)/);
	assert.match(source, /getElementById\("puzzleStart"\)/);
});

test("the puzzle rating shows in the head and in the Puzzles box", () => {
	const head = { hidden: true, textContent: "" }, box = { hidden: true, textContent: "" };
	const run = (rating) => new Function("rating", "playerPuzzleRating", "puzzlesRating", "t", body("showPuzzleRating"))(rating, head, box, t);
	run(undefined);
	assert.equal(head.hidden, true);
	assert.equal(box.hidden, true);
	run({ rating: 1480, provisional: true, attempts: 3 });
	assert.equal(head.textContent, "Puzzle rating // 1480?");
	assert.equal(box.textContent, head.textContent);
	assert.equal(head.hidden, false);
	assert.equal(box.hidden, false);
});

test("Home has no hero picture and loads the layout stylesheet after home.css", () => {
	assert.doesNotMatch(source, /drawStartPicture|heroBoard/);
	const home = source.indexOf('import "../../../css/home.css";');
	assert.ok(home > 0 && home < source.indexOf('import "../../../css/homeLayout.css";'));
});
