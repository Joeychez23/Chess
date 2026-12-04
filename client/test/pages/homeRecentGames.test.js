// HOME'S RECENT GAMES: FIVE SHOWN, "All recent games" SHOWS THE REST IN PLACE AND A REDRAW KEEPS THE CHOICE.
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS homeFinishedGames.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t } = require("../../src/js/i18n/index.js"); // ENGLISH IN NODE

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];

function show(count, expanded) {
	const rows = Array.from({ length: count }, () => ({ hidden: false }));
	const recentFoot = { hidden: false }, recentCount = { textContent: "" }, recentToggle = { textContent: "", attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
	new Function("rows", "expanded", "recentFoot", "recentCount", "recentToggle", "RECENT_SHOWN", "t", body("showRecentRows"))(
		rows, expanded, recentFoot, recentCount, recentToggle, 5, t);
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
	const run = new Function("finishedList", "showRecentRows",
		`let recentExpanded = false; (function () {${body("toggleRecentGames")}\n})(); return recentExpanded;`);
	const expanded = run({ children }, (rows, value) => applied.push([rows.length, value]));
	assert.equal(expanded, true);
	assert.deepEqual(applied, [[8, true]]);
	assert.match(source, /recentToggle\.addEventListener\("click", toggleRecentGames\)/);
});

test("the toggle says whether the list is open, for a screen reader", () => {
	assert.equal(show(20, false).recentToggle.attrs["aria-expanded"], "false");
	assert.equal(show(20, true).recentToggle.attrs["aria-expanded"], "true");
});
