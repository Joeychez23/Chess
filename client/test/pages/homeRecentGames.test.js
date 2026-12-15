// HOME'S RECENT GAMES: FIVE SHOWN (MORE WHERE THEY FIT BESIDE PUZZLES), "All recent games" SHOWS THE REST IN PLACE AND A REDRAW KEEPS THE CHOICE.
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeFinishedGames.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody } = require("../helpers/source.js");
const { t } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE

const source = readSrc("js/pages/home/index.js");
const body = (name) => functionBody(source, name);

function show(count, expanded, shown = 5) {
	const rows = Array.from({ length: count }, () => ({ hidden: false }));
	const recentFoot = { hidden: false }, recentCount = { textContent: "" }, recentToggle = { textContent: "", attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
	new Function("rows", "expanded", "shown", "recentFoot", "recentCount", "recentToggle", "RECENT_SHOWN", "t", body("showRecentRows"))(
		rows, expanded, shown, recentFoot, recentCount, recentToggle, 5, t);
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

test("Home shows five and lists the finished games through showRecentRows with the kept choice", () => {
	assert.match(source, /\nconst RECENT_SHOWN = 5;/);
	assert.match(source, /\nlet recentExpanded = false;/);
	assert.match(body("listFinishedGames"), /showRecentRows\(rows, recentExpanded\)/);
});

test("the toggle flips the choice and reapplies it to the listed rows", () => {
	const children = Array.from({ length: 8 }, () => ({ hidden: false })), applied = [];
	const run = new Function("finishedList", "showRecentRows", "fitRecentRows",
		`let recentExpanded = false; (function () {${body("toggleRecentGames")}\n})(); return recentExpanded;`);
	const expanded = run({ children }, (rows, value) => applied.push([rows.length, value]), () => applied.push("fit"));
	assert.equal(expanded, true);
	assert.deepEqual(applied, [[8, true], "fit"], "then the rows are fitted again (collapsing goes back to what fits)");
	assert.match(source, /recentToggle\.addEventListener\("click", toggleRecentGames\)/);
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

/** fitRecentRows on a list `listHeight` tall whose rows' links are `linkHeights` tall: the showRecentRows calls it made */
function fit(listHeight, linkHeights, expanded = false) {
	const children = linkHeights.map((height) => ({ firstElementChild: { getBoundingClientRect: () => ({ height }) } })), calls = [];
	const finishedList = { children, getBoundingClientRect: () => ({ height: listHeight }) };
	new Function("finishedList", "recentExpanded", "RECENT_SHOWN", "showRecentRows", body("fitRecentRows"))(
		finishedList, expanded, 5, (rows, value, shown) => calls.push([rows.length, value, shown]));
	return calls;
}

test("a list taller than its five rows shows as many rows as fit, measured with five showing", () => {
	const rows = Array(20).fill(48); // 49px A ROW WITH ITS RULE
	assert.deepEqual(fit(49 * 7 + 30, rows), [[20, false, undefined], [20, false, 7]], "back to five to measure, then seven");
	assert.deepEqual(fit(49 * 5 - 1, rows), [[20, false, undefined]], "a list only as tall as five rows (a phone, 1150px up) stays at five");
	assert.deepEqual(fit(400, [48, 67, 48, 48, 48, ...Array(15).fill(48)]), [[20, false, undefined]], "the tallest of the five sets the row: 400 / 68 is five");
});

test("nothing is fitted while all the games show, or with five or fewer", () => {
	assert.deepEqual(fit(900, Array(20).fill(48), true), []);
	assert.deepEqual(fit(900, Array(5).fill(48)), []);
});

test("Home fits the rows after listing them and whenever Recent Games changes size", () => {
	assert.match(body("listFinishedGames"), /fitRecentRows\(\);\s*$/);
	assert.match(source, /new ResizeObserver\(\(\) => requestAnimationFrame\(fitRecentRows\)\)\.observe\(document\.getElementById\("finished"\)\)/, "a frame later: fitting inside the observer resizes the box it watches, a ResizeObserver loop error");
});
