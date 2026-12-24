/*
 *  stepsInPanel.test.js  --  chess frontend tests
 *	The analysis board's steps in the side panel: in the board-on-the-left layout with body.stepsInPanel the step bar (#replayBar) docks
 *	into #panelSteps (gameplay/layout/dock.js) & goes home in every other layout; the analysis & puzzle panels make two columns titled
 *	like a game's; renderBoard (gameplay/layout/index.js) gives the bar's strip back to the board. Plain stand-in nodes, no DOM
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, cutFunction, functionSource, strictFunction } = require("../helpers/source.js");
const { panelKey } = require("../helpers/movelistRig.js");
const { parent, element, attrNode, freshDock } = require("../helpers/fakeTree.js");

let dockModule, page, slots, classes, bar, after;
beforeEach(() => {
	page = parent("body");
	bar = element("replayBar");
	after = element("afterBar");
	[bar, after].forEach((el) => page.append(el));
	slots = { "#panelSteps": parent("panelSteps"), "#panelPeekClocks": parent("peekClocks") };
	({ dock: dockModule, classes } = freshDock({ slots, byId: { replayBar: bar } }));
});

test("the step bar docks into the panel's steps slot in the left layout with body.stepsInPanel", () => {
	classes.add("boardLeft").add("stepsInPanel");
	dockModule.syncDock();
	assert.equal(bar.parentNode, slots["#panelSteps"]);
	dockModule.syncDock();
	assert.deepEqual(slots["#panelSteps"].children.map((el) => el.name), ["replayBar"], "a second sync changes nothing");
});

test("without body.stepsInPanel the step bar stays under the board", () => {
	classes.add("boardLeft");
	dockModule.syncDock();
	assert.equal(bar.parentNode, page);
	assert.equal(slots["#panelSteps"].children.length, 0);
});

test("the sheet layout never docks the step bar, & crossing from the side panel to the sheet sends it home", () => {
	classes.add("boardLeft").add("boardSheet").add("stepsInPanel");
	dockModule.syncDock();
	assert.equal(bar.parentNode, page, "the sheet: under the board");
	classes.delete("boardSheet"); // WIDENED: THE SIDE PANEL
	dockModule.syncDock();
	assert.equal(bar.parentNode, slots["#panelSteps"]);
	classes.add("boardSheet"); // NARROWED: THE SHEET
	dockModule.syncDock();
	assert.deepEqual(page.children.map((el) => el.name), ["replayBar", "afterBar"], "home, in its old place");
	assert.equal(slots["#panelSteps"].children.length, 0);
	assert.equal(slots["#panelPeekClocks"].children.length, 0);
	dockModule.syncDock();
	assert.equal(bar.parentNode, page, "and it stays home");
});

test("the step bar goes home when the layout ends or body.stepsInPanel goes", () => {
	classes.add("boardLeft").add("stepsInPanel");
	dockModule.syncDock();
	classes.delete("boardLeft"); // THE CLASSIC LAYOUT, OR 3D
	dockModule.syncDock();
	assert.deepEqual(page.children.map((el) => el.name), ["replayBar", "afterBar"]);
	classes.add("boardLeft");
	dockModule.syncDock();
	assert.equal(bar.parentNode, slots["#panelSteps"]);
	classes.delete("stepsInPanel");
	dockModule.syncDock();
	assert.deepEqual(page.children.map((el) => el.name), ["replayBar", "afterBar"]);
	dockModule.syncDock();
	assert.equal(bar.parentNode, page, "and it stays home");
});

/** The panel's lists & tabs with attributes, the chat tab hidden & no bot: the analysis & puzzle pages */
function columnsPage() {
	const listClasses = new Set(["twoColumns"]);
	const els = {
		moveList: attrNode({}, { classList: { contains: (name) => listClasses.has(name) } }),
		moveListRows: attrNode({ "aria-labelledby": "moveListToggle" }), // NO CHAT ON /analysis & /puzzles: NO TAB ROLES (movelist/index.js setTabRoles)
		moveListToggle: attrNode({}, { childNodes: [{ nodeType: 3, textContent: "Moves" }] }),
		chatPane: attrNode({ role: "tabpanel", "aria-labelledby": "chatTab" }),
		chatTab: attrNode({}, { hidden: true, childNodes: [{ nodeType: 3, textContent: "Chat" }] }),
		botAboutTitle: attrNode({}, { textContent: "" }),
		analysisPanel: attrNode({}, { hidden: true }),
		puzzlePanel: attrNode({}, { hidden: true }),
	};
	globalThis.document.getElementById = (id) => els[id] || null;
	return { els, listClasses };
}

test("a shown analysis or puzzle panel makes two columns: the moves get their title & group label, & lose them when it hides", () => {
	for (const panel of ["analysisPanel", "puzzlePanel"]) {
		const { els } = columnsPage();
		classes.add("boardLeft");
		dockModule.syncDock();
		assert.equal(els.moveListRows.getAttribute("role"), null, "no second column: the rows stay as they are");
		els[panel].hidden = false;
		dockModule.syncDock();
		assert.equal(els.moveListRows.getAttribute("data-title"), "Moves");
		assert.equal(els.moveListRows.getAttribute("role"), "group");
		assert.equal(els.moveListRows.getAttribute("aria-label"), "Moves");
		assert.equal(els.moveListRows.getAttribute("aria-labelledby"), null);
		els[panel].hidden = true;
		dockModule.syncDock();
		assert.deepEqual(els.moveListRows.attrs, { "aria-labelledby": "moveListToggle" });
	}
});

test("a shown analysis panel under 500px (no #moveList.twoColumns) keeps one column", () => {
	const { els, listClasses } = columnsPage();
	listClasses.delete("twoColumns");
	els.analysisPanel.hidden = false;
	classes.add("boardLeft");
	dockModule.syncDock();
	assert.equal(els.moveListRows.getAttribute("data-title"), null);
	assert.equal(els.moveListRows.getAttribute("role"), null);
});

/** renderBoard's opening lines up to the usable area, run with stand-ins */
function usableArea({ layout, stepsInPanel, replayBar }) {
	const source = readSrc("js/gameplay/layout/index.js");
	const start = source.indexOf("\tconst safe = safeArea();");
	const end = source.indexOf("\tconst ch = game.ch - safe.top - safe.bottom;", start);
	assert.ok(start !== -1 && end > start, "renderBoard reads the safe area, then the usable height");
	const scope = {
		layout,
		game: { cw: 1200, ch: 800 },
		safeArea: () => ({ top: 57, right: 0, bottom: 4 + replayBar, left: 0 }), // THE PROBE COUNTS THE STRIP
		document: { body: { classList: { contains: (name) => name === "stepsInPanel" && stepsInPanel } } },
		getComputedStyle: () => ({ getPropertyValue: (name) => (name === "--replay-bar-height" ? `${replayBar}px` : "") }),
	};
	return strictFunction(...Object.keys(scope), `${source.slice(start, source.indexOf("\n", end) + 1)} return { safe, ch };`)(...Object.values(scope));
}

test("renderBoard gives the step bar's strip back to the board in the left layout with body.stepsInPanel", () => {
	assert.deepEqual(usableArea({ layout: "left", stepsInPanel: true, replayBar: 56 }).safe.bottom, 4);
	assert.equal(usableArea({ layout: "left", stepsInPanel: true, replayBar: 56 }).ch, 800 - 57 - 4);
	assert.equal(usableArea({ layout: "left", stepsInPanel: true, replayBar: 0 }).safe.bottom, 4, "no steps yet: nothing to give back");
	assert.equal(usableArea({ layout: "left", stepsInPanel: false, replayBar: 56 }).safe.bottom, 60, "a page without stepsInPanel (a game, /watch) keeps its strip");
	for (const layout of ["sheet", "classic"]) {
		assert.equal(usableArea({ layout, stepsInPanel: true, replayBar: 56 }).safe.bottom, 60, `${layout}: the strip stays`);
	}
});

test("pickMode still counts the strip, so docking the bar can't flip the mode", () => {
	const source = readSrc("js/gameplay/layout/index.js");
	const pick = functionSource(source, "pickMode");
	assert.doesNotMatch(pick, /stepsInPanel/);
});

test("the analysis page sets body.stepsInPanel next to body.panelPeek, before the first layout", () => {
	const source = readSrc("js/pages/analysis/index.js");
	const peek = source.indexOf('document.body.classList.add("panelPeek")');
	const steps = source.indexOf('document.body.classList.add("stepsInPanel")');
	assert.notEqual(steps, -1);
	assert.ok(Math.abs(source.slice(0, steps).split("\n").length - source.slice(0, peek).split("\n").length) <= 1, "next to the panelPeek line");
});

/** handleReplayKey with the bar docked inside #moveList & focus on one of its keys; returns where it went, or null */
function replayKey(key, focusedInBar) {
	const stepKey = { tagName: "BUTTON" };
	const row = { tagName: "LI" };
	const bar = { contains: (el) => el === stepKey };
	const moveListPanel = { contains: (el) => el === stepKey || el === row }; // THE BAR SITS IN #panelSteps, INSIDE #moveList
	let went = null;
	const handle = strictFunction("document", "replayKeyAction", "arrowKey", "game", "moveListPanel", "bar", "monitorState3D", "at", "positions", "go",
		`return ${cutFunction(readSrc("js/gameplay/replay/index.js"), "handleReplayKey")}`)(
		{ activeElement: focusedInBar ? stepKey : row }, require("../../src/js/gameplay/replay/keys.js").replayKeyAction, (e) => e.key,
		{ menuOpen: false }, moveListPanel, bar, () => "idle", () => 3, new Array(10), (to) => { went = to; });
	handle({ key, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault() { }, stopPropagation() { } });
	return went;
}

test("a focused step key in the docked bar still steps: Left & Right step, Home & End go to the first & last position", () => {
	assert.equal(replayKey("ArrowLeft", true), 2);
	assert.equal(replayKey("ArrowRight", true), 4);
	assert.equal(replayKey("Home", true), 0);
	assert.equal(replayKey("End", true), 9);
	assert.equal(replayKey("Home", false), null, "a focused move row keeps its own keys");
});

test("the move list's own keys leave a focused step key in the docked bar alone", () => {
	const acted = [];
	const handle = panelKey(acted, {
		rowList: { hidden: false, children: [], contains: () => false }, itemForKey: () => ({ focus: () => acted.push("row focus") }), saveCollapsed: () => acted.push("collapsed"),
	});
	for (const key of ["Home", "End", "ArrowUp", "Escape"]) {
		const e = { key, target: { closest: (selector) => (selector === "#replayBar" ? {} : null) }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
			preventDefault() { acted.push("prevented"); }, stopPropagation() { acted.push("stopped"); } };
		handle(e);
	}
	assert.deepEqual(acted, []);
});

test("a focused step key keeps the focus when the bar docks & when it goes home", () => {
	const stepKey = { focus: () => { globalThis.document.activeElement = stepKey; } };
	bar.contains = (el) => el === stepKey;
	const blur = (node) => { const append = node.append; node.append = (el) => { globalThis.document.activeElement = "body"; append(el); }; };
	const insert = page.insertBefore;
	page.insertBefore = (el, ref) => { globalThis.document.activeElement = "body"; insert(el, ref); }; // A MOVED NODE LOSES THE FOCUS, LIKE THE DOM
	blur(slots["#panelSteps"]);
	globalThis.document.activeElement = stepKey;
	classes.add("boardLeft").add("stepsInPanel");
	dockModule.syncDock();
	assert.equal(bar.parentNode, slots["#panelSteps"]);
	assert.equal(globalThis.document.activeElement, stepKey, "docked: the key keeps the focus");
	classes.add("boardSheet");
	dockModule.syncDock();
	assert.equal(bar.parentNode, page);
	assert.equal(globalThis.document.activeElement, stepKey, "home: the key keeps the focus");
	globalThis.document.activeElement = "body";
	classes.delete("boardSheet");
	dockModule.syncDock();
	assert.equal(globalThis.document.activeElement, "body", "no focus in the bar: none is given");
});
