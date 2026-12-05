/*
 *  boxNavSiteBar.test.js  --  chess server tests
 *	The box navigation (client/src/js/pages/utils/boxNav.js) with the site bar: the bar's links & the menu button are the row
 *	above the boxes. Up from the top boxes goes to the nearest bar item, Left & Right move along the bar, Down comes back
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { boxKeys } = require("../../../client/src/js/pages/utils/boxNav.js");

const at = (left, top, w = 100, h = 100) => ({ left, top, right: left + w, bottom: top + h });

describe("the page's keys with the site bar", () => {
	// A PAGE OF FAKE ELEMENTS: boxes is [[name, rect, classes]], bar is [[name, tag, rect]] (the menu button is "optBtn")
	function page(boxes, bar) {
		const body = { tagName: "BODY" };
		const doc = { activeElement: body, body };
		const made = {};
		function make(name, tag, rect, classes = []) {
			const fake = {
				name, tagName: tag, dataset: {}, blurred: 0, scrolled: null,
				classList: { contains: (c) => classes.includes(c) },
				getBoundingClientRect: () => rect,
				getClientRects: () => [rect],
				closest: () => null,
				focus() { doc.activeElement = fake; },
				blur() { fake.blurred++; if (doc.activeElement == fake) { doc.activeElement = body; } },
				scrollIntoView(options) { fake.scrolled = options; },
				querySelectorAll: () => [],
				contains: (el) => el == fake,
			};
			made[name] = fake;
			return fake;
		}
		const tops = boxes.map(([name, rect, classes]) => make(name, "DIV", rect, classes));
		const items = bar.map(([name, tag, rect]) => make(name, tag, rect));
		const header = { querySelectorAll: () => items, contains: (el) => items.includes(el) };
		for (const item of items) { item.closest = (selector) => (selector == ".siteBar" ? header : null); }
		doc.querySelectorAll = () => tops;
		global.document = doc;
		global.window = { innerWidth: 1000, innerHeight: 800, scrollTo() {}, matchMedia: () => ({ matches: false }) };
		return { doc, made, optBtn: made.optBtn, body };
	}

	function press(p, key) {
		const e = { key, prevented: false, preventDefault() { this.prevented = true; }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
		e.result = boxKeys(e, key, p.optBtn);
		return e;
	}

	const A = ["a", at(0, 72, 490, 300), ["box"]]; // CENTRE 245
	const B = ["b", at(510, 72, 490, 300), ["box"]]; // CENTRE 755
	const C = ["c", at(0, 400, 1000, 300), ["box"]];
	const BAR = [
		["optBtn", "BUTTON", at(16, 6, 44, 44)], // CENTRE 38
		["mark", "A", at(70, 6, 120, 44)], // 130
		["puzzles", "A", at(400, 6, 80, 44)], // 440
		["analysis", "A", at(490, 6, 80, 44)], // 530
		["account", "A", at(900, 6, 80, 44)], // 940
	];

	test("Up from a top box goes to the bar item nearest it", () => {
		const p = page([A, B, C], BAR);
		p.made.a.focus();
		const e = press(p, "ArrowUp");
		assert.equal(e.result, true);
		assert.equal(e.prevented, true);
		assert.equal(p.doc.activeElement, p.made.mark);
		p.made.b.focus();
		press(p, "ArrowUp");
		assert.equal(p.doc.activeElement, p.made.account);
	});

	test("Up from a lower box still goes up a row of boxes, Down from the last row still loops to the top boxes", () => {
		const p = page([A, B, C], BAR);
		p.made.c.focus();
		press(p, "ArrowUp");
		assert.equal(p.doc.activeElement, p.made.a);
		p.made.c.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.a);
	});

	test("Left & Right move along the bar and stop at the ends", () => {
		const p = page([A, B], BAR);
		p.optBtn.focus();
		assert.equal(press(p, "ArrowLeft").result, true);
		assert.equal(p.doc.activeElement, p.optBtn);
		press(p, "ArrowRight");
		assert.equal(p.doc.activeElement, p.made.mark);
		press(p, "ArrowRight");
		assert.equal(p.doc.activeElement, p.made.puzzles);
		p.made.account.focus();
		assert.equal(press(p, "ArrowRight").result, true);
		assert.equal(p.doc.activeElement, p.made.account);
	});

	test("Down from the bar goes back to the box it came up from", () => {
		const p = page([A, B, C], BAR);
		p.made.b.focus();
		press(p, "ArrowUp"); // TO account
		press(p, "ArrowLeft"); // TO analysis, NEARER a
		press(p, "ArrowLeft"); // TO puzzles
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.b);
	});

	test("Down from the bar with no box to go back to goes to the nearest top box", () => {
		const p = page([A, B, C], BAR);
		p.made.mark.focus(); // TAB OR A CLICK, NOT UP
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.a);
		p.made.account.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.b);
		p.optBtn.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.a);
		p.made.b.focus();
		press(p, "ArrowUp"); // REMEMBERS b FROM account
		p.made.mark.focus(); // THEN A CLICK ELSEWHERE IN THE BAR
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.a);
	});

	test("Up on the bar stays on the bar", () => {
		const p = page([A, B], BAR);
		p.made.puzzles.focus();
		assert.equal(press(p, "ArrowUp").result, true);
		assert.equal(p.doc.activeElement, p.made.puzzles);
	});

	test("Escape & Enter on a bar link are left alone, Escape on the menu button still drops the focus", () => {
		const p = page([A, B], BAR);
		p.made.puzzles.focus();
		for (const key of ["Escape", "Enter"]) {
			assert.equal(press(p, key).result, false, key);
			assert.equal(p.doc.activeElement, p.made.puzzles, key);
		}
		p.optBtn.focus();
		assert.equal(press(p, "Escape").result, true);
		assert.equal(p.optBtn.blurred, 1);
		p.optBtn.focus();
		assert.equal(press(p, "Enter").result, false);
	});

	test("on a phone Up goes to the top of the bar, Left & Right go on to the tab bar in screen order", () => {
		const phone = [
			["optBtn", "BUTTON", at(16, 6, 44, 44)],
			["mark", "A", at(70, 6, 120, 44)],
			["account", "A", at(300, 6, 80, 44)],
			["puzzles", "A", at(4, 744, 120, 56)],
			["analysis", "A", at(130, 744, 120, 56)],
		];
		const p = page([["a", at(0, 72, 130, 300), ["box"]]], phone); // CENTRE 65
		p.made.a.focus();
		press(p, "ArrowUp");
		assert.equal(p.doc.activeElement, p.optBtn); // CENTRE 38, NOT THE TAB BAR'S puzzles AT 64
		p.made.account.focus();
		press(p, "ArrowRight");
		assert.equal(p.doc.activeElement, p.made.puzzles);
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.a);
	});
});
