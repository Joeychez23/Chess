/*
 *  movelistRig.js  --  chess frontend tests
 *	gameplay/movelist/index.js's panel functions cut from the file & run with stand-ins: one scope of the names they read, so a
 *	rename or a move in that file is fixed here. Each test passes only what differs from these defaults
 *
 */

const { readSrc, runFunctions } = require("./source.js");
const { TWO_COLUMNS } = require("../../src/js/gameplay/layout/boardLeft.js");

const MOVELIST = "js/gameplay/movelist/index.js";

/** A const's number, from movelist/index.js */
function constant(name) {
	const match = readSrc(MOVELIST).match(new RegExp(`^const ${name} = (\\d+);`, "m"));
	if (!match) { throw new Error(`${name} is not in movelist/index.js`); }
	return Number(match[1]);
}

/** The side panel: hidden or shown, no inline style, its classes in the Set panel.classes */
function fakePanel(hidden = false) {
	const classes = new Set();
	return { hidden, style: {}, classes, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) } };
}

/**
 * @description The names setInMenu, placeMoveList & panelOutOfRoom read: a shown panel beside the board on a 1280 x 800 page that isn't /puzzles or
 * /analysis, not in the menu, no peek sheet, no stand-in sheet. findSpot is not here: pass a stand-in, or cut the real one
 * @param  {[object]} over [the names that differ]
 * @return {[object]} name: value
 */
function movelistScope(over = {}) {
	return {
		panel: fakePanel(), game: { cw: 400, ch: 800, evalBarShown: false, refresh: false },
		placedFor: null, placedWidth: null, sheet: false, inMenu: false, hiddenBeforeMenu: true, outOfRoom: false,
		replayBarHeight: () => 0, document: { activeElement: null, body: { classList: { contains: () => false, add() { }, remove() { } } } }, chatInput: {}, scrollToNewest() { },
		peekWanted: () => false, peekSheet: () => ({ setActive() { } }), // NO PEEK SHEET (peekSheet.test.js)
		standInFor: null, leftPlaced: false, relayout() { }, innerWidth: 1280, innerHeight: 800, TWO_COLUMNS,
		...over,
	};
}

/** The named functions built on one movelistScope(over), sharing its state; placedFor() reads the last placement. Also returns the scope */
function loadMovelist(names, over = {}) {
	const scope = movelistScope(over);
	return { ...runFunctions(readSrc(MOVELIST), names, scope, "placedFor: () => placedFor"), scope };
}

/**
 * @description handlePanelKey with the rows open, beside the board (not in the menu) & no peek sheet
 * @param  {[array]} acted [gets "toggle focus" & "collapsed <true|false>"]
 * @param  {[object]} over [the names that differ: inMenu, peekSheet, rowList, itemForKey, saveCollapsed]
 * @return {[function]} handlePanelKey(e)
 */
function panelKey(acted, over = {}) {
	const scope = {
		rowList: { hidden: false, children: [], contains: () => true }, toggleBtn: { focus: () => acted.push("toggle focus") }, typedIn: () => false, inMenu: false,
		MOVE_KEYS: ["ArrowUp", "ArrowDown", "Home", "End"], arrowKey: (e) => e.key, itemForKey: () => null, saveCollapsed: (collapsed) => acted.push(`collapsed ${collapsed}`),
		document: { activeElement: null }, peekSheet: () => ({ isActive: () => false, isOpen: () => false }),
		...over,
	};
	return runFunctions(readSrc(MOVELIST), ["handlePanelKey"], scope).handlePanelKey;
}

/** Escape pressed with no modifier through handle; returns the event, its stopped saying whether it was stopped */
function pressEscape(handle) {
	const e = { key: "Escape", target: {}, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, stopped: false };
	e.stopPropagation = () => { e.stopped = true; };
	e.preventDefault = () => { };
	handle(e);
	return e;
}

module.exports = { MOVELIST, constant, fakePanel, loadMovelist, panelKey, pressEscape };
