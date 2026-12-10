/*
 *  panelPlacement.test.js  --  chess frontend tests
 *	The side panel's room & head (gameplay/movelist/index.js): MIN_WIDTH is 260, under it the panel has no spot & goes into the
 *	menu (menu/tabs.js); leaving the menu after a resize places it again at the new width; showOpening mirrors into #panelOpening;
 *	setPanelTitle names the panel; boardBeside moves the board left from 1000px wide so the panel keeps its column on the right. The functions are cut from the file & run with stand-ins, like movelistInMenu.test.js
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

/** A const's value, from the file */
function constant(name) {
	const match = SOURCE.match(new RegExp(`^const ${name} = (\\d+);`, "m"));
	assert.ok(match, `${name} is in movelist/index.js`);
	return Number(match[1]);
}

const LEFT = 16; // #gameInfo's left edge
const GAP = constant("GAP");

/** The board's right edge that leaves a side spot this wide on a page cw wide */
function boardEndFor(width, cw = 1000) {
	return cw - LEFT - GAP - width;
}

/** setInMenu, placeMoveList, panelOutOfRoom & the real findSpot sharing the file's state. No room below the board */
function load(over = {}) {
	const classes = new Set();
	const panel = { hidden: false, style: {}, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) } };
	const scope = {
		panel, game: { cw: 1000, ch: 600, evalBarShown: false, refresh: false, yPieceOffset: 0, yBoardOff: 0, tileHeight: 60, widthGreater: true, portraitBoard: false },
		placedFor: null, placedWidth: null, sheet: false, inMenu: false, hiddenBeforeMenu: true, outOfRoom: false,
		replayBarHeight: () => 0, document: { activeElement: null, body: { classList: { contains: () => false, add() { }, remove() { } } } }, chatInput: {}, scrollToNewest() { },
		peekWanted: () => false, peekSheet: () => ({ setActive() { } }), // NO PEEK SHEET (peekSheet.test.js)
		standInFor: null, leftPlaced: false, relayout() { }, innerWidth: 1280, innerHeight: 800, // A PAGE THAT ISN'T /puzzles OR /analysis: NO STAND-IN SHEET
		gameInfo: { getBoundingClientRect: () => ({ left: LEFT, right: LEFT, top: 600 }) },
		opponentDisplay: { hidden: true }, botDisplay: { hidden: true }, openingDisplay: { hidden: true },
		barInsets: () => ({ top: 0, bottom: 0, safeBottom: 0 }), // NO BAR (3D, OR A PAGE WITHOUT ONE)
		trayNudge: () => 0, EVAL_BAR_ROOM: 0, GAP, STATUS_HEIGHT: constant("STATUS_HEIGHT"), MIN_WIDTH: constant("MIN_WIDTH"), MIN_HEIGHT: constant("MIN_HEIGHT"),
		...over,
	};
	const fns = new Function(...Object.keys(scope), `${cut("setInMenu")} ${cut("placeMoveList")} ${cut("panelOutOfRoom")} ${cut("findSpot")}
		return { setInMenu, placeMoveList, panelOutOfRoom, findSpot };`)(...Object.values(scope));
	return { ...fns, panel, game: scope.game };
}

test("MIN_WIDTH is 260", () => {
	assert.equal(constant("MIN_WIDTH"), 260);
});

test("MIN_HEIGHT is 140: the head, the Moves label and a row", () => {
	assert.equal(constant("MIN_HEIGHT"), 140);
});

test("findSpot finds no spot for a 139px tall side and the side spot for 140px", () => {
	const { findSpot } = load();
	const top = constant("STATUS_HEIGHT"); // THE SIDE STARTS UNDER THE MESSAGE AREA, THE BOARD AT 0
	assert.equal(findSpot(boardEndFor(300), 0, top + 139), null);
	assert.equal(findSpot(boardEndFor(300), 0, top + 140).maxHeight, 140);
});

test("with the board pages' bars the side panel starts under the message area below the top bar and stops above the tab bar", () => {
	const top = constant("STATUS_HEIGHT");
	const bars = { top: 56, bottom: 57, safeBottom: 34 }; // AN iPHONE'S HOME INDICATOR UNDER THE TAB BAR
	const { findSpot } = load({ barInsets: () => bars });
	const side = findSpot(boardEndFor(300), 0, 600); // THE BOARD FILLS THE WINDOW'S HEIGHT
	assert.equal(side.top, top + 56);
	assert.equal(side.top + side.maxHeight, 600 - 57 - 34 - GAP, "the tab bar stands on the home indicator's inset");
	const noTabs = load({ barInsets: () => ({ top: 56, bottom: 0, safeBottom: 0 }) }); // 800PX & UP: NO TAB BAR (barInsets GIVES NO INSET THEN), THE PANEL'S FOOT IS AS BEFORE
	const wide = noTabs.findSpot(boardEndFor(300), 0, 600);
	assert.equal(wide.top + wide.maxHeight, 600 - GAP);
	const none = load();
	assert.equal(none.findSpot(boardEndFor(300), 0, 600).top, top, "no bar: as before");
});

test("findSpot doesn't stop above the opening line, which hides while the panel shows: two placements of one window match", () => {
	const gameInfo = { getBoundingClientRect: () => ({ left: LEFT, right: LEFT + 200, top: 500 }) }; // THE OPENING LINE'S TOP
	const { findSpot } = load({ gameInfo, openingDisplay: { hidden: false } });
	assert.equal(findSpot(boardEndFor(300), 0, 590).maxHeight, 590 - constant("STATUS_HEIGHT")); // TO THE BOARD'S FOOT, NOT 500 - GAP
});

test("a shown bot keeps the panel GAP above #gameInfo, like \"vs Bob\"", () => {
	const gameInfo = { getBoundingClientRect: () => ({ left: LEFT, right: LEFT + 320, top: 500 }) }; // THE BOT'S ROW'S TOP
	const bot = load({ gameInfo, botDisplay: { hidden: false } }).findSpot(boardEndFor(300), 0, 590);
	const vsBob = load({ gameInfo, opponentDisplay: { hidden: false } }).findSpot(boardEndFor(300), 0, 590);
	assert.equal(bot.top + bot.maxHeight, 500 - GAP);
	assert.deepEqual(bot, vsBob);
});

test("on a phone a shown bot keeps the panel under the board GAP above #gameInfo, like \"vs Bob\"", () => {
	const phone = () => ({ cw: 390, ch: 900, evalBarShown: false, refresh: false, yPieceOffset: 0, yBoardOff: 0, tileHeight: 40, widthGreater: false, portraitBoard: true });
	const gameInfo = { getBoundingClientRect: () => ({ left: LEFT, right: LEFT + 320, top: 800 }) };
	const bot = load({ game: phone(), gameInfo, botDisplay: { hidden: false } }).findSpot(boardEndFor(0), 40, 320);
	const vsBob = load({ game: phone(), gameInfo, opponentDisplay: { hidden: false } }).findSpot(boardEndFor(0), 40, 320);
	assert.equal(bot.below, true);
	assert.equal(bot.top + bot.maxHeight, 800 - GAP);
	assert.deepEqual(bot, vsBob);
});

test("a hidden bot leaves the panel its whole side", () => {
	const gameInfo = { getBoundingClientRect: () => ({ left: LEFT, right: LEFT + 320, top: 500 }) };
	const { findSpot } = load({ gameInfo, botDisplay: { hidden: true } });
	assert.equal(findSpot(boardEndFor(300), 0, 590).maxHeight, 590 - constant("STATUS_HEIGHT")); // TO THE BOARD'S FOOT, NOT 500 - GAP
});

test("#botDisplay is looked up at load and #gameInfo's size changes place the panel again: the bot shows after its fetch", () => {
	assert.match(SOURCE, /^const botDisplay = document\.getElementById\("botDisplay"\);/m);
	assert.match(SOURCE, /new ResizeObserver\(function \(\) \{ placedFor = null; game\.refresh = true; \}\)\.observe\(gameInfo\);/);
});

test("findSpot finds no spot for a 259px side and the side spot for 260px", () => {
	const { findSpot } = load();
	assert.equal(findSpot(boardEndFor(259), 0, 480), null);
	const spot = findSpot(boardEndFor(260), 0, 480);
	assert.equal(spot.below, false);
	assert.equal(spot.width, 260);
	assert.equal(spot.left, 1000 - LEFT - 260, "on the right, #gameInfo's margin from the page's edge");
});

test("a 259px side hides the panel and marks it out of room", () => {
	const { placeMoveList, panelOutOfRoom, panel } = load();
	placeMoveList(boardEndFor(259), 0, 480);
	assert.equal(panel.hidden, true);
	assert.equal(panelOutOfRoom(), true);
});

test("a resize to a 400px side while in the menu places the panel at 400px when the menu closes", () => {
	const { setInMenu, placeMoveList, panelOutOfRoom, panel, game } = load();
	placeMoveList(boardEndFor(259), 0, 480); // NO ROOM: THE MENU OPENS AS TABS
	assert.equal(panel.hidden, true);
	setInMenu(true);
	assert.equal(panel.hidden, false);
	game.cw = 1200; // THE WINDOW WIDENS WHILE THE MENU IS OPEN
	placeMoveList(boardEndFor(400, 1200), 0, 480); // SKIPPED IN THE MENU
	assert.equal(panel.style.width, undefined);
	setInMenu(false);
	assert.equal(panel.hidden, true); // AS IT WAS, UNTIL THE NEXT FRAME
	placeMoveList(boardEndFor(400, 1200), 0, 480);
	assert.equal(panel.hidden, false);
	assert.equal(panelOutOfRoom(), false);
	assert.equal(panel.style.width, "400px");
});

test("a resize under 260px while in the menu keeps the panel hidden when the menu closes", () => {
	const { setInMenu, placeMoveList, panelOutOfRoom, panel, game } = load();
	game.cw = 1200;
	placeMoveList(boardEndFor(400, 1200), 0, 480); // ROOM BESIDE THE BOARD
	setInMenu(true);
	game.cw = 1000; // THE WINDOW NARROWS WHILE THE MENU IS OPEN
	setInMenu(false);
	assert.equal(panel.hidden, false); // AS IT WAS, UNTIL THE NEXT FRAME
	placeMoveList(boardEndFor(259), 0, 480);
	assert.equal(panel.hidden, true);
	assert.equal(panelOutOfRoom(), true);
});

/** A stand-in element with text & hidden */
function el(hidden = true) {
	return { textContent: "", hidden };
}

test("showOpening mirrors the opening into #panelOpening and hides it with none", () => {
	const panelOpening = el();
	const showOpening = new Function("openingDisplay", "panelOpening", "game", "opening", "placedFor", `${cut("showOpening")} return showOpening;`)(
		el(), panelOpening, { refresh: false }, null, null);
	showOpening({ eco: "B90", name: "Sicilian Defense" });
	assert.equal(panelOpening.textContent, "B90 Sicilian Defense");
	assert.equal(panelOpening.hidden, false);
	showOpening(null);
	assert.equal(panelOpening.textContent, "");
	assert.equal(panelOpening.hidden, true);
});

test("showOpening works on a page with no #panelOpening", () => {
	const openingDisplay = el();
	const showOpening = new Function("openingDisplay", "panelOpening", "game", "opening", "placedFor", `${cut("showOpening")} return showOpening;`)(
		openingDisplay, null, { refresh: false }, null, null);
	assert.doesNotThrow(() => showOpening({ eco: "C20", name: "King's Pawn Game" }));
	assert.equal(openingDisplay.textContent, "C20 King's Pawn Game");
});

test("setPanelTitle names the panel and shows #panelTitle", () => {
	const panelTitle = el();
	const attributes = {};
	const panel = { setAttribute: function (name, value) { attributes[name] = value; } };
	const setPanelTitle = new Function("panelTitle", "panel", `${cut("setPanelTitle")} return setPanelTitle;`)(panelTitle, panel);
	setPanelTitle("Analysis");
	assert.equal(panelTitle.textContent, "Analysis");
	assert.equal(panelTitle.hidden, false);
	assert.equal(attributes["aria-label"], "Analysis"); // THE REGION IS NAMED BY ITS TITLE
});

test("#panelTitle and #panelOpening are looked up at load like the panel's other parts", () => {
	assert.match(SOURCE, /^const panelTitle = document\.getElementById\("panelTitle"\);/m);
	assert.match(SOURCE, /^const panelOpening = document\.getElementById\("panelOpening"\);/m);
});

/** boardBeside from the file, with the eval bar's room from state/index.js */
function boardBeside(...args) {
	const scope = { EDGE: constant("EDGE"), MIN_WIDTH: constant("MIN_WIDTH"), GAP, KEEP_WIDTH: constant("KEEP_WIDTH"), EVAL_BAR_ROOM: 20, WIDE_TRAY_ROOM: 0.31 };
	return new Function(...Object.keys(scope), `${cut("boardBeside")} return boardBeside;`)(...Object.values(scope))(...args);
}

test("from 1000px wide a board centred too far right moves left, centred beside the panel, keeping its size", () => {
	const { x, width } = boardBeside(0, 1200, 707, false); // 810 TALL: CENTRED IT WOULD LEAVE THE PANEL ABOUT 222PX
	assert.equal(width, 707);
	assert.equal(x, 16 + (1200 - 16 - 284 - 707) / 2);
	const { findSpot } = load({ game: { cw: 1200, ch: 810, evalBarShown: false, yPieceOffset: 0, yBoardOff: 0, tileHeight: 60, widthGreater: true, portraitBoard: false } });
	const spot = findSpot(x + width, 116, 578);
	assert.ok(spot.width >= constant("MIN_WIDTH"), "the panel finds its side spot");
	assert.equal(spot.left, x + width + GAP, "on the board's right");
	assert.equal(spot.left + spot.width, 1200 - LEFT, "#gameInfo's margin on the right too");
});

test("at 1000px the board shrinks to the room beside a 260px panel", () => {
	assert.deepEqual(boardBeside(0, 1000, 707, false), { x: 16, width: 1000 - 16 - 260 - 8 - 16 });
});

test("under 1000px, or with room already, the board stays centred", () => {
	assert.deepEqual(boardBeside(0, 999, 707, false), { x: (999 - 707) / 2, width: 707 });
	assert.deepEqual(boardBeside(0, 1440, 825, false), { x: (1440 - 825) / 2, width: 825 });
});

test("the eval bar on the board's left and a notch move the board's start right", () => {
	assert.deepEqual(boardBeside(0, 1000, 707, true), { x: 16 + 20, width: 1000 - 16 - 260 - 8 - 20 - 16 });
	const notch = boardBeside(47, 1100, 707, false);
	assert.equal(notch.x, 47 + 16 + (1100 - 16 - 284 - 707) / 2);
});

test("a wide screen's trays keep their room on the board's left: the board shrinks to fit both", () => {
	const room = 1105 - 16 - 260 - 8 - 16;
	const { x, width } = boardBeside(0, 1105, 650, false, true);
	assert.equal(width, room / 1.31);
	assert.ok(Math.abs(x - 0.31 * width - 16) < 1e-9, "the trays start at the page's edge");
	assert.ok(Math.abs(x + width - (1105 - 16 - 260 - 8)) < 1e-9, "the board ends where the panel's room starts");
	assert.deepEqual(boardBeside(0, 1600, 650, false, true), { x: (1600 - 650) / 2, width: 650 }, "room for both: centred");
	const withBar = boardBeside(0, 1105, 650, true, true);
	assert.ok(Math.abs(withBar.x - 0.31 * withBar.width - 20 - 16) < 1e-9, "the trays make way for the eval bar, still on the page");
});

test("the eval bar is on the board's left: the side spot starts GAP past the board", () => {
	const { findSpot } = load({ EVAL_BAR_ROOM: 20, game: { cw: 1000, ch: 600, evalBarShown: true, yPieceOffset: 0, yBoardOff: 0, tileHeight: 60, widthGreater: true, portraitBoard: false } });
	assert.equal(findSpot(600, 0, 480).left, 600 + GAP);
});

test("a switch between 2D and 3D places the panel again: the bars come and go without the window changing size", () => {
	assert.match(SOURCE, /document\.addEventListener\("boardview", function \(\) \{ placedFor = null; \}\);/);
});
