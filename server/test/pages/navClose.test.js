/*
 *  navClose.test.js  --  chess server tests
 *	Closing the menu (client/src/js/pages/utils/nav.js): a tap on the page closes it, a tap inside it doesn't
 *
 */

const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { startNav } = require("../../../client/src/js/pages/utils/nav.js");

function fakeElement() {
	const listeners = {};
	return {
		style: {},
		attributes: {},
		setAttribute(name, value) { this.attributes[name] = String(value); },
		addEventListener(type, listener) { listeners[type] = listener; },
		fire(type, e = {}) { listeners[type]({ preventDefault() { }, stopPropagation() { }, ...e }); },
		contains(target) { return target == this || target?.inside == this; },
	};
}

let optBtn, menu, page;

beforeEach(() => {
	optBtn = fakeElement();
	menu = fakeElement();
	page = fakeElement();
	menu.querySelectorAll = () => [];
	optBtn.focus = () => { global.document.activeElement = optBtn; };
	global.window = { addEventListener() { } };
	global.document = {
		body: { classList: { contains() { return false; } } },
		getElementById(id) { return id == "optBtn" ? optBtn : menu; },
		addEventListener(type, listener) { page.addEventListener(type, listener); },
		querySelector() { return null; },
		querySelectorAll() { return []; },
	};
	global.document.activeElement = global.document.body;
});

afterEach(() => { delete global.window; delete global.document; });

test("a tap on the page closes the open menu, a tap inside doesn't", () => {
	const toggleNav = startNav();
	toggleNav(true);
	page.fire("click", { target: { inside: menu } });
	assert.equal(menu.style.display, "flex");
	page.fire("click", { target: global.document.body });
	assert.notEqual(menu.style.display, "flex");
	assert.equal(optBtn.attributes["aria-expanded"], "false");
});
