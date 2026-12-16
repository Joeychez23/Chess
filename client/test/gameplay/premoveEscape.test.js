/*
 *  premoveEscape.test.js  --  chess frontend tests
 *	Escape cancels a queued premove (input/keys.js handleEscapeKey) with the menu closed, & one Escape does one thing: closing the
 *	open menu (pages/utils/nav.js) marks the key, so the premove stays
 *
 */

const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, cutFunction } = require("../helpers/source.js");
const { startNav } = require("../../src/js/pages/utils/nav.js");

/** handleEscapeKey from its file, with a stub game & clearPremove that records the cancel */
function loadEscape(game) {
	const scope = { game, typedIn: (t) => t?.tagName == "INPUT", clearPremove: () => { game.premove = null; } };
	const text = cutFunction(readSrc("js/gameplay/input/keys.js"), "handleEscapeKey");
	return new Function(...Object.keys(scope), `return ${text}`)(...Object.values(scope));
}

function keydown(key, extra = {}) {
	const e = { key, target: { tagName: "BODY" }, altKey: false, ctrlKey: false, metaKey: false, defaultPrevented: false, ...extra };
	e.preventDefault = () => { e.defaultPrevented = true; };
	return e;
}

const queued = () => ({ menuToggled: false, premove: { from: "e2", to: "e4" } });

test("Escape with the menu closed cancels a queued premove", () => {
	const game = queued();
	loadEscape(game)(keydown("Escape"));
	assert.equal(game.premove, null);
});

test("a remote's Escape (keyCode 27) cancels it too", () => {
	const game = queued();
	loadEscape(game)(keydown("", { keyCode: 27 }));
	assert.equal(game.premove, null);
});

test("Escape leaves the premove when the menu is open, the key was used, a text box has it, a modifier is down or it isn't Escape", () => {
	const cases = [
		[{ menuToggled: true }, keydown("Escape")],
		[{}, keydown("Escape", { defaultPrevented: true })],
		[{}, keydown("Escape", { target: { tagName: "INPUT" } })],
		[{}, keydown("Escape", { ctrlKey: true })],
		[{}, keydown("Enter")],
	];
	for (const [state, e] of cases) {
		const game = { ...queued(), ...state };
		loadEscape(game)(e);
		assert.deepEqual(game.premove, { from: "e2", to: "e4" });
	}
});

/* ---------------------------------------------------------------- */
// nav.js: closing the open menu marks the Escape
/* ---------------------------------------------------------------- */

function fakeElement() {
	const listeners = {};
	return {
		style: {},
		setAttribute() { },
		addEventListener(type, listener) { listeners[type] = listener; },
		fire(type, e) { listeners[type](e); },
		contains(target) { return target == this; },
	};
}

let optBtn, menu, page;

beforeEach(() => {
	optBtn = fakeElement();
	menu = fakeElement();
	page = fakeElement();
	menu.querySelectorAll = () => [];
	optBtn.focus = () => { };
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

test("Escape that closes the open menu is marked used, so the premove stays", () => {
	const toggleNav = startNav();
	toggleNav(true);
	const e = keydown("Escape");
	page.fire("keydown", e);
	assert.notEqual(menu.style.display, "flex");
	const game = queued();
	loadEscape(game)(e); // THE WINDOW HEARS IT AFTER THE DOCUMENT, WITH THE MENU NOW CLOSED
	assert.deepEqual(game.premove, { from: "e2", to: "e4" });
});

test("Escape with the menu closed isn't marked, so it reaches the premove", () => {
	startNav();
	const e = keydown("Escape");
	page.fire("keydown", e);
	assert.equal(e.defaultPrevented, false);
});
