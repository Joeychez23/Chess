/*
 *  stepsInPanel.test.js  --  chess frontend tests
 *	The analysis board's steps in the side panel: in the board-on-the-left layout with body.stepsInPanel the step bar (#replayBar) docks
 *	into #panelSteps (gameplay/layout/dock.js) & goes home in every other layout; the analysis & puzzle panels make two columns titled
 *	like a game's; renderBoard (gameplay/layout/index.js) gives the bar's strip back to the board. Plain stand-in nodes, no DOM
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8");

/** A parent that keeps its children in order, like the DOM: adding a node takes it out of its old parent */
function parent(name) {
	const node = { name, children: [] };
	const take = (el) => {
		if (el.parentNode) {
			const old = el.parentNode.children;
			old.splice(old.indexOf(el), 1);
			el.parentNode.relink();
		}
	};
	node.relink = () => node.children.forEach((child, i) => { child.parentNode = node; child.nextSibling = node.children[i + 1] || null; });
	node.append = (el) => { take(el); node.children.push(el); node.relink(); };
	node.insertBefore = (el, ref) => {
		take(el);
		const at = ref ? node.children.indexOf(ref) : -1;
		node.children.splice(at === -1 ? node.children.length : at, 0, el);
		node.relink();
	};
	return node;
}

/** An element with an inline style */
const element = (name) => ({ name, parentNode: null, nextSibling: null, style: { left: "", right: "", top: "", bottom: "" } });

let dockModule, page, slots, classes, bar, after;
beforeEach(() => {
	delete require.cache[require.resolve("../../src/js/gameplay/layout/dock.js")];
	page = parent("body");
	bar = element("replayBar");
	after = element("afterBar");
	[bar, after].forEach((el) => page.append(el));
	slots = { "#panelSteps": parent("panelSteps"), "#panelPeekClocks": parent("peekClocks") };
	classes = new Set();
	globalThis.document = {
		querySelector: (selector) => slots[selector] || null,
		getElementById: (id) => ({ replayBar: bar })[id] || null,
		body: { classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name), remove: (name) => classes.delete(name) } },
	};
	dockModule = require("../../src/js/gameplay/layout/dock.js");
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
	const node = (attrs = {}, extra = {}) => ({
		attrs: { ...attrs }, hidden: false,
		getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; },
		setAttribute(name, value) { this.attrs[name] = String(value); },
		removeAttribute(name) { delete this.attrs[name]; },
		...extra,
	});
	const listClasses = new Set(["twoColumns"]);
	const els = {
		moveList: node({}, { classList: { contains: (name) => listClasses.has(name) } }),
		moveListRows: node({ role: "tabpanel", "aria-labelledby": "moveListToggle" }),
		moveListToggle: node({}, { childNodes: [{ nodeType: 3, textContent: "Moves" }] }),
		chatPane: node({ role: "tabpanel", "aria-labelledby": "chatTab" }),
		chatTab: node({}, { hidden: true, childNodes: [{ nodeType: 3, textContent: "Chat" }] }),
		botAboutTitle: node({}, { textContent: "" }),
		analysisPanel: node({}, { hidden: true }),
		puzzlePanel: node({}, { hidden: true }),
	};
	globalThis.document.getElementById = (id) => els[id] || null;
	return { els, listClasses };
}

test("a shown analysis or puzzle panel makes two columns: the moves get their title & group label, & lose them when it hides", () => {
	for (const panel of ["analysisPanel", "puzzlePanel"]) {
		const { els } = columnsPage();
		classes.add("boardLeft");
		dockModule.syncDock();
		assert.equal(els.moveListRows.getAttribute("role"), "tabpanel", "no second column: the tabs stay");
		els[panel].hidden = false;
		dockModule.syncDock();
		assert.equal(els.moveListRows.getAttribute("data-title"), "Moves");
		assert.equal(els.moveListRows.getAttribute("role"), "group");
		assert.equal(els.moveListRows.getAttribute("aria-label"), "Moves");
		assert.equal(els.moveListRows.getAttribute("aria-labelledby"), null);
		els[panel].hidden = true;
		dockModule.syncDock();
		assert.deepEqual(els.moveListRows.attrs, { role: "tabpanel", "aria-labelledby": "moveListToggle" });
	}
});

test("a shown analysis panel under 500px (no #moveList.twoColumns) keeps one column", () => {
	const { els, listClasses } = columnsPage();
	listClasses.delete("twoColumns");
	els.analysisPanel.hidden = false;
	classes.add("boardLeft");
	dockModule.syncDock();
	assert.equal(els.moveListRows.getAttribute("role"), "tabpanel");
});

/** renderBoard's opening lines up to the usable area, run with stand-ins */
function usableArea({ layout, stepsInPanel, replayBar }) {
	const source = read("js/gameplay/layout/index.js");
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
	return new Function(...Object.keys(scope), `${source.slice(start, source.indexOf("\n", end) + 1)} return { safe, ch };`)(...Object.values(scope));
}

test("renderBoard gives the step bar's strip back to the board in the left layout with body.stepsInPanel", () => {
	assert.deepEqual(usableArea({ layout: "left", stepsInPanel: true, replayBar: 56 }).safe.bottom, 4);
	assert.equal(usableArea({ layout: "left", stepsInPanel: true, replayBar: 56 }).ch, 800 - 57 - 4);
	assert.equal(usableArea({ layout: "left", stepsInPanel: true, replayBar: 0 }).safe.bottom, 4, "no steps yet: nothing to give back");
	assert.equal(usableArea({ layout: "left", stepsInPanel: false, replayBar: 56 }).safe.bottom, 60, "/replay keeps its strip");
	for (const layout of ["sheet", "classic"]) {
		assert.equal(usableArea({ layout, stepsInPanel: true, replayBar: 56 }).safe.bottom, 60, `${layout}: the strip stays`);
	}
});

test("pickMode still counts the strip, so docking the bar can't flip the mode", () => {
	const source = read("js/gameplay/layout/index.js");
	const pick = source.slice(source.indexOf("function pickMode("), source.indexOf("\n}", source.indexOf("function pickMode(")));
	assert.doesNotMatch(pick, /stepsInPanel/);
});

test("the analysis page sets body.stepsInPanel next to body.panelPeek, before the first layout", () => {
	const source = read("js/pages/analysis/index.js");
	const peek = source.indexOf('document.body.classList.add("panelPeek")');
	const steps = source.indexOf('document.body.classList.add("stepsInPanel")');
	assert.notEqual(steps, -1);
	assert.ok(Math.abs(source.slice(0, steps).split("\n").length - source.slice(0, peek).split("\n").length) <= 1, "next to the panelPeek line");
});
