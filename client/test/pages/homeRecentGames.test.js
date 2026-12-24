// HOME'S RECENT GAMES: FIVE SHOWN (MORE WHERE THEY FIT BESIDE PUZZLES), "All recent games" SHOWS THE REST IN PLACE AND A REDRAW KEEPS THE CHOICE.
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeFinishedGames.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody, strictFunction } = require("../helpers/source.js");
const { t } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE

const source = readSrc("js/pages/home/index.js");
const body = (name) => functionBody(source, name);

/** showRecentRows on `count` rows: `shown` of them while collapsed, all of them while `expanded` */
function show(count, expanded, shown = 5) {
	const rows = Array.from({ length: count }, () => ({ hidden: false }));
	const recentFoot = { hidden: false }, recentCount = { textContent: "" }, recentToggle = { textContent: "", attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
	strictFunction("rows", "shown", "recentExpanded", "recentFoot", "recentCount", "recentToggle", "t", body("showRecentRows"))(
		rows, shown, expanded, recentFoot, recentCount, recentToggle, t);
	return { hiddenRows: rows.filter((row) => row.hidden).length, firstHidden: rows.findIndex((row) => row.hidden), recentFoot, recentCount, recentToggle };
}

test("five or fewer recent games: all shown, no foot", () => {
	for (const count of [0, 3, 5]) {
		const shown = show(count, false);
		assert.equal(shown.hiddenRows, 0, `${count} rows`);
		assert.equal(shown.recentFoot.hidden, true, `${count} rows`);
	}
});

test("twenty recent games collapsed: rows 6 to 20 hidden, 5 of 20, All recent games", () => {
	const shown = show(20, false);
	assert.equal(shown.hiddenRows, 15);
	assert.equal(shown.firstHidden, 5);
	assert.equal(shown.recentFoot.hidden, false);
	assert.equal(shown.recentCount.textContent, "5 of 20");
	assert.equal(shown.recentToggle.textContent, "All recent games");
});

test("twenty recent games expanded: none hidden, 20 of 20, Fewer recent games", () => {
	const shown = show(20, true);
	assert.equal(shown.hiddenRows, 0);
	assert.equal(shown.recentFoot.hidden, false);
	assert.equal(shown.recentCount.textContent, "20 of 20");
	assert.equal(shown.recentToggle.textContent, "Fewer recent games");
});

test("the toggle says whether the list is open, for a screen reader", () => {
	assert.equal(show(20, false).recentToggle.attrs["aria-expanded"], "false");
	assert.equal(show(20, true).recentToggle.attrs["aria-expanded"], "true");
});

test("seven shown of twenty: rows 8 to 20 hidden, 7 of 20; seven shown of seven: no foot", () => {
	const shown = show(20, false, 7);
	assert.equal(shown.firstHidden, 7);
	assert.equal(shown.recentCount.textContent, "7 of 20");
	assert.equal(show(7, false, 7).recentFoot.hidden, true);
});

/** fitRecentRows on a list `listHeight` tall whose rows' links are `linkHeights` tall: the showRecentRows calls it made & how many boxes it measured */
function fit(listHeight, linkHeights, expanded = false) {
	const out = { calls: [], measured: 0 };
	const box = (height) => ({ getBoundingClientRect: () => { out.measured++; return { height }; } });
	const finishedList = { children: linkHeights.map((height) => ({ firstElementChild: box(height) })), ...box(listHeight) };
	strictFunction("finishedList", "recentExpanded", "RECENT_SHOWN", "showRecentRows", body("fitRecentRows"))(
		finishedList, expanded, 5, (rows, shown) => out.calls.push([rows.length, shown]));
	return out;
}

test("a list taller than its five rows shows as many rows as fit, measured with five showing", () => {
	const rows = Array(20).fill(48); // 49px A ROW WITH ITS RULE
	assert.deepEqual(fit(49 * 7 + 30, rows).calls, [[20, 5], [20, 7]], "five to measure, then seven");
	assert.deepEqual(fit(49 * 5 - 1, rows).calls, [[20, 5]], "a list only as tall as five rows (a phone, 1150px up) stays at five");
	assert.deepEqual(fit(400, [48, 67, 48, 48, 48, ...Array(15).fill(48)]).calls, [[20, 5]], "the tallest of the five sets the row: 400 / 68 is five");
});

test("all the games showing, or five or fewer: shown as they are, nothing measured", () => {
	assert.deepEqual(fit(900, Array(20).fill(48), true), { calls: [[20, 5]], measured: 0 });
	assert.deepEqual(fit(900, Array(5).fill(48)), { calls: [[5, 5]], measured: 0 });
});

test("the toggle flips the choice, then shows the rows again (collapsing goes back to what fits)", () => {
	const seen = [];
	const run = strictFunction("seen", `let recentExpanded = false; const fitRecentRows = () => seen.push(recentExpanded); (function () {${body("toggleRecentGames")}\n})(); return recentExpanded;`);
	assert.equal(run(seen), true);
	assert.deepEqual(seen, [true], "shown once, with the flipped choice");
	assert.match(source, /recentToggle\.addEventListener\("click", toggleRecentGames\)/);
});

test("Home shows five, keeps the choice over a redraw, and shows the rows after listing them & whenever Recent Games changes size", () => {
	assert.match(source, /\nconst RECENT_SHOWN = 5;/);
	assert.match(source, /\nlet recentExpanded = false;/);
	assert.match(body("listFinishedGames"), /fitRecentRows\(\);[^\n]*\s*$/, "last: the rows are measured as the box lays them out");
	assert.match(source, /new ResizeObserver\(\(\) => requestAnimationFrame\(fitRecentRows\)\)\.observe\(document\.getElementById\("finished"\)\)/, "a frame later: showing rows inside the observer resizes the box it watches, a ResizeObserver loop error");
});
