/*
 *  movelistInMenu.test.js  --  chess frontend tests
 *	The side panel as the board menu's first tab (gameplay/movelist/index.js setInMenu & panelOutOfRoom): cut from the file &
 *	run with stand-ins, the way chatRules.test.js runs setSheet
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SOURCE = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/movelist/index.js"), "utf8");

/** One function's text, from the file */
function cut(name) {
	const start = SOURCE.search(new RegExp(`^(export )?function ${name}\\(`, "m"));
	assert.notEqual(start, -1, `${name} is in movelist/index.js`);
	return SOURCE.slice(start, SOURCE.indexOf("\n}", start) + 2).replace(/^export /, "");
}

/** setInMenu, placeMoveList & panelOutOfRoom sharing the file's state. spot: what findSpot finds next */
function load() {
	const classes = new Set();
	const panel = { hidden: false, style: {}, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) } };
	const state = { spot: { left: 16, top: 72, width: 200, maxHeight: 300, below: false }, finds: 0 };
	const scope = {
		panel, game: { cw: 400, ch: 800, evalBarShown: false, refresh: false },
		placedFor: null, placedWidth: null, sheet: false, inMenu: false, hiddenBeforeMenu: true, outOfRoom: false,
		replayBarHeight: () => 0, document: { activeElement: null, body: { classList: { contains: () => false, add() { }, remove() { } } } }, chatInput: {},
		findSpot: () => { state.finds++; return state.spot; }, scrollToNewest() { },
		peekWanted: () => false, peekSheet: () => ({ setActive() { } }), // NO PEEK SHEET (peekSheet.test.js)
		standInFor: null, leftPlaced: false, relayout() { }, innerWidth: 1280, innerHeight: 800, // A PAGE THAT ISN'T /puzzles OR /analysis: NO STAND-IN SHEET
	};
	const fns = new Function(...Object.keys(scope), `${cut("setInMenu")} ${cut("placeMoveList")} ${cut("panelOutOfRoom")}
		return { setInMenu, placeMoveList, panelOutOfRoom, placedFor: () => placedFor };`)(...Object.values(scope));
	return { ...fns, panel, state, game: scope.game };
}

test("setInMenu shows a panel that had no room and puts it back hidden", () => {
	const { setInMenu, panel } = load();
	panel.hidden = true;
	setInMenu(true);
	assert.equal(panel.hidden, false);
	assert.ok(panel.classList.contains("inMenu"));
	setInMenu(false);
	assert.equal(panel.hidden, true);
	assert.ok(!panel.classList.contains("inMenu"));
});

test("placing the panel is skipped while it is in the menu", () => {
	const { setInMenu, placeMoveList, panel, state, game } = load();
	setInMenu(true);
	game.cw = 500; // A NEW SIZE WOULD PLACE IT AGAIN
	placeMoveList(0, 0, 300);
	assert.equal(state.finds, 0);
	assert.equal(panel.style.left, undefined);
});

test("leaving the menu clears the last placement so the next frame places it again", () => {
	const { setInMenu, placeMoveList, placedFor, state, game } = load();
	placeMoveList(0, 0, 300);
	placeMoveList(0, 0, 300);
	assert.equal(state.finds, 1);
	setInMenu(true);
	setInMenu(false);
	assert.equal(placedFor(), null);
	assert.equal(game.refresh, true);
	placeMoveList(0, 0, 300);
	assert.equal(state.finds, 2);
});

test("panelOutOfRoom is true only after findSpot found no spot", () => {
	const { placeMoveList, panelOutOfRoom, panel, state } = load();
	assert.equal(panelOutOfRoom(), false);
	placeMoveList(0, 0, 300);
	assert.equal(panelOutOfRoom(), false);
	state.spot = null;
	placeMoveList(0, 0, 200);
	assert.equal(panelOutOfRoom(), true);
	assert.equal(panel.hidden, true);
	state.spot = { left: 16, top: 72, width: 200, maxHeight: 300, below: true };
	placeMoveList(0, 0, 100);
	assert.equal(panelOutOfRoom(), false);
});

test("the panel lines up with #gameInfo's left edge", () => {
	const findSpot = cut("findSpot");
	assert.match(findSpot, /const left = gameInfo\.getBoundingClientRect\(\)\.left;/);
	assert.doesNotMatch(findSpot, /statusArea/);
});

/** handlePanelKey with the rows open & the panel in or out of the menu; records what it did */
function panelKey(inMenu) {
	const acted = [];
	const handle = new Function("rowList", "toggleBtn", "typedIn", "inMenu", "MOVE_KEYS", "arrowKey", "itemForKey", "saveCollapsed", "document", "peekSheet",
		`return ${cut("handlePanelKey")}`)(
		{ hidden: false, children: [], contains: () => true }, { focus: () => acted.push("toggle focus") }, () => false, inMenu,
		["ArrowUp", "ArrowDown", "Home", "End"], (e) => e.key, () => null, (collapsed) => acted.push(`collapsed ${collapsed}`), { activeElement: null },
		() => ({ isActive: () => false })); // NO PEEK SHEET (panelPeekKeys.test.js)
	const e = { key: "Escape", target: {}, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, stopped: false };
	e.stopPropagation = () => { e.stopped = true; };
	e.preventDefault = () => { };
	handle(e);
	return { e, acted };
}

test("Escape on a move row reaches the menu while the panel is in it, and collapses the rows beside the board", () => {
	const inside = panelKey(true);
	assert.equal(inside.e.stopped, false); // nav.js's own Escape closes the menu & focuses its button
	assert.deepEqual(inside.acted, []);
	const beside = panelKey(false);
	assert.equal(beside.e.stopped, true);
	assert.deepEqual(beside.acted, ["toggle focus", "collapsed true"]);
});
