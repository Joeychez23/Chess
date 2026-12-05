/*
 *  siteKeys.test.js  --  chess frontend
 *	G then a letter goes to one of the site bar's pages
 *
 */

const { test, describe, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { startSiteKeys } = require("../../../client/src/js/pages/utils/siteKeys.js");

const HREFS = ["/", "/puzzles", "/analysis", "/live", "/leaderboard", "/settings"];

function fakeDoc({ bar = true, hrefs = HREFS, open = false } = {}) {
	const listeners = [];
	const menu = { style: { display: "none" } };
	const doc = {
		activeElement: {},
		addEventListener(type, listener) { listeners.push(listener); },
		getElementById(id) { return id == "menuContainer" ? menu : null; },
		querySelector(selector) {
			if (selector == ".siteBar") { return bar ? {} : null; }
			if (selector.includes(".dropdownList")) { return open ? {} : null; }
			const href = selector.match(/^\.siteBar a\[href="(.*)"\]$/)?.[1];
			return bar && hrefs.includes(href) ? {} : null;
		},
	};
	// One keydown: returns whether it was used (preventDefault & stopPropagation)
	doc.press = (key, extra = {}) => {
		let used = 0;
		const e = { key, preventDefault() { used++; }, stopPropagation() { used++; }, ...extra };
		listeners.forEach((listener) => listener(e));
		return used == 2;
	};
	doc.listeners = listeners;
	doc.menu = menu;
	return doc;
}

describe("G then a letter", () => {
	let doc, went;

	beforeEach(() => {
		doc = fakeDoc();
		went = [];
		startSiteKeys(doc, (href) => went.push(href));
	});

	test("every letter goes to its page", () => {
		const pages = { h: "/", p: "/puzzles", a: "/analysis", w: "/live", r: "/leaderboard", s: "/settings" };
		for (const [letter, href] of Object.entries(pages)) {
			assert.equal(doc.press("g"), false); // G ITSELF STAYS WITH THE PAGE
			assert.equal(doc.press(letter), true);
			assert.equal(went.at(-1), href);
		}
		assert.equal(went.length, 6);
	});

	test("G then L goes nowhere (Watch took W)", () => {
		doc.press("g");
		assert.equal(doc.press("l"), false);
		assert.deepEqual(went, []);
	});

	test("a letter without G before it is left alone (W, A, S & D stay arrows)", () => {
		assert.equal(doc.press("s"), false);
		assert.equal(doc.press("a"), false);
		assert.deepEqual(went, []);
	});

	test("any other key in between disarms it", () => {
		doc.press("g");
		doc.press("x");
		assert.equal(doc.press("p"), false);
		assert.deepEqual(went, []);
	});

	test("a link missing from the bar is skipped", () => {
		doc = fakeDoc({ hrefs: ["/", "/puzzles"] });
		startSiteKeys(doc, (href) => went.push(href));
		doc.press("g");
		assert.equal(doc.press("s"), false);
		assert.deepEqual(went, []);
	});

	test("typing in a field skips it", () => {
		doc.activeElement = { tagName: "INPUT", type: "text" };
		doc.press("g");
		doc.activeElement = {};
		assert.equal(doc.press("p"), false);
		doc.press("g");
		doc.activeElement = { tagName: "TEXTAREA" };
		assert.equal(doc.press("p"), false);
		assert.deepEqual(went, []);
	});

	test("a modifier skips it", () => {
		for (const mod of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
			doc.press("g", { [mod]: true });
			assert.equal(doc.press("p"), false);
			doc.press("g");
			assert.equal(doc.press("p", { [mod]: true }), false);
		}
		assert.deepEqual(went, []);
	});

	test("an open sidebar skips it", () => {
		doc.menu.style.display = "flex";
		doc.press("g");
		assert.equal(doc.press("p"), false);
		assert.deepEqual(went, []);
	});

	test("an open dropdown list or dialog keeps its letters", () => {
		const listDoc = fakeDoc({ open: true });
		const gone = [];
		startSiteKeys(listDoc, (href) => gone.push(href));
		listDoc.press("g");
		assert.equal(listDoc.press("p"), false);
		assert.deepEqual(gone, []);
	});

	test("Caps Lock's G and letter still work", () => {
		doc.press("G");
		assert.equal(doc.press("P"), true);
		assert.deepEqual(went, ["/puzzles"]);
	});

	test("it stays armed for 1500ms", () => {
		mock.timers.enable({ apis: ["Date"] });
		try {
			doc.press("g");
			mock.timers.tick(1500);
			assert.equal(doc.press("p"), true);
			doc.press("g");
			mock.timers.tick(1501);
			assert.equal(doc.press("p"), false);
		} finally { mock.timers.reset(); }
		assert.deepEqual(went, ["/puzzles"]);
	});

	test("a page without the site bar gets no listener", () => {
		const board = fakeDoc({ bar: false });
		startSiteKeys(board, (href) => went.push(href));
		assert.equal(board.listeners.length, 0);
	});
});
