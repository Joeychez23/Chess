/*
 *  boxNavBar.test.js  --  chess server tests
 *	The box navigation (client/src/js/pages/utils/boxNav.js) in bar mode: the site bar is the keyboard's top row
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { boxKeys, rowsOf, sideStep } = require("../../../client/src/js/pages/utils/boxNav.js");

const at = (left, top, w = 100, h = 100) => ({ left, top, right: left + w, bottom: top + h });

// A PAGE OF FAKE ELEMENTS: A BAR OF LINKS ACROSS THE TOP, THEN THE BOXES. bar IS [[name, rect]], boxes IS [[name, rect]]
function page(bar, boxes, { wide = true, barPage = true } = {}) {
	const body = { tagName: "BODY", classList: { contains: (c) => barPage && c == "barPage" } };
	const doc = { activeElement: body, body };
	const made = {};
	function make(name, tag, rect, classes = []) {
		const fake = {
			name, tagName: tag, dataset: {}, hidden: false,
			classList: { contains: (c) => classes.includes(c) },
			getBoundingClientRect: () => rect,
			getClientRects: () => (fake.hidden ? [] : [rect]),
			closest: () => null,
			focus() { doc.activeElement = fake; },
			blur() { if (doc.activeElement == fake) { doc.activeElement = body; } },
			scrollIntoView() {},
		};
		made[name] = fake;
		return fake;
	}
	const links = bar.map(([name, rect]) => make(name, "A", rect));
	const tops = boxes.map(([name, rect]) => {
		const box = make(name, "DIV", rect, ["box"]);
		box.querySelectorAll = () => [];
		box.contains = (el) => el == box;
		return box;
	});
	doc.querySelectorAll = () => tops;
	doc.getElementById = (id) => (id == "menuContainer" ? { querySelectorAll: () => links } : null);
	const optBtn = make("optBtn", "BUTTON", at(900, 10, 40, 40));
	global.document = doc;
	global.window = {
		innerWidth: wide ? 1200 : 600, innerHeight: 800, scrollTo() {},
		matchMedia: (query) => ({ matches: query.includes("min-width: 900px") && wide }),
	};
	return { doc, made, optBtn, body };
}

function press(p, key) {
	const e = { key, prevented: false, preventDefault() { this.prevented = true; }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
	e.result = boxKeys(e, key, p.optBtn);
	return e;
}

const BAR = [["home", at(0, 0, 80, 40)], ["games", at(100, 0, 80, 40)], ["puzzles", at(200, 0, 80, 40)], ["settings", at(1000, 0, 80, 40)]];
const BOXES = [["left", at(0, 100, 500, 300)], ["right", at(600, 100, 500, 300)], ["low", at(0, 500, 500, 300)]];

describe("the bar as the top row", () => {
	test("the bar is one row above the boxes and Left/Right move along it", () => {
		const rects = Object.fromEntries([...BAR, ...BOXES]);
		const rows = rowsOf(Object.keys(rects), (el) => rects[el]);
		assert.deepEqual(rows[0], ["home", "games", "puzzles", "settings"]);
		assert.equal(sideStep(rows[0], "games", "ArrowRight"), "puzzles");
	});

	test("ArrowUp from a top box goes to the nearest bar item, not the menu button", () => {
		const p = page(BAR, BOXES);
		p.made.right.focus();
		const e = press(p, "ArrowUp");
		assert.equal(e.result, true);
		assert.equal(e.prevented, true);
		assert.equal(p.doc.activeElement, p.made.settings); // CLOSEST TO THE RIGHT BOX'S MIDDLE
		p.made.left.focus();
		press(p, "ArrowUp");
		assert.equal(p.doc.activeElement, p.made.puzzles); // MIDDLE 240, THE LEFT BOX'S IS 250
	});

	test("ArrowRight and ArrowLeft move along the bar, skipping hidden items", () => {
		const p = page(BAR, BOXES);
		p.made.puzzles.hidden = true;
		p.made.games.focus();
		assert.equal(press(p, "ArrowRight").result, true);
		assert.equal(p.doc.activeElement, p.made.settings);
		press(p, "ArrowLeft");
		assert.equal(p.doc.activeElement, p.made.games);
	});

	test("ArrowDown from the bar returns to the page", () => {
		const p = page(BAR, BOXES);
		p.made.settings.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.right);
		p.made.home.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.left);
	});

	test("Up into the bar then Down comes back to the same box, even when another box is nearer that item", () => {
		const p = page(BAR, BOXES);
		p.made.left.focus();
		press(p, "ArrowUp"); // TO puzzles (MIDDLE 240)
		p.made.puzzles.focus();
		press(p, "ArrowDown");
		assert.equal(p.doc.activeElement, p.made.left);
		const q = page([["only", at(540, 0, 40, 40)]], BOXES); // ONE ITEM, NEARER THE RIGHT BOX (MIDDLE 560 vs 650)
		q.made.left.focus();
		press(q, "ArrowUp");
		assert.equal(q.doc.activeElement, q.made.only);
		press(q, "ArrowDown");
		assert.equal(q.doc.activeElement, q.made.left, "back to the box it came from, not the nearest");
	});

	test("Enter on a bar item is left to the browser", () => {
		const p = page(BAR, BOXES);
		p.made.games.focus();
		const e = press(p, "Enter");
		assert.equal(e.result, false);
		assert.equal(e.prevented, false);
		assert.equal(p.doc.activeElement, p.made.games);
	});

	test("a key with nothing focused goes to the first bar item", () => {
		const p = page(BAR, BOXES);
		assert.equal(press(p, "ArrowDown").result, true);
		assert.equal(p.doc.activeElement, p.made.home);
	});

	test("outside bar mode (narrow, or not a bar page) the menu button is in the top row, not the bar", () => {
		for (const options of [{ wide: false }, { barPage: false }]) {
			const p = page(BAR, BOXES, options);
			p.made.left.focus();
			press(p, "ArrowLeft"); // THE MENU BUTTON IS LAST IN THE ROW BESIDE IT, SO LEFT LOOPS TO IT
			assert.equal(p.doc.activeElement, p.optBtn, JSON.stringify(options));
		}
	});
});
