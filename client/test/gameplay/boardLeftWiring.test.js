/*
 *  boardLeftWiring.test.js  --  chess frontend tests
 *	The board-on-the-left layout wired into the page: renderBoard (gameplay/layout/index.js) sets body.boardLeft before it reads the safe
 *	area, placeMoveList (gameplay/movelist/index.js) puts the panel in the rect it's given, placeEvalBar (gameplay/analysis/index.js) takes
 *	a left, & css/nav.css leaves the top bar as it is in this layout. Functions are cut from the files & run with stand-ins
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TWO_COLUMNS } = require("../../src/js/gameplay/layout/boardLeft.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");

/** One function's text, from a file's source */
function cut(source, name) {
	const start = source.search(new RegExp(`^(export )?function ${name}\\(`, "m"));
	assert.notEqual(start, -1, `${name} is in the file`);
	return source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
}

test("renderBoard picks the mode from the usable area before it reads the safe area it draws in", () => {
	const body = cut(read("js/gameplay/layout/index.js"), "renderBoard");
	const pick = body.search(/const layout = pickMode\(renderer\.currentView\(\) == renderer\.VIEWS\.THREE_D\)/);
	assert.notEqual(pick, -1, "renderBoard picks the mode");
	assert.doesNotMatch(body, /wantsBoardLeft\(game\.cw/, "not from the window's size");
	assert.ok(pick < body.indexOf("safeArea()"), "the classes are set before safeArea() runs");
	assert.match(body, /boardLeftRects\(safe\.left, safe\.top, cw, ch\)/);
	assert.match(body, /sheetBoard\(safe\.left, safe\.top, cw, ch \+ PEEK\)/, "the sheet board gets the area with the peek's room");
});

test("in sheet mode renderBoard gives the panel no rect & the eval bar no left of its own", () => {
	const body = cut(read("js/gameplay/layout/index.js"), "renderBoard");
	assert.match(body, /placeEvalBar\(xBoardStart, yBoardStart, boardHeight, rects\?\.evalLeft\)/, "no rects in sheet mode: no left override");
	assert.match(body, /placeMoveList\(xBoardStart \+ boardWidth, yBoardStart, boardHeight, rects\?\.panel\)/, "no rect: the peek path");
});

/** pickMode with stand-ins: the body's classes, its style & the safe area */
function loadPick({ panelPeek = true, peek = 0, replayBar = 0 } = {}) {
	const bodyClasses = new Set(panelPeek ? ["panelPeek"] : []);
	const calls = { safeArea: 0, boardMode: [] };
	const page = { cw: 700, ch: 739, top: 57, bottom: 0, peek, replayBar };
	const scope = {
		game: { get cw() { return page.cw; }, get ch() { return page.ch; } }, // renderBoard SETS THEM FROM THE WINDOW FIRST
		modeFor: null, mode: "classic",
		document: { body: { classList: { contains: (n) => bodyClasses.has(n), add: (n) => bodyClasses.add(n), remove: (n) => bodyClasses.delete(n), toggle: (n, on) => (on ? bodyClasses.add(n) : bodyClasses.delete(n)) } } },
		getComputedStyle: () => ({ getPropertyValue: (name) => ({ "--panel-peek": `${page.peek}px`, "--replay-bar-height": `${page.replayBar}px` })[name] }),
		safeArea: () => { calls.safeArea++; return { top: page.top, right: 0, bottom: page.bottom + page.peek + page.replayBar, left: 0 }; },
		boardMode: (...args) => { calls.boardMode.push(args); return require("../../src/js/gameplay/layout/boardLeft.js").boardMode(...args); },
	};
	const pickMode = new Function(...Object.keys(scope), `${cut(read("js/gameplay/layout/index.js"), "pickMode")} return pickMode;`)(...Object.values(scope));
	return { pickMode, bodyClasses, calls, page };
}

test("pickMode sets one class per mode, peekFallback with boardSheet, from the area without the peek's room", () => {
	const { pickMode, bodyClasses, calls, page } = loadPick({ peek: 96 }); // A FALLBACK SHEET WAS UP: ITS ROOM IS ADDED BACK
	assert.equal(pickMode(false), "sheet");
	assert.deepEqual(calls.boardMode[0], [700, 682, false, true]);
	assert.ok(bodyClasses.has("boardSheet") && bodyClasses.has("peekFallback") && bodyClasses.has("boardLeft"), "the sheet layout is docked too: boardLeft stays on, boardSheet marks it");
	page.cw = 1440; page.ch = 739;
	assert.equal(pickMode(false), "left");
	assert.ok(bodyClasses.has("boardLeft") && !bodyClasses.has("boardSheet") && !bodyClasses.has("peekFallback"), "leaving sheet mode removes the fallback");
	page.peek = 0;
	assert.equal(pickMode(true), "classic");
	assert.ok(!bodyClasses.has("boardLeft") && !bodyClasses.has("boardSheet"));
});

test("pickMode leaves a classic layout's own peekFallback alone", () => {
	const { pickMode, bodyClasses, page } = loadPick({ peek: 96 });
	page.cw = 400; page.ch = 400; // A PHONE-WIDE PAGE: CLASSIC, ITS placeMoveList FOUND NO ROOM
	bodyClasses.add("peekFallback");
	assert.equal(pickMode(false), "classic");
	assert.ok(bodyClasses.has("peekFallback"));
	page.cw = 1440;
	pickMode(false); // TO "left": placeMoveList's rect path clears a leftover
	assert.ok(bodyClasses.has("peekFallback"));
});

test("pickMode does the work only when the window size, the view or the replay bar changed", () => {
	const { pickMode, calls, page } = loadPick();
	pickMode(false); pickMode(false); pickMode(false);
	assert.equal(calls.boardMode.length, 1);
	assert.equal(calls.safeArea, 1);
	pickMode(true);
	assert.equal(calls.boardMode.length, 2, "the view");
	page.replayBar = 64; pickMode(true);
	assert.equal(calls.boardMode.length, 3, "the replay bar");
	page.ch = 600; pickMode(true);
	assert.equal(calls.boardMode.length, 4, "the window size");
});

test("pickMode: /replay has no sheet, a narrow landscape window keeps the side panel", () => {
	const { pickMode, bodyClasses } = loadPick({ panelPeek: false });
	assert.equal(pickMode(false), "left");
	assert.ok(!bodyClasses.has("peekFallback"));
});

/** placeMoveList with stand-ins: the panel & the body's classes */
function load(overrides = {}) {
	const classes = new Set();
	const bodyClasses = new Set();
	const panel = { hidden: true, style: {}, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) } };
	const calls = { findSpot: 0, peekWanted: 0, relayout: 0 };
	const scope = {
		panel, game: { cw: 1440, ch: 739, evalBarShown: false },
		placedFor: null, placedWidth: null, sheet: false, inMenu: false, outOfRoom: true, standInFor: null, leftPlaced: false, innerWidth: 1440, innerHeight: 739,
		replayBarHeight: () => 0, chatInput: {}, scrollToNewest() { }, relayout() { calls.relayout++; }, TWO_COLUMNS,
		document: { activeElement: null, body: { classList: { contains: (n) => bodyClasses.has(n), add: (n) => bodyClasses.add(n), remove: (n) => bodyClasses.delete(n) } } },
		peekWanted: () => { calls.peekWanted++; return true; }, peekSheet: () => ({ setActive() { } }),
		findSpot: () => { calls.findSpot++; return null; },
		...overrides,
	};
	const placeMoveList = new Function(...Object.keys(scope), `${cut(read("js/gameplay/movelist/index.js"), "placeMoveList")} return placeMoveList;`)(...Object.values(scope));
	bodyClasses.add("panelPeek"); // A PAGE WITH A PEEK SHEET: THE RECT STILL WINS
	return { placeMoveList, panel, classes, bodyClasses, calls };
}

test("with a rect the panel takes it: height & two columns, no peek or fallback", () => {
	const { placeMoveList, panel, classes, bodyClasses, calls } = load();
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 715 });
	assert.equal(panel.style.left, "909.89px");
	assert.equal(panel.style.top, "12px");
	assert.equal(panel.style.width, "518.11px");
	assert.equal(panel.style.height, "715px");
	assert.ok(!panel.style.maxHeight, "height, not maxHeight");
	assert.equal(panel.hidden, false);
	assert.ok(classes.has("twoColumns"));
	assert.ok(!bodyClasses.has("peekFallback"));
	assert.deepEqual(calls, { findSpot: 0, peekWanted: 0, relayout: 0 });
	placeMoveList(886, 12, 715, { left: 785, top: 12, width: 308, height: 676 }); // A NEW RECT IS A NEW CACHE KEY
	assert.equal(panel.style.width, "308px");
	assert.ok(!classes.has("twoColumns"), "one column under 500px");
});

test("without a rect it drops two columns & the height", () => {
	const { placeMoveList, panel, classes } = load();
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 715 });
	placeMoveList(886, 12, 715);
	assert.ok(!classes.has("twoColumns"));
	assert.equal(panel.style.height, "");
});

test("leaving the layout drops two columns even when a peek sheet's drag cleared the height", () => {
	const { placeMoveList, panel, classes } = load();
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 715 });
	panel.style.height = ""; // A DRAG THAT WAS LIVE WHEN THE PHONE TURNED ENDS ON ITS pointerup (peekSheet.js)
	placeMoveList(886, 12, 715);
	assert.ok(!classes.has("twoColumns"));
});

test("with a rect a leftover peek fallback (3D at the same window size) is cleared & the board sized again", () => {
	const { placeMoveList, bodyClasses, calls } = load({ standInFor: "1440,739" });
	bodyClasses.add("peekFallback");
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 715 });
	assert.ok(!bodyClasses.has("peekFallback"), "its --panel-peek no longer shrinks the safe area");
	assert.equal(calls.relayout, 1);
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 600 });
	assert.equal(calls.relayout, 1, "cleared once");
});

test("placeEvalBar takes a left over the computed one", () => {
	const evalBar = { style: {}, classList: { toggle() { } } };
	const placeEvalBar = new Function("evalBar", "game", "EVAL_BAR_ROOM", "barPlacedFor", `${cut(read("js/gameplay/analysis/index.js"), "placeEvalBar")} return placeEvalBar;`)(evalBar, { viewColor: "w" }, 20, null);
	placeEvalBar(100, 12, 715);
	assert.equal(evalBar.style.left, "80px");
	placeEvalBar(100, 12, 715, 891.89);
	assert.equal(evalBar.style.left, "891.89px");
});

test("nav.css leaves the top bar to show in this layout: no rule names boardLeft", () => {
	assert.doesNotMatch(read("css/nav.css"), /boardLeft/);
});

test("the panel tells the chat when it shows in two columns", () => {
	const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/movelist/index.js"), "utf8");
	const body = source.slice(source.indexOf("export function chatOnScreen"), source.indexOf("}", source.indexOf("return chatShowing")));
	assert.match(body, /twoColumns: panel\.classList\.contains\("twoColumns"\)/);
	assert.match(body, /chatTab: !chatTab\.hidden/);
});

test("in sheet mode placeMoveList takes the peek path, leaves peekFallback to the layout & never lays out again", () => {
	const { placeMoveList, panel, bodyClasses, calls } = load({ standInFor: "600,400" }); // A FALLBACK LEFT FROM A CLASSIC WINDOW SIZE
	bodyClasses.add("boardSheet"); bodyClasses.add("peekFallback");
	placeMoveList(602, 86, 413);
	placeMoveList(602, 86, 413);
	assert.ok(bodyClasses.has("peekFallback"));
	assert.equal(calls.relayout, 0);
	assert.equal(calls.findSpot, 0, "the peek path");
	assert.equal(panel.hidden, false);
});

test("in sheet mode with no peek wanted the no-room branch does not add the fallback or lay out again", () => {
	const { placeMoveList, bodyClasses, calls } = load({ peekWanted: () => false });
	bodyClasses.add("boardSheet");
	placeMoveList(602, 86, 413);
	assert.ok(!bodyClasses.has("peekFallback"));
	assert.equal(calls.relayout, 0);
});

test("leaving sheet mode closes the sheet: placeMoveList's setActive gets false with a rect", () => {
	const active = [];
	const { placeMoveList } = load({ peekSheet: () => ({ setActive(on) { active.push(on); } }) });
	placeMoveList(602, 86, 413);
	placeMoveList(886, 12, 715, { left: 909.89, top: 12, width: 518.11, height: 715 });
	assert.deepEqual(active, [true, false]);
});
