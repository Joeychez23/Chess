/*
 *  navBar.test.js  --  chess server tests
 *	The menu as a top bar from 900px wide on bar pages (client/src/js/pages/utils/nav.js), & closing the dropdown by touch
 *
 */

const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { createNav, startNav, isBarMode } = require("../../../client/src/js/pages/utils/nav.js");

function fakeElement() {
	const listeners = {};
	return {
		style: {},
		attributes: {},
		setAttribute(name, value) { this.attributes[name] = String(value); },
		addEventListener(type, listener) { listeners[type] = listener; },
		fire(type, e = {}) { listeners[type]({ preventDefault() { }, stopPropagation() { }, ...e }); },
		listening(type) { return type in listeners; },
		contains(target) { return target == this || target?.inside == this; },
	};
}

describe("the menu as a bar", () => {
	let optBtn, menu, page, items, wide, query, barPage;

	beforeEach(() => {
		optBtn = fakeElement();
		menu = fakeElement();
		page = fakeElement();
		wide = true;
		barPage = true;
		query = { listeners: [], get matches() { return wide; }, addEventListener(type, listener) { this.listeners.push(listener); } };
		const item = () => { const el = { ...fakeElement(), inside: menu, closest() { return null; }, focus() { global.document.activeElement = el; } }; return el; };
		items = [item(), item()];
		menu.querySelectorAll = () => items;
		optBtn.focus = () => { global.document.activeElement = optBtn; };
		global.window = { addEventListener() { }, matchMedia(text) { assert.equal(text, "(min-width: 900px)"); return query; } };
		global.document = {
			body: { classList: { contains(name) { return name == "barPage" && barPage; } } },
			getElementById(id) { return id == "optBtn" ? optBtn : menu; },
			addEventListener(type, listener) { page.addEventListener(type, listener); },
			querySelectorAll() { return []; },
		};
		global.document.activeElement = global.document.body;
	});

	afterEach(() => { delete global.window; });

	function resize(toWide) {
		wide = toWide;
		query.listeners.forEach((listener) => listener({ matches: toWide }));
	}

	test("bar mode needs a bar page at 900px or wider", () => {
		assert.equal(isBarMode(), true);
		wide = false;
		assert.equal(isBarMode(), false);
		wide = true;
		barPage = false;
		assert.equal(isBarMode(), false);
	});

	test("in bar mode toggleNav(true) leaves the menu's display unset & the button closed", () => {
		const toggleNav = startNav();
		toggleNav(true);
		assert.equal(menu.style.display, undefined);
		assert.equal(optBtn.attributes["aria-expanded"], "false");
		toggleNav(false);
		assert.equal(menu.style.display, undefined);
	});

	test("in bar mode Tab is not kept inside the menu & boxKeys gets the keys", () => {
		let boxed = 0;
		const nav = createNav({ boxKeys(e) { if (e.key == "x") { boxed++; return true; } return false; } });
		nav.addListeners();
		nav.toggleNav(true);
		items[1].focus();
		let prevented = 0;
		page.fire("keydown", { key: "Tab", preventDefault() { prevented++; } });
		assert.equal(prevented, 0); // THE BROWSER'S OWN TAB GOES ON TO THE PAGE
		assert.equal(global.document.activeElement, items[1]);
		page.fire("keydown", { key: "x" });
		assert.equal(boxed, 1);
	});

	test("growing into bar mode with the dropdown open closes it & leaves the bar to its CSS", () => {
		wide = false;
		const toggleNav = startNav();
		toggleNav(true);
		items[0].focus();
		assert.equal(menu.style.display, "flex");
		resize(true);
		assert.equal(menu.style.display, "");
		assert.equal(optBtn.attributes["aria-expanded"], "false");
		// The fake can't hide optBtn: in a browser it is display:none at 900px+, its focus() fails & the visible item keeps focus
	});

	test("growing into bar mode with a menu item focused keeps that focus, not the hidden button", () => {
		wide = false;
		startNav();
		items[0].focus(); // THE FAKE LETS A CLOSED DROPDOWN'S ITEM HOLD FOCUS, SO ONLY THE WIDTH CHANGE CAN MOVE IT
		resize(true);
		assert.equal(global.document.activeElement, items[0]);
	});

	test("shrinking out of bar mode with a bar item focused moves focus to the menu button", () => {
		startNav();
		items[0].focus();
		resize(false);
		assert.equal(global.document.activeElement, optBtn); // FOCUS IS NOT LEFT ON A HIDDEN ITEM
	});

	test("in bar mode Enter with nothing focused goes to the first bar item, not the hidden button", () => {
		startNav();
		let prevented = 0;
		page.fire("keydown", { key: "Enter", preventDefault() { prevented++; } });
		assert.equal(global.document.activeElement, items[0]);
		assert.equal(prevented, 1);
	});

	test("shrinking out of bar mode leaves the dropdown closed & it opens & closes again", () => {
		startNav();
		resize(false);
		assert.notEqual(menu.style.display, "flex");
		assert.equal(optBtn.attributes["aria-expanded"], "false");
		optBtn.fire("click", { detail: 1 });
		assert.equal(menu.style.display, "flex");
		optBtn.fire("click", { detail: 1 }); // A SECOND TAP ON THE BUTTON
		assert.notEqual(menu.style.display, "flex");
	});

	test("a page without the bar doesn't listen to the width", () => {
		barPage = false;
		startNav();
		assert.equal(query.listeners.length, 0);
	});

	test("in dropdown mode a tap on the page closes the open menu, a tap inside doesn't", () => {
		wide = false;
		const toggleNav = startNav();
		toggleNav(true);
		page.fire("click", { target: { inside: menu } });
		assert.equal(menu.style.display, "flex");
		page.fire("click", { target: global.document.body });
		assert.notEqual(menu.style.display, "flex");
		assert.equal(optBtn.attributes["aria-expanded"], "false");
	});

	test("in dropdown mode a touch outside the menu & the button closes it", () => {
		wide = false;
		const toggleNav = startNav();
		toggleNav(true);
		page.fire("pointerdown", { pointerType: "touch", target: global.document.body });
		assert.notEqual(menu.style.display, "flex");
		assert.equal(optBtn.attributes["aria-expanded"], "false");
	});

	test("in dropdown mode a touch inside the menu, on the button or by mouse doesn't close it", () => {
		wide = false;
		const toggleNav = startNav();
		toggleNav(true);
		page.fire("pointerdown", { pointerType: "touch", target: { inside: menu } });
		page.fire("pointerdown", { pointerType: "touch", target: optBtn });
		page.fire("pointerdown", { pointerType: "touch", target: { inside: optBtn } }); // ONE OF ITS 3 LINES (SPANS)
		page.fire("pointerdown", { pointerType: "mouse", target: global.document.body });
		assert.equal(menu.style.display, "flex");
	});

	test("a page without the bar adds no touch close (the board's taps stay with the game)", () => {
		barPage = false;
		const toggleNav = startNav();
		toggleNav(true);
		assert.equal(page.listening("pointerdown"), false);
		assert.equal(menu.style.display, "flex");
	});

	test("a touch outside runs onClose only when the menu was open", () => {
		wide = false;
		let closed = 0;
		const nav = createNav({ onClose() { closed++; } });
		nav.addListeners();
		page.fire("pointerdown", { pointerType: "touch", target: global.document.body });
		assert.equal(closed, 0);
		nav.toggleNav(true);
		page.fire("pointerdown", { pointerType: "touch", target: global.document.body });
		assert.equal(closed, 1);
	});
});
