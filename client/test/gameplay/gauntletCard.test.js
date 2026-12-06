// THE BOX ROW, THE RESULT CARD & THE RANGE & LENGTH LISTS, DRAWN INTO A SMALL FAKE DOCUMENT (THE REPO HAS NO DOM LIBRARY)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { drawBoxes, drawCard, fillRangeSelect, fillLengthSelect } = require("../../src/js/gameplay/puzzle/card.js");

function makeEl(tag) {
	const el = {
		tagName: tag.toUpperCase(), children: [], dataset: {}, attrs: {}, className: "", ownText: "",
		get classList() {
			const list = () => el.className.split(/\s+/).filter(Boolean);
			return {
				add: (...names) => { el.className = [...new Set(list().concat(names))].join(" "); },
				remove: (...names) => { el.className = list().filter((n) => !names.includes(n)).join(" "); },
				toggle: (name, on) => { if (on) { el.classList.add(name); } else { el.classList.remove(name); } },
				contains: (name) => list().includes(name),
			};
		},
		get textContent() { return el.ownText + el.children.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); },
		set textContent(text) { el.ownText = String(text); el.children = []; },
		setAttribute(name, value) { el.attrs[name] = String(value); },
		getAttribute(name) { return name in el.attrs ? el.attrs[name] : null; },
		hasAttribute(name) { return name in el.attrs; },
		removeAttribute(name) { delete el.attrs[name]; },
		append(...nodes) { el.children.push(...nodes); },
		replaceChildren(...nodes) { el.ownText = ""; el.children = nodes; },
	};
	return el;
}
const doc = { createElement: makeEl };
const t = (text, vars) => text.replace(/\{(\w+)\}/g, (slot, name) => (vars && name in vars ? String(vars[name]) : slot));
const find = (el, tag) => (el.tagName === tag ? el : el.children.filter((c) => typeof c !== "string").map((c) => find(c, tag)).find(Boolean));

test("drawBoxes draws one item a box: decided ones by class with no text, unplayed ones by number", () => {
	const el = makeEl("ol");
	drawBoxes(el, { boxes: ["solved", "missed"], length: 5, current: 2 }, {}, doc);
	assert.equal(el.children.length, 5);
	const [first, second, third, , fifth] = el.children;
	assert.equal(first.tagName, "LI");
	assert.ok(first.classList.contains("gauntletBox"));
	assert.ok(first.classList.contains("solved"));
	assert.equal(first.textContent, "");
	assert.equal(first.getAttribute("aria-label"), "Box 1: solved");
	assert.ok(second.classList.contains("missed"));
	assert.equal(second.getAttribute("aria-label"), "Box 2: missed");
	assert.equal(third.textContent, "3");
	assert.equal(third.getAttribute("aria-current"), "step");
	assert.equal(third.getAttribute("aria-label"), "Box 3: current");
	assert.equal(fifth.textContent, "5");
	assert.equal(fifth.getAttribute("aria-label"), "Box 5: not played");
	assert.equal(fifth.getAttribute("aria-current"), null);
	assert.ok(el.classList.contains("gauntletBoxes"));
});

test("drawBoxes marks a decided current box with its result and current", () => {
	const el = makeEl("ol");
	drawBoxes(el, { boxes: ["solved", "missed"], length: 5, current: 1 }, {}, doc);
	assert.equal(el.children[1].getAttribute("aria-current"), "step");
	assert.equal(el.children[1].getAttribute("aria-label"), "Box 2: missed, current");
});

test("drawBoxes draws 50 boxes, and drawing twice doesn't double them", () => {
	const el = makeEl("ol");
	drawBoxes(el, { boxes: [], length: 50, current: 0 }, {}, doc);
	assert.equal(el.children.length, 50);
	drawBoxes(el, { boxes: ["solved"], length: 50, current: 1 }, {}, doc);
	assert.equal(el.children.length, 50);
});

test("drawBoxes small adds the class and leaves the numbers out", () => {
	const el = makeEl("ol");
	drawBoxes(el, { boxes: ["solved"], length: 5 }, { small: true }, doc);
	assert.ok(el.classList.contains("small"));
	assert.equal(el.children[3].textContent, "");
	assert.equal(el.children[3].getAttribute("aria-label"), "Box 4: not played");
	drawBoxes(el, { boxes: ["solved"], length: 5 }, {}, doc);
	assert.ok(!el.classList.contains("small"));
});

test("drawCard shows the card line, the boxes, the accuracy, the length and the date", () => {
	const el = makeEl("article");
	const completedAt = Date.UTC(2026, 11, 6, 12);
	const card = { id: "1-a", min: 1400, max: 1600, theme: "fork", length: 10, accuracy: 80, completedAt, saved: false,
		boxes: ["solved", "solved", "missed", "solved", "solved", "solved", "solved", "solved", "forfeited", "forfeited"] };
	drawCard(el, card, t, doc);
	const text = el.textContent;
	assert.match(text, /Fork · 1400-1600/);
	assert.match(text, /80%/);
	assert.match(text, /10 puzzles/);
	assert.ok(el.classList.contains("gauntletCard"));
	const time = find(el, "TIME");
	assert.equal(time.getAttribute("datetime"), new Date(completedAt).toISOString());
	const boxes = find(el, "OL");
	assert.equal(boxes.children.length, 10);
	assert.ok(boxes.children[8].classList.contains("forfeited"));
	assert.equal(boxes.children[8].getAttribute("aria-label"), "Box 9: forfeited");
	assert.equal(boxes.getAttribute("aria-label"), "7 of 10 solved on the first try");
	drawCard(el, card, t, doc);
	assert.equal(el.textContent, text);
});

test("fillRangeSelect lists every range by its label, 1400-1600 chosen", () => {
	const select = makeEl("select");
	fillRangeSelect(select, t, doc);
	assert.equal(select.children.length, 12);
	assert.equal(select.children[0].value, "600-800");
	assert.equal(select.children[0].textContent, "Under 800");
	assert.equal(select.children[11].textContent, "2800+");
	assert.equal(select.value, "1400-1600");
});

test("fillLengthSelect lists the lengths, 10 chosen", () => {
	const select = makeEl("select");
	fillLengthSelect(select, doc);
	assert.deepEqual(select.children.map((o) => o.value), ["5", "10", "25", "50"]);
	assert.equal(select.value, "10");
});
