/*
 *  chatPanelListeners.test.js  --  chess frontend tests
 *	The chat panel's DOM wiring, run on stub elements that record listeners (gameplay/chat/index.js addChatListeners & the sheet,
 *	movelist/index.js addMoveListListeners): the sheet follows the phone's keyboard through visualViewport only while it's open,
 *	Escape closes the sheet, the report dialog keeps its keys from the menu & the panel is placed again when the chat box loses focus
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { sheetBottom } = require("../../src/js/gameplay/chat/rules.js");

/** A stub element: records its listeners, fire() runs them with an event that records stopPropagation & preventDefault */
function node(name, focused) {
	const listeners = {};
	return {
		name, hidden: false, children: [], dataset: {}, style: { setProperty(key, value) { this[key] = value; } }, classList: { contains: () => false, toggle() {} },
		addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
		removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((other) => other !== fn); },
		listens: (type) => (listeners[type] || []).length,
		fire(type, fields = {}) {
			const e = { type, target: this, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; }, ...fields };
			(listeners[type] || []).forEach((fn) => fn(e));
			return e;
		},
		focus() { focused.push(name); },
		replaceChildren(...kids) { this.children = kids; },
	};
}

/** addChatListeners with the sheet's own functions, on stub elements & a stub visualViewport */
function chatRig({ onScreen = false } = {}) {
	const focused = [];
	const sheets = [];
	const seen = [];
	const els = Object.fromEntries(["chatQuick", "chatForm", "chatInput", "chatMenu", "chatMenuList", "chatMute", "chatReportPlayer", "chatBlock", "chatReport", "panel", "chatRows", "chatStrip", "chatTab",
		"chatReportForm", "chatReportCancel", "optChat", "chatClose", "optBtn", "root", "viewport"].map((name) => [name, node(name, focused)]));
	els.chatClose.hidden = true; // THE SHEET STARTS CLOSED
	Object.assign(els.viewport, { height: 500, offsetTop: 0 });
	const scope = {
		...els, focused, sheets, sheetBottom, QUICK_MESSAGES: ["Good luck"], t: (text) => text, listenersOn: false, refusal: "",
		window: { visualViewport: els.viewport, innerHeight: 800 },
		document: { ...node("document", focused), createElement: () => node("button", focused), documentElement: els.root, getElementById: (id) => els[id] },
		MutationObserver: class { observe() {} },
		closeMenu() {}, setSheet: (open) => sheets.push(open), render() {}, handleSubmit() {}, handleInputKey() {}, handleQuick() {}, setOptions() {}, handleMute() {},
		openReport() {}, handleBlock() {}, handleReportSubmit() {}, chatOnScreen: () => onScreen, markSeen: () => seen.push(true), syncMenuItem() {},
	};
	const fns = runFunctions(readSrc("js/gameplay/chat/index.js"), ["addChatListeners", "handleOpenSheet", "handleCloseSheet", "handleSheetKey", "listenViewport", "placeSheet"], scope);
	fns.addChatListeners();
	return { els, focused, sheets, seen, document: scope.document };
}

test("opening the sheet follows the keyboard: it sits on top of it, and moves when the viewport resizes or scrolls", () => {
	const { els, focused, sheets } = chatRig();
	assert.equal(els.viewport.listens("resize"), 0, "closed: no viewport listeners");
	els.optChat.fire("click");
	assert.deepEqual(sheets, [true]);
	assert.equal(els.chatClose.hidden, false);
	assert.deepEqual([els.viewport.listens("resize"), els.viewport.listens("scroll")], [1, 1]);
	assert.equal(els.root.style["--chat-sheet-bottom"], "300px", "800px page, 500px viewport: the keyboard is 300px");
	assert.deepEqual(focused, ["chatClose"], "not the box: a phone's keyboard would cover the messages");
	Object.assign(els.viewport, { height: 600, offsetTop: 50 });
	els.viewport.fire("scroll");
	assert.equal(els.root.style["--chat-sheet-bottom"], "150px");
	els.viewport.fire("resize");
	assert.equal(els.root.style["--chat-sheet-bottom"], "150px");
});

test("Escape in the open sheet closes it, stops following the keyboard and gives focus to the menu button", () => {
	const { els, focused, sheets } = chatRig();
	els.optChat.fire("click");
	const e = els.panel.fire("keydown", { key: "Escape" });
	assert.deepEqual(sheets, [true, false]);
	assert.equal(els.chatClose.hidden, true);
	assert.deepEqual([els.viewport.listens("resize"), els.viewport.listens("scroll")], [0, 0]);
	assert.equal(focused.at(-1), "optBtn");
	assert.equal(e.stopped, true, "the menu's own Escape doesn't run too");
});

test("Escape with the sheet closed, or another key in the open sheet, leaves it alone", () => {
	const { els, sheets } = chatRig();
	assert.equal(els.panel.fire("keydown", { key: "Escape" }).stopped, false);
	els.optChat.fire("click");
	els.panel.fire("keydown", { key: "Enter" });
	assert.deepEqual(sheets, [true]);
});

test("the report dialog keeps its keys: the menu's arrow keys and Escape never see them", () => {
	const { els } = chatRig();
	for (const key of ["ArrowDown", "ArrowUp", "Escape", "Tab"]) { assert.equal(els.chatReport.fire("keydown", { key }).stopped, true, key); }
});

test("coming back to the browser tab marks the chat seen only when it is on screen", () => {
	for (const onScreen of [true, false]) {
		const { document, seen } = chatRig({ onScreen });
		document.fire("visibilitychange");
		assert.deepEqual(seen, onScreen ? [true] : [], `on screen: ${onScreen}`);
	}
});

test("the panel is placed again when the chat box loses focus (it was skipped while the phone's keyboard was up)", () => {
	const focused = [];
	const [chatInput, toggleBtn, panel, tablist] = ["chatInput", "toggleBtn", "panel", "tablist"].map((name) => node(name, focused));
	const game = { refresh: false };
	const { addMoveListListeners } = runFunctions(readSrc("js/gameplay/movelist/index.js"), ["addMoveListListeners"], { chatInput, toggleBtn, panel, tablist, game, handleMoveListToggle() {}, handlePanelKey() {}, handleTabKey() {} });
	addMoveListListeners();
	assert.deepEqual([panel.listens("keydown"), tablist.listens("keydown")], [1, 1], "the rows' keys on the panel, the tabs' on their row");
	chatInput.fire("blur");
	assert.equal(game.refresh, true);
});
