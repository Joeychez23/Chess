// HOME'S PUZZLES BOX: DIFFICULTY, LENGTH & THEME, START GAUNTLET, AND UNLIMITED'S LINK. HOME HAS NO HERO PICTURE.
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeFinishedGames.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t, tm } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE
const { puzzlesHref } = require("../../src/js/gameplay/puzzle/themes.js");
const { rangeParam } = require("../../src/js/gameplay/puzzle/gauntlet.js");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const AsyncFunction = (async () => {}).constructor;

// handlePuzzleStart ON STUBS: THE SERVER'S ANSWER IS response
async function start(response, picks = { range: rangeParam(1400), length: "10", theme: "fork" }) {
	const seen = { sent: [], went: [], loading: [], stopped: 0 };
	const note = { textContent: "" };
	const e = { preventDefault() { this.prevented = true; }, submitter: { id: "start" } };
	const run = new AsyncFunction("e", "puzzleRangeSelect", "puzzleLengthSelect", "puzzleThemeSelect", "puzzleNote", "startGauntlet", "CHESS_URL",
		"goToPage", "startLoading", "stopLoading", "readRangeParam", "t", "tm", body("handlePuzzleStart"));
	await run(e, { value: picks.range }, { value: picks.length }, { value: picks.theme }, note,
		async (url, settings) => { seen.sent.push([url, settings]); return response; }, "/api/chess",
		(to) => seen.went.push(to), (btn) => seen.loading.push(btn), () => { seen.stopped++; },
		require("../../src/js/gameplay/puzzle/gauntlet.js").readRangeParam, t, tm);
	assert.equal(e.prevented, true);
	assert.deepEqual(seen.loading, [e.submitter]);
	return { ...seen, note: note.textContent };
}

test("Start gauntlet sends the picks and opens /puzzles on 200 or 409", async () => {
	for (const status of [200, 409]) {
		const seen = await start({ status, message: "A gauntlet is already open" });
		assert.deepEqual(seen.sent, [["/api/chess", { min: 1400, max: 1600, theme: "fork", length: 10 }]]);
		assert.deepEqual(seen.went, ["/puzzles"]);
		assert.equal(seen.note, "");
	}
	const any = await start({ status: 200 }, { range: rangeParam(600), length: "50", theme: "" });
	assert.deepEqual(any.sent[0][1], { min: 600, max: 800, theme: "", length: 50 });
	assert.match(source, /puzzleStartForm\.addEventListener\("submit", handlePuzzleStart\)/);
});

test("a gauntlet that can't start says why in the box's note and stays on Home", async () => {
	const seen = await start({ status: 404, message: "Not enough new puzzles for this range and theme. Try another." });
	assert.deepEqual(seen.went, []);
	assert.equal(seen.stopped, 1);
	assert.equal(seen.note, "Not enough new puzzles for this range and theme. Try another.");
	const crashed = await start({ status: 500, message: "TypeError: x is undefined", serverError: true });
	assert.equal(crashed.note, "The gauntlet couldn't be started. Try again.");
	const offline = await start(undefined);
	assert.deepEqual(offline.went, []);
	assert.equal(offline.note, "The gauntlet couldn't be started. Try again.");
});

test("Unlimited's link follows the selects", () => {
	const link = { href: "" };
	const run = (range, theme) => new Function("puzzleUnlimited", "puzzleRangeSelect", "puzzleThemeSelect", "puzzlesHref", body("showUnlimitedHref"))(
		link, { value: range }, { value: theme }, puzzlesHref);
	run(rangeParam(1800), "pin");
	assert.ok(link.href.endsWith(puzzlesHref({ mode: "unlimited", range: rangeParam(1800), theme: "pin" })), link.href);
	assert.match(link.href, /mode=unlimited/);
	run(rangeParam(1400), "");
	assert.ok(link.href.endsWith(puzzlesHref({ mode: "unlimited", range: rangeParam(1400), theme: "" })), link.href);
	for (const select of ["puzzleRangeSelect", "puzzleThemeSelect"]) {
		assert.match(source, new RegExp(`${select}\\.addEventListener\\("change", showUnlimitedHref\\)`), select);
	}
	assert.ok(source.indexOf("\nshowUnlimitedHref();") > 0, "set once on load, for a form the browser restored");
});

test("the selects are filled from the gauntlet helpers and THEMES before the dropdowns start", () => {
	assert.match(source, /require\("\.\.\/\.\.\/gameplay\/puzzle\/card\.js"\)/);
	const dropdowns = source.indexOf("\nstartDropdowns();");
	for (const fill of ["fillRangeSelect(puzzleRangeSelect, t);", "fillLengthSelect(puzzleLengthSelect);",
		"for (const [name, label] of THEMES) { puzzleThemeSelect.append(new Option(t(label), name)); }"]) {
		const at = source.indexOf(fill);
		assert.ok(at > 0 && at < dropdowns, fill);
	}
	for (const id of ["puzzleStart", "puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited", "puzzleNote"]) {
		assert.match(source, new RegExp(`getElementById\\("${id}"\\)`), id);
	}
});

test("Home no longer shows a puzzle rating or stacks the form by script", () => {
	assert.doesNotMatch(source, /showPuzzleRating|puzzle_rating|PuzzleRating|puzzlesRating|puzzleStack/);
	assert.equal(fs.existsSync(path.join(__dirname, "../../src/js/pages/home/puzzleStack.js")), false);
});

test("Home has no hero picture and loads the layout stylesheet after home.css", () => {
	assert.doesNotMatch(source, /drawStartPicture|heroBoard/);
	const home = source.indexOf('import "../../../css/home.css";');
	assert.ok(home > 0 && home < source.indexOf('import "../../../css/homeLayout.css";'));
});
