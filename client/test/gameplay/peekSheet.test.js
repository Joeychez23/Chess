/*
 *  peekSheet.test.js  --  chess frontend tests
 *	The phone's peek sheet controller (gameplay/movelist/peekSheet.js createPeekSheet), run on stand-in elements
 *
 */

const { describe, test } = require("node:test");

describe("peek sheet controller", () => {
	const assert = require("node:assert/strict");
	const { createPeekSheet, addPeekListeners, peekSheet } = require("../../src/js/gameplay/movelist/peekSheet.js");

	/** A stand-in element: hidden, text, dataset, attributes & a Set-backed classList */
	function el() {
		const classes = new Set();
		const attrs = {};
		return {
			hidden: false, textContent: "", dataset: {}, focused: 0, listeners: {},
			focus() { this.focused++; },
			addEventListener(type, fn) { this.listeners[type] = fn; },
			setAttribute: (name, value) => { attrs[name] = String(value); },
			getAttribute: (name) => (name in attrs ? attrs[name] : null),
			classList: {
				add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
				toggle: (c, on) => { const want = on === undefined ? !classes.has(c) : on; want ? classes.add(c) : classes.delete(c); return want; },
			},
		};
	}

	function make() {
		const els = { panel: el(), row: el(), toggle: el(), title: el(), detail: el(), act: el(), live: el() };
		els.row.hidden = true;
		els.toggle.setAttribute("aria-expanded", "false");
		return { sheet: createPeekSheet(els), ...els };
	}

	test("setActive turns sheet mode on and off, and off also closes it", () => {
		const { sheet, panel, row } = make();
		sheet.setActive(true);
		assert.ok(panel.classList.contains("peek"));
		assert.equal(row.hidden, false);
		assert.equal(sheet.isActive(), true);
		sheet.setOpen(true);
		sheet.setActive(false);
		assert.ok(!panel.classList.contains("peek"));
		assert.ok(!panel.classList.contains("open"));
		assert.equal(row.hidden, true);
		assert.equal(sheet.isActive(), false);
		assert.equal(sheet.isOpen(), false);
	});

	test("setOpen does nothing while inactive", () => {
		const { sheet, panel, toggle } = make();
		sheet.setOpen(true);
		assert.ok(!panel.classList.contains("open"));
		assert.equal(toggle.getAttribute("aria-expanded"), "false");
		assert.equal(sheet.isOpen(), false);
	});

	test("setOpen opens and closes an active sheet with aria-expanded", () => {
		const { sheet, panel, toggle } = make();
		sheet.setActive(true);
		sheet.setOpen(true);
		assert.ok(panel.classList.contains("open"));
		assert.equal(toggle.getAttribute("aria-expanded"), "true");
		assert.equal(sheet.isOpen(), true);
		sheet.setOpen(false);
		assert.ok(!panel.classList.contains("open"));
		assert.equal(toggle.getAttribute("aria-expanded"), "false");
	});

	test("setUnread shows a friend game's unread count, and hides it at none", () => {
		const unread = { hidden: true, textContent: "" };
		const sheet = createPeekSheet({ panel: el(), row: el(), toggle: el(), title: el(), detail: el(), act: el(), unread });
		sheet.setUnread("Chat, 2 unread");
		assert.equal(unread.textContent, "Chat, 2 unread");
		assert.equal(unread.hidden, false);
		sheet.setUnread("");
		assert.equal(unread.hidden, true);
		assert.doesNotThrow(() => createPeekSheet({ panel: el(), row: el(), toggle: el(), title: el(), detail: el(), act: el() }).setUnread("Chat, 1 unread"), "puzzles & analysis have none");
	});

	test("setText writes the title and the detail", () => {
		const { sheet, title, detail } = make();
		sheet.setText({ title: "Your move", detail: "1512 · Fork" });
		assert.equal(title.textContent, "Your move");
		assert.equal(detail.textContent, "1512 · Fork");
	});

	test("setAct shows the button with its label and target, null hides it", () => {
		const { sheet, act } = make();
		sheet.setAct({ label: "See the move", target: "puzzleShow" });
		assert.equal(act.hidden, false);
		assert.equal(act.textContent, "See the move");
		assert.equal(act.dataset.target, "puzzleShow");
		sheet.setAct(null);
		assert.equal(act.hidden, true);
	});

	test("Escape closes an open sheet and stops there, does nothing when closed, other keys leave it open", () => {
		const { sheet, toggle } = make();
		sheet.setActive(true);
		let stops = 0;
		const stopPropagation = () => { stops++; };
		sheet.handleKey({ key: "Escape", stopPropagation });
		assert.equal(stops, 0);
		sheet.setOpen(true);
		sheet.handleKey({ key: "Enter", stopPropagation });
		assert.equal(sheet.isOpen(), true);
		assert.equal(stops, 0);
		sheet.handleKey({ key: "Escape", stopPropagation });
		assert.equal(sheet.isOpen(), false);
		assert.equal(stops, 1);
		assert.equal(toggle.focused, 1); // THE ROWS & BUTTONS JUST WENT HIDDEN: FOCUS GOES BACK TO THE TOGGLE, NOT THE PAGE
	});

	test("the sheet's button with no target or a stale one does nothing rather than throw", () => {
		const els = { moveList: el(), panelPeek: el(), panelPeekToggle: el(), panelPeekTitle: el(), panelPeekDetail: el(), panelPeekAct: el(), panelPeekLive: el() };
		global.document = { getElementById: (id) => els[id] || null };
		global.window = { addEventListener() { } }; // THE TAP-OUTSIDE CLOSE (addOutsideClose)
		try {
			addPeekListeners();
			assert.doesNotThrow(() => els.panelPeekAct.listeners.click());
			els.panelPeekAct.dataset.target = "gone";
			assert.doesNotThrow(() => els.panelPeekAct.listeners.click());
			let clicked = 0;
			els.puzzleShow = { click: () => clicked++ };
			els.panelPeekAct.dataset.target = "puzzleShow";
			els.panelPeekAct.listeners.click();
			assert.equal(clicked, 1);
			peekSheet().setActive(true);
			els.panelPeekToggle.listeners.click({ detail: 1 }); // A PRESS'S CLICK: addDrag ALREADY TOGGLED ON THE RELEASE
			assert.equal(peekSheet().isOpen(), false);
			els.panelPeekToggle.listeners.click({ detail: 0 }); // ENTER OR SPACE
			assert.equal(peekSheet().isOpen(), true, "the keyboard opens it");
			els.panelPeekToggle.listeners.click({ detail: 0 });
			assert.equal(peekSheet().isOpen(), false);
			peekSheet().say("Solved");
			assert.equal(els.panelPeekLive.textContent, "Solved", "the page's sheet says it in #panelPeekLive");
		} finally {
			delete global.document;
		}
	});

	test("say writes the live line only while the sheet is active, and only when the text changed", () => {
		const { sheet, live } = make();
		let writes = 0;
		let text = "";
		Object.defineProperty(live, "textContent", { get: () => text, set: (v) => { writes++; text = v; } });
		sheet.say("Solved");
		assert.equal(writes, 0, "inactive: nothing to announce");
		sheet.setActive(true);
		sheet.say("Solved");
		assert.equal(text, "Solved");
		sheet.say("Solved");
		assert.equal(writes, 1, "the same text is not said twice");
		sheet.say("Wrong move");
		assert.equal(text, "Wrong move");
		assert.equal(writes, 2);
		sheet.setOpen(true);
		sheet.say("Not the move");
		assert.equal(writes, 2, "open: the panel's own status line is read, so the mirror stays quiet");
	});

	test("a sheet built without a live line still works and say does nothing", () => {
		const { live, ...els } = make();
		const sheet = createPeekSheet(els);
		sheet.setActive(true);
		assert.doesNotThrow(() => sheet.say("Solved"));
	});

	test("hiding the main button while it has focus hands focus to the toggle first", () => {
		const { sheet, act, toggle } = make();
		sheet.setActive(true);
		sheet.setAct({ label: "Try again", target: "analysisBotMove" });
		global.document = { activeElement: act };
		try {
			sheet.setAct(null);
			assert.equal(act.hidden, true);
			assert.equal(toggle.focused, 1);
			sheet.setAct({ label: "Next", target: "puzzleNext" });
			global.document.activeElement = null;
			sheet.setAct(null);
			assert.equal(toggle.focused, 1, "focus elsewhere stays where it is");
		} finally {
			delete global.document;
		}
	});
});

/*
 *	Placing the side panel as the phone's peek sheet (gameplay/movelist/index.js placeMoveList & panelOutOfRoom): cut from the
 *	file & run with stand-ins, the way movelistInMenu.test.js does
 *
 */

describe("panel as the peek sheet", () => {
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

	/** placeMoveList & panelOutOfRoom sharing the file's state. state.peek: what peekWanted says, state.spot: what findSpot finds */
	function load({ sheet = false, inMenu = false, page = [] } = {}) {
		const body = new Set(page);
		const classes = new Set();
		const panel = { hidden: true, style: {}, classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)), contains: (name) => classes.has(name) } };
		const state = { peek: true, spot: { left: 16, top: 72, width: 200, maxHeight: 300, below: true }, finds: 0, active: [], relayouts: 0 };
		const scope = {
			panel, game: { cw: 390, ch: 844, evalBarShown: false },
			placedFor: null, placedWidth: null, sheet, inMenu, outOfRoom: false,
			replayBarHeight: () => 0, document: { activeElement: null, body: { classList: { add: (c) => body.add(c), remove: (c) => body.delete(c), contains: (c) => body.has(c) } } }, chatInput: {},
			standInFor: null, leftPlaced: false, innerWidth: 667, innerHeight: 375, relayout: () => { state.relayouts++; },
			findSpot: () => { state.finds++; return state.spot; }, scrollToNewest() { },
			peekWanted: () => state.peek, peekSheet: () => ({ setActive: (on) => state.active.push(on) }),
		};
		const fns = new Function(...Object.keys(scope), `${cut("placeMoveList")} ${cut("panelOutOfRoom")}
			return { placeMoveList, panelOutOfRoom };`)(...Object.values(scope));
		return { ...fns, panel, state, body, scope };
	}

	/** placeMoveList with the window size passed in, the way the browser's innerWidth & innerHeight change */
	function loadSized(opts) {
		const size = { w: 667, h: 375 };
		const loaded = load(opts);
		const scope = { ...loaded.scope };
		delete scope.innerWidth;
		delete scope.innerHeight;
		const fns = new Function(...Object.keys(scope), "size", `${cut("placeMoveList")} ${cut("panelOutOfRoom")}
			return { placeMoveList: (...a) => { innerWidth = size.w; innerHeight = size.h; return placeMoveList(...a); }, panelOutOfRoom };
			var innerWidth, innerHeight;`)(...Object.values(scope), size);
		return { ...loaded, ...fns, size };
	}

	test("peek wanted: the panel becomes the sheet, shown, with no inline geometry, even with no room beside the board", () => {
		const { placeMoveList, panelOutOfRoom, panel, state } = load();
		panel.style = { left: "16px", top: "72px", width: "200px", maxHeight: "300px" };
		panel.classList.toggle("below", true);
		state.spot = null;
		state.peek = false;
		placeMoveList(0, 0, 300); // BESIDE THE BOARD WITH NO ROOM: OUT OF ROOM, THEN THE PAGE BECOMES PEEK
		assert.equal(panelOutOfRoom(), true);
		state.peek = true;
		state.finds = 0;
		placeMoveList(0, 0, 300);
		assert.deepEqual(state.active, [false, true]);
		assert.equal(panel.hidden, false);
		assert.ok(!panel.classList.contains("below"));
		assert.deepEqual(panel.style, { left: "", top: "", width: "", maxHeight: "" });
		assert.equal(panelOutOfRoom(), false);
		assert.equal(state.finds, 0);
	});

	test("peek no longer wanted at the same board size: the sheet turns off & the panel is placed the normal way", () => {
		const { placeMoveList, panel, state } = load();
		placeMoveList(0, 0, 300);
		state.peek = false;
		placeMoveList(0, 0, 300);
		assert.deepEqual(state.active, [true, false]);
		assert.equal(state.finds, 1);
		assert.equal(panel.style.left, "16px");
		assert.ok(panel.classList.contains("below"));
	});

	test("no room on /puzzles or /analysis: the sheet stands in for the panel, not the menu's tab", () => {
		const { placeMoveList, state, body } = loadSized({ page: ["panelPeek"] });
		state.peek = false;
		state.spot = null;
		placeMoveList(0, 0, 300);
		assert.ok(body.has("peekFallback"), "the CSS gives --panel-peek, so the next frame is peek");
		assert.equal(state.relayouts, 1, "the board only draws on demand: it's asked to draw again");
		state.peek = true; // WHAT THE CSS NOW SAYS
		placeMoveList(0, 0, 250); // THE BOARD SHRANK TO MAKE THE SHEET'S ROOM
		assert.deepEqual(state.active, [false, true]);
	});

	test("the stand-in stays at that window size, even when the smaller board leaves room beside it", () => {
		const { placeMoveList, state, body } = loadSized({ page: ["panelPeek"] });
		state.peek = false;
		state.spot = null;
		placeMoveList(0, 0, 300);
		state.peek = true;
		state.spot = { left: 16, top: 72, width: 300, maxHeight: 300, below: false };
		placeMoveList(0, 0, 250);
		placeMoveList(0, 0, 251);
		assert.ok(body.has("peekFallback"), "no flicker between the sheet & the side");
	});

	test("a new window size tries the side again, and keeps the panel there when it fits", () => {
		const { placeMoveList, state, body, size, panel } = loadSized({ page: ["panelPeek"] });
		state.peek = false;
		state.spot = null;
		placeMoveList(0, 0, 300);
		state.peek = true;
		placeMoveList(0, 0, 250);
		size.w = 1200;
		size.h = 800;
		state.peek = false; // THE CLASS IS GONE, SO THE CSS SAYS 0
		state.spot = { left: 16, top: 72, width: 300, maxHeight: 400, below: false };
		placeMoveList(100, 50, 600);
		assert.ok(!body.has("peekFallback"));
		assert.equal(state.relayouts, 2, "drawn again without the sheet's room");
		assert.equal(panel.hidden, false);
		assert.equal(panel.style.left, "16px");
	});

	test("other board pages keep the menu's tab when there's no room", () => {
		const { placeMoveList, panelOutOfRoom, state, body } = loadSized();
		state.peek = false;
		state.spot = null;
		placeMoveList(0, 0, 300);
		assert.ok(!body.has("peekFallback"));
		assert.equal(panelOutOfRoom(), true);
	});

	test("the chat's sheet & the menu's tab still keep the panel where it is", () => {
		for (const opts of [{ sheet: true }, { inMenu: true }]) {
			const { placeMoveList, state } = load(opts);
			placeMoveList(0, 0, 300);
			assert.deepEqual(state.active, []);
			assert.equal(state.finds, 0);
		}
	});
});

/*
 *	The move list panel's keys while it is the phone's peek sheet (gameplay/movelist/index.js handlePanelKey): the sheet's own
 *	handleKey owns Escape, so the panel's Escape must leave the rows & the event alone. Cut from the file & run with stand-ins
 *
 */

describe("panel keys with the peek sheet", () => {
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

	/** handlePanelKey beside the board (not in the menu) with the rows open; peek: is the sheet active. Records what it did */
	function panelEscape(peek) {
		const acted = [];
		const handle = new Function("rowList", "toggleBtn", "typedIn", "inMenu", "MOVE_KEYS", "arrowKey", "itemForKey", "saveCollapsed", "document", "peekSheet",
			`return ${cut("handlePanelKey")}`)(
			{ hidden: false, children: [], contains: () => true }, { focus: () => acted.push("toggle focus") }, () => false, false,
			["ArrowUp", "ArrowDown", "Home", "End"], (e) => e.key, () => null, (collapsed) => acted.push(`collapsed ${collapsed}`), { activeElement: null },
			() => ({ isActive: () => peek, isOpen: () => false }));
		const e = { key: "Escape", target: {}, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, stopped: false };
		e.stopPropagation = () => { e.stopped = true; };
		e.preventDefault = () => { };
		handle(e);
		return { e, acted };
	}

	test("Escape on the peek sheet leaves the rows saved as they are and the event free for the sheet or the menu", () => {
		const { e, acted } = panelEscape(true);
		assert.equal(e.stopped, false);
		assert.deepEqual(acted, []);
	});

	test("Escape with no peek sheet still collapses the rows beside the board", () => {
		const { e, acted } = panelEscape(false);
		assert.equal(e.stopped, true);
		assert.deepEqual(acted, ["toggle focus", "collapsed true"]);
	});

	test("the arrow keys, Home and End on the closed sheet are left alone: the rows are hidden", () => {
		for (const key of ["ArrowUp", "ArrowDown", "Home", "End"]) {
			const acted = [];
			let prevented = false;
			const handle = new Function("rowList", "toggleBtn", "typedIn", "inMenu", "MOVE_KEYS", "arrowKey", "itemForKey", "saveCollapsed", "document", "peekSheet",
				`return ${cut("handlePanelKey")}`)(
				{ hidden: false, children: [], contains: () => false }, { focus: () => acted.push("toggle focus") }, () => false, false,
				["ArrowUp", "ArrowDown", "Home", "End"], (e) => e.key, () => ({ focus: () => acted.push("row focus") }), () => acted.push("collapsed"), { activeElement: null },
				() => ({ isActive: () => true, isOpen: () => false }));
			handle({ key, target: {}, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, stopPropagation() { }, preventDefault() { prevented = true; } });
			assert.equal(prevented, false, key);
			assert.deepEqual(acted, [], key);
		}
	});

	test("the arrow keys still move between the rows on the open sheet", () => {
		const acted = [];
		const handle = new Function("rowList", "toggleBtn", "typedIn", "inMenu", "MOVE_KEYS", "arrowKey", "itemForKey", "saveCollapsed", "document", "peekSheet",
			`return ${cut("handlePanelKey")}`)(
			{ hidden: false, children: [], contains: () => false }, { focus: () => acted.push("toggle focus") }, () => false, false,
			["ArrowUp", "ArrowDown", "Home", "End"], (e) => e.key, () => ({ focus: () => acted.push("row focus") }), () => acted.push("collapsed"), { activeElement: null },
			() => ({ isActive: () => true, isOpen: () => true }));
		handle({ key: "ArrowDown", target: {}, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, stopPropagation() { }, preventDefault() { } });
		assert.deepEqual(acted, ["row focus"]);
	});
});

/*
 *	The board centres above the phone's peek sheet: layout/index.js's inset probe leaves --panel-peek at the bottom
 *
 */

describe("layout peek inset", () => {
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");

	const SOURCE = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/layout/index.js"), "utf8");

	test("the inset probe's bottom padding leaves the peek sheet with the tab bar & the replay bar", () => {
		const probe = SOURCE.split("\n").find((line) => line.startsWith("insetProbe.style.cssText"));
		assert.ok(probe, "the probe's style is in layout/index.js");
		const bottom = probe.match(/env\(safe-area-inset-right, 0px\) (calc\([^;]*?\)) env\(safe-area-inset-left/)[1];
		for (const part of ["var(--panel-peek, 0px)", "var(--bar-bottom", "var(--replay-bar-height"]) { assert.ok(bottom.includes(part), `${part} in ${bottom}`); }
	});
});

// ---------------------------------------------------------------- //
// Dragging the sheet (addDrag, dragOpens): a finger, a pen or the mouse
// ---------------------------------------------------------------- //

describe("dragging the peek sheet", () => {
	const assert = require("node:assert/strict");
	const { createPeekSheet, addDrag, dragOpens } = require("../../src/js/gameplay/movelist/peekSheet.js");

	function stubEl() {
		const classes = new Set();
		const attrs = {};
		return {
			hidden: false, textContent: "", dataset: {}, style: { height: "" }, handlers: {},
			classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
			setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k],
			addEventListener(type, fn) { this.handlers[type] = fn; },
			focus() {},
		};
	}

	function make({ open = false } = {}) {
		const panel = stubEl();
		const row = stubEl();
		row.captured = null;
		row.setPointerCapture = (id) => { row.captured = id; };
		// THE SHEET'S HEIGHT: AN INLINE ONE WHILE DRAGGED, ELSE 96 CLOSED & 600 OPEN
		Object.defineProperty(panel, "offsetHeight", { get: () => (panel.style.height ? parseFloat(panel.style.height) : panel.classList.contains("open") ? 600 : 96) });
		const sheet = createPeekSheet({ panel, row, toggle: stubEl(), title: stubEl(), detail: stubEl(), act: stubEl() });
		sheet.setActive(true);
		if (open) { sheet.setOpen(true); }
		addDrag({ sheet, panel, row, holdMs: 120 }); // THE BOARD'S DRAG_HOLD_MS (three/constants.js)
		const target = { closest: () => null };
		const ev = (type, y, t, extra = {}) => row.handlers[type]({ type, pointerId: 1, button: 0, clientY: y, timeStamp: t, target, ...extra });
		return { sheet, panel, row, ev };
	}

	test("dragOpens: a slow release opens past halfway, a flick goes the way it moved", () => {
		assert.equal(dragOpens({ height: 400, min: 96, max: 600, velocity: 0 }), true);
		assert.equal(dragOpens({ height: 300, min: 96, max: 600, velocity: 0 }), false);
		assert.equal(dragOpens({ height: 150, min: 96, max: 600, velocity: 0.8 }), true, "a flick up opens from low down");
		assert.equal(dragOpens({ height: 550, min: 96, max: 600, velocity: -0.8 }), false, "a flick down closes from high up");
	});

	test("dragging the peek row up follows the finger, then opens on release", () => {
		const { sheet, panel, row, ev } = make();
		ev("pointerdown", 700, 0);
		assert.equal(row.captured, 1, "captured on the press: a quick finger can leave the row");
		ev("pointermove", 500, 400);
		assert.equal(panel.style.height, "296px", "96 + 200 dragged");
		assert.ok(panel.classList.contains("dragging"));
		ev("pointermove", 300, 800);
		ev("pointerup", 300, 1000);
		assert.equal(sheet.isOpen(), true);
		assert.equal(panel.style.height, "", "back to the class's height");
		assert.equal(panel.classList.contains("dragging"), false);
	});

	test("the height stays between closed and open however far it's dragged", () => {
		const { panel, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 0, 2000);
		assert.equal(panel.style.height, "600px");
		ev("pointermove", 900, 4000);
		assert.equal(panel.style.height, "96px");
	});

	test("dragging the open sheet down closes it", () => {
		const { sheet, ev } = make({ open: true });
		ev("pointerdown", 200, 0);
		ev("pointermove", 500, 600);
		ev("pointerup", 500, 700);
		assert.equal(sheet.isOpen(), false);
	});

	test("a quick press & release that moves is still a tap, and opens it: it drags only once held as long as a piece", () => {
		const { sheet, panel, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 500, 60); // 200PX, BUT ONLY 60MS IN: A FINGER THAT MOVED SENDS NO CLICK
		assert.equal(panel.style.height, "", "not held long enough to drag");
		ev("pointerup", 500, 90);
		assert.equal(sheet.isOpen(), true);
	});

	test("held past the pickup time, the same move drags", () => {
		const { panel, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 698, 100); // STILL HELD
		ev("pointermove", 500, 130);
		assert.equal(panel.style.height, "296px");
	});

	test("a press & release opens it, the next one closes it, however long it was held", () => {
		const { sheet, panel, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 697, 50);
		ev("pointerup", 697, 80);
		assert.equal(panel.style.height, "");
		assert.equal(sheet.isOpen(), true);
		ev("pointerdown", 700, 1000);
		ev("pointerup", 700, 1900); // HELD, NOT MOVED
		assert.equal(sheet.isOpen(), false);
	});

	test("after a drag, the next press & release still toggles", () => {
		const { sheet, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 300, 300);
		ev("pointerup", 300, 400);
		assert.equal(sheet.isOpen(), true);
		ev("pointerdown", 200, 1000);
		ev("pointerup", 200, 1050);
		assert.equal(sheet.isOpen(), false);
	});

	test("a cancelled tap does nothing", () => {
		const { sheet, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointercancel", 700, 50);
		assert.equal(sheet.isOpen(), false);
	});

	test("a cancelled drag goes back as it was", () => {
		const { sheet, panel, ev } = make();
		ev("pointerdown", 700, 0);
		ev("pointermove", 300, 400);
		ev("pointercancel", 300, 450);
		assert.equal(sheet.isOpen(), false);
		assert.equal(panel.style.height, "");
	});

	test("the main button, a right click and an inactive sheet don't drag", () => {
		const { panel, ev } = make();
		ev("pointerdown", 700, 0, { target: { closest: (s) => (s == "#panelPeekAct" ? {} : null) } });
		ev("pointermove", 300, 400);
		assert.equal(panel.style.height, "");
		ev("pointerdown", 700, 1000, { button: 2 });
		ev("pointermove", 300, 1400);
		assert.equal(panel.style.height, "");
		const other = make();
		other.sheet.setActive(false);
		other.ev("pointerdown", 700, 0);
		other.ev("pointermove", 300, 400);
		assert.equal(other.panel.style.height, "");
	});
});

// ---------------------------------------------------------------- //
// A tap outside the open sheet closes it (addOutsideClose)
// ---------------------------------------------------------------- //

describe("closing the peek sheet from outside", () => {
	const assert = require("node:assert/strict");
	const { addOutsideClose } = require("../../src/js/gameplay/movelist/peekSheet.js");

	function make({ open = true } = {}) {
		const handlers = {};
		const win = { addEventListener: (type, fn) => { (handlers[type] = handlers[type] || []).push(fn); } };
		const inside = { closest: () => null };
		const panel = { contains: (el) => el === inside };
		let isOpen = open;
		const sheet = { isOpen: () => isOpen, setOpen: (on) => { isOpen = on; } };
		addOutsideClose({ sheet, panel, win });
		const fire = (type, target) => {
			const e = { type, target, cancelable: true, stopped: false, prevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
			for (const fn of handlers[type] || []) { fn(e); }
			return e;
		};
		return { fire, inside, isOpen: () => isOpen };
	}
	const board = { closest: () => null }; // THE CANVAS: NOT A CONTROL
	const tab = { closest: (s) => (s.includes("a") ? tab : null) }; // A TAB BAR LINK

	test("a tap on the board closes the open sheet and stops the tap before the board gets it", () => {
		const { fire, isOpen } = make();
		fire("pointerdown", board);
		assert.equal(isOpen(), false);
		const start = fire("touchstart", board);
		assert.ok(start.stopped && start.prevented, "no piece picked up, no mouse events after it");
		const end = fire("touchend", board);
		assert.ok(end.stopped);
		assert.equal(fire("click", board).stopped, false, "the tap is over: the next one goes through");
	});

	test("a mouse click on the board closes it the same way", () => {
		const { fire, isOpen } = make();
		fire("pointerdown", board);
		assert.equal(isOpen(), false);
		for (const type of ["mousedown", "mouseup", "click"]) { assert.ok(fire(type, board).stopped, type); }
		assert.equal(fire("mousedown", board).stopped, false);
	});

	test("a link or button outside closes the sheet and still works", () => {
		const { fire, isOpen } = make();
		fire("pointerdown", tab);
		assert.equal(isOpen(), false);
		assert.equal(fire("click", tab).stopped, false);
	});

	test("taps inside the sheet, and taps while it's closed, are left alone", () => {
		const open = make();
		open.fire("pointerdown", open.inside);
		assert.equal(open.isOpen(), true);
		assert.equal(open.fire("click", open.inside).stopped, false);
		const closed = make({ open: false });
		closed.fire("pointerdown", board);
		assert.equal(closed.fire("mousedown", board).stopped, false);
	});
});

// ---------------------------------------------------------------- //
// A friend game's chat inside the closed sheet is hidden, so its messages stay unread (movelist/index.js chatOnScreen)
// ---------------------------------------------------------------- //

describe("chat inside the peek sheet", () => {
	const assert = require("node:assert/strict");
	const fs = require("node:fs");
	const path = require("node:path");
	const SOURCE = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/movelist/index.js"), "utf8");
	const start = SOURCE.search(/^export function chatOnScreen\(/m);
	const body = SOURCE.slice(start, SOURCE.indexOf("\n}", start) + 2).replace(/^export /, "");

	function load(sheetState) {
		const scope = {
			peekSheet: () => sheetState,
			chatShowing: () => true, // THE PANEL SHOWN WITH ITS CHAT PANE
			sheet: false, chatPane: { hidden: false }, panel: { hidden: false, hasAttribute: () => false, classList: { contains: () => false } }, chatTab: { hidden: true },
		};
		return new Function(...Object.keys(scope), `${body} return chatOnScreen;`)(...Object.values(scope));
	}

	test("the closed sheet hides the chat: not on screen, so its messages stay unread", () => {
		assert.equal(load({ isActive: () => true, isOpen: () => false })(), false);
	});

	test("the open sheet shows it, and no sheet leaves the panel's own rule", () => {
		assert.equal(load({ isActive: () => true, isOpen: () => true })(), true);
		assert.equal(load({ isActive: () => false, isOpen: () => false })(), true);
	});
});
