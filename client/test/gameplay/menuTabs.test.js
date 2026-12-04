/*
 *  menuTabs.test.js  --  chess frontend tests
 *	The board menu's tabs (gameplay/menu/tabs.js): on a phone with no room for the side panel, the menu opens as two tabs, the
 *	panel first & the menu's list second. Run on stand-ins for the elements
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { menuMode, panelTabName, createMenuTabs } = require("../../src/js/gameplay/menu/tabs.js");

let focused = null; // WHAT HAS FOCUS

/** A stand-in for an element: what tabs.js touches */
function element() {
	const listeners = {};
	const classes = new Set();
	const el = {
		hidden: false, textContent: "", tabIndex: 0, dataset: {}, attrs: {},
		setAttribute(name, value) { el.attrs[name] = String(value); },
		hasAttribute(name) { return name in el.attrs; },
		classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) },
		addEventListener(type, listener) { listeners[type] = listener; },
		fire(type, e = {}) { listeners[type]({ preventDefault() { }, stopPropagation() { }, ...e }); },
		focus() { focused = el; },
		contains(target) { return target == el || target?.inside == el; },
		querySelector() { return null; },
		querySelectorAll() { return []; },
	};
	return el;
}

/** The menu's tabs on stand-ins. outOfRoom: the panel had no room, onMonitor: the 3D room shows it */
function setup({ outOfRoom = true, onMonitor = false } = {}) {
	const parts = { menu: element(), tabs: element(), panelTab: element(), listTab: element(), list: element(), panel: element() };
	parts.tabs.hidden = true;
	if (onMonitor) { parts.panel.setAttribute("data-on-monitor", ""); }
	const inMenu = [];
	const menuTabs = createMenuTabs({ ...parts, panelOutOfRoom: () => outOfRoom, setInMenu: (on) => inMenu.push(on), t: (text) => text });
	focused = null;
	return { ...parts, inMenu, menuTabs };
}

test("menuMode: tabs only when the panel had no room and is not on the 3D monitor", () => {
	assert.equal(menuMode({ outOfRoom: true, onMonitor: false }), "tabs");
	assert.equal(menuMode({ outOfRoom: true, onMonitor: true }), "plain");
	assert.equal(menuMode({ outOfRoom: false, onMonitor: false }), "plain");
	assert.equal(menuMode({ outOfRoom: false, onMonitor: true }), "plain");
});

test("panelTabName: Analysis, Puzzle or Moves by the panel shown", () => {
	assert.equal(panelTabName({ analysisShown: true, puzzleShown: false }), "Analysis");
	assert.equal(panelTabName({ analysisShown: false, puzzleShown: true }), "Puzzle");
	assert.equal(panelTabName({ analysisShown: false, puzzleShown: false }), "Moves");
});

test("the first open in tabs mode shows the panel tab and puts the panel in the menu", () => {
	const { menu, tabs, panelTab, listTab, list, inMenu, menuTabs } = setup();
	menuTabs.onOpen(false);
	assert.deepEqual(inMenu, [true]);
	assert.equal(list.hidden, true);
	assert.equal(tabs.hidden, false);
	assert.ok(menu.classList.contains("tabs"));
	assert.equal(menu.dataset.tab, "panel");
	assert.equal(panelTab.attrs["aria-selected"], "true");
	assert.equal(listTab.attrs["aria-selected"], "false");
	assert.equal(panelTab.tabIndex, 0);
	assert.equal(listTab.tabIndex, -1);
	assert.equal(panelTab.textContent, "Moves");
	assert.equal(focused, null); // A MOUSE OPEN LEAVES THE FOCUS
});

test("the panel tab is named for the panel it holds, through t()", () => {
	const parts = { menu: element(), tabs: element(), panelTab: element(), listTab: element(), list: element(), panel: element() };
	const puzzle = { hidden: false };
	parts.panel.querySelector = (selector) => (selector == "#puzzlePanel" ? puzzle : { hidden: true });
	createMenuTabs({ ...parts, panelOutOfRoom: () => true, setInMenu() { }, t: (text) => `es:${text}` }).onOpen(false);
	assert.equal(parts.panelTab.textContent, "es:Puzzle");
});

test("the menu reopens on the tab used last", () => {
	const { menu, listTab, list, inMenu, menuTabs } = setup();
	menuTabs.onOpen(false);
	menuTabs.showTab("list");
	menuTabs.onClose();
	menuTabs.onOpen(false);
	assert.equal(listTab.attrs["aria-selected"], "true");
	assert.equal(menu.dataset.tab, "list");
	assert.equal(list.hidden, false);
	assert.equal(inMenu[inMenu.length - 1], false);
});

test("closing takes the panel out of the menu", () => {
	const { menu, list, inMenu, menuTabs } = setup();
	menuTabs.onOpen(false);
	menuTabs.onClose();
	assert.equal(inMenu[inMenu.length - 1], false);
	assert.ok(!menu.classList.contains("tabs"));
	assert.equal(menu.dataset.tab, undefined);
	assert.equal(list.hidden, false);
});

test("plain mode never touches the panel", () => {
	for (const mode of [{ outOfRoom: false }, { outOfRoom: true, onMonitor: true }]) {
		const { menu, tabs, list, inMenu, menuTabs } = setup(mode);
		list.hidden = true;
		menuTabs.onOpen(true);
		assert.deepEqual(inMenu, []);
		assert.equal(tabs.hidden, true);
		assert.equal(list.hidden, false);
		assert.ok(!menu.classList.contains("tabs"));
		assert.deepEqual(menuTabs.panelItems(), []);
	}
});

test("a keyboard open focuses the selected tab", () => {
	const { panelTab, listTab, menuTabs } = setup();
	menuTabs.onOpen(true);
	assert.equal(focused, panelTab);
	menuTabs.showTab("list");
	menuTabs.onClose();
	menuTabs.onOpen(true);
	assert.equal(focused, listTab);
});

test("Right on the panel tab selects the menu tab", () => {
	const { panelTab, listTab, menu, inMenu, menuTabs } = setup();
	menuTabs.onOpen(true);
	let stopped = 0;
	panelTab.fire("keydown", { key: "ArrowRight", stopPropagation() { stopped++; } });
	assert.equal(menu.dataset.tab, "list");
	assert.equal(listTab.attrs["aria-selected"], "true");
	assert.equal(focused, listTab);
	assert.equal(stopped, 1); // THE MENU'S OWN LEFT & RIGHT (pages/utils/nav.js) DON'T ALSO MOVE THE FOCUS
	assert.equal(inMenu[inMenu.length - 1], false);
	listTab.fire("keydown", { key: "ArrowLeft" });
	assert.equal(menu.dataset.tab, "panel");
	assert.equal(focused, panelTab);
});

test("a click on a tab selects it", () => {
	const { panelTab, listTab, menu, menuTabs } = setup();
	menuTabs.onOpen(false);
	listTab.fire("click");
	assert.equal(menu.dataset.tab, "list");
	panelTab.fire("click");
	assert.equal(menu.dataset.tab, "panel");
});

test("panelItems lists the panel's shown, enabled controls only while the panel tab is shown", () => {
	const { panel, menuTabs } = setup();
	const control = (extra) => ({ disabled: false, closest: () => null, getClientRects: () => [1], ...extra });
	const shown = control();
	const controls = [shown, control({ disabled: true }), control({ closest: () => ({}) }), control({ getClientRects: () => [] })];
	panel.querySelectorAll = (selector) => {
		assert.equal(selector, "a[href], button, select, textarea, input, summary");
		return controls;
	};
	assert.deepEqual(menuTabs.panelItems(), []);
	menuTabs.onOpen(false);
	assert.deepEqual(menuTabs.panelItems(), [shown]);
	menuTabs.showTab("list");
	assert.deepEqual(menuTabs.panelItems(), []);
	assert.equal(menuTabs.isPanel({ inside: panel }), true);
	assert.equal(menuTabs.isPanel({}), false);
});

test("reopening in plain mode while the panel is in the menu takes it out", () => {
	const parts = { menu: element(), tabs: element(), panelTab: element(), listTab: element(), list: element(), panel: element() };
	let outOfRoom = true;
	const inMenu = [];
	const menuTabs = createMenuTabs({ ...parts, panelOutOfRoom: () => outOfRoom, setInMenu: (on) => inMenu.push(on), t: (text) => text });
	menuTabs.onOpen(false);
	assert.deepEqual(inMenu, [true]);
	outOfRoom = false; // E.G. A SWITCH TO 3D WHILE THE MENU IS OPEN
	menuTabs.onOpen(false);
	assert.deepEqual(inMenu, [true, false]);
	assert.ok(!parts.menu.classList.contains("tabs"));
	assert.equal(parts.menu.dataset.tab, undefined);
	assert.equal(parts.tabs.hidden, true);
	assert.equal(parts.list.hidden, false);
});
