/*
 *  movelistLabels.test.js  --  chess frontend tests
 *	The game review's labels in the move list (movelist/index.js setMoveLabels): a labelled move's cell gets its label, a marked
 *	one its mark & name too, the replay's highlight stays & a new game clears them. The analysis board's side lines are rows of their own.
 *	The list's functions are read from the file & run together over a small fake DOM, like chatKeys.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, cutFunction, strictFunction } = require("../helpers/source.js");
const { MOVELIST } = require("../helpers/movelistRig.js");
const { moveRows, pairCells } = require("../../src/js/gameplay/movelist/rows.js");
const { labelMark, labelName } = require("../../src/js/gameplay/review/view.js");

const NAMES = ["renderRows", "rowItem", "moveCell", "setMoves", "setMoveLabels", "setCurrentPly", "scrollToNewest", "onSideSelect", "onMoveSelect", "pickCell"];

/** A fake element: what the move list touches */
function element(tag) {
	const el = {
		tag, children: [], dataset: {}, attrs: {}, classes: new Set(), textContent: "", title: "", className: "", listeners: {}, style: { setProperty: (name, value) => { el.style[name] = value; } },
		addEventListener: (type, fn) => { el.listeners[type] = fn; },
		classList: { toggle: (name, on) => { if (on) { el.classes.add(name); } else { el.classes.delete(name); } }, contains: (name) => el.className.split(" ").includes(name) },
		setAttribute: (name, value) => { el.attrs[name] = value; },
		removeAttribute: (name) => { delete el.attrs[name]; },
		append: (...kids) => { kids.forEach((kid) => { kid.parent = el; el.children.push(kid); }); },
		replaceChildren: (...kids) => { el.children = []; el.append(...kids); },
		closest: (selector) => (selector === "li" ? (tag === "li" ? el : el.parent) : el.dataset.ply !== undefined || el.dataset.side !== undefined ? el : null),
		scrollIntoView: () => { },
		querySelectorAll: (selector = "") => (tag === "li" ? el.children : el.children.flatMap((row) => row.children))
			.filter((cell) => cell.dataset.ply !== undefined || (selector.includes("data-side") && cell.dataset.side !== undefined)),
		get lastElementChild() { return el.children[el.children.length - 1] || null; },
	};
	return el;
}

/** The list's module, its functions & state in one scope */
function loadList() {
	const grab = (name) => cutFunction(readSrc(MOVELIST), name);
	const rowList = element("ol");
	const document = { activeElement: null, createElement: element, body: { classList: { contains: () => false } } }; // NOT A GAME'S PEEK SHEET (peekMoves): THE ROWS ONLY
	const t = (text) => `t:${text}`; // SHOWS THE TITLE WENT THROUGH t()
	const body = `let moves = [], startFen = null, currentPly = null, labels = [], treeRows = null, sides = [], selectSide = null, selectMove = null; ${NAMES.map(grab).join("\n")} return { ${NAMES.join(", ")} };`;
	const list = strictFunction("rowList", "document", "moveRows", "pairCells", "labelMark", "labelName", "t", "toggleBtn", body)(rowList, document, moveRows, pairCells, labelMark, labelName, t, element("button"));
	const cell = (ply) => rowList.querySelectorAll().find((c) => Number(c.dataset.ply) === ply);
	return { list, cell, rowList };
}

test("a labelled move gets its label, mark and title; an unlabelled one gets none", () => {
	const { list, cell } = loadList();
	list.setMoves(["e4", "e5", "Qh5"]);
	list.setMoveLabels(["best", "", "blunder"]);
	assert.equal(cell(1).dataset.label, "best");
	assert.equal(cell(1).dataset.mark, undefined);
	assert.equal(cell(1).title, "");
	assert.equal(cell(2).dataset.label, undefined);
	assert.equal(cell(2).dataset.mark, undefined);
	assert.equal(cell(3).dataset.label, "blunder");
	assert.equal(cell(3).dataset.mark, "??");
	assert.equal(cell(3).title, "t:Blunder");
});

test("the current ply keeps its highlight after labels are set", () => {
	const { list, cell } = loadList();
	list.setMoves(["e4", "e5", "Qh5"]);
	list.setCurrentPly(2);
	list.setMoveLabels(["best", "mistake", "inaccuracy"]);
	assert.ok(cell(2).classes.has("current"));
	assert.equal(cell(2).attrs["aria-current"], "true");
	assert.equal(cell(2).dataset.mark, "?");
});

test("null or an empty list clears the labels", () => {
	for (const empty of [null, []]) {
		const { list, cell } = loadList();
		list.setMoves(["e4", "e5"]);
		list.setMoveLabels(["mistake", "blunder"]);
		list.setMoveLabels(empty);
		assert.equal(cell(1).dataset.label, undefined);
		assert.equal(cell(2).dataset.mark, undefined);
	}
});

test("setMoves clears the labels", () => {
	const { list, cell } = loadList();
	list.setMoves(["e4", "e5"]);
	list.setMoveLabels(["mistake", "blunder"]);
	list.setMoves(["d4", "d5"]);
	assert.equal(cell(1).dataset.label, undefined);
	assert.equal(cell(2).dataset.label, undefined);
	assert.equal(cell(2).title, "");
});

test("the analysis board's side lines are rows of their own, a pick goes to the ply or to the move's position", () => {
	const { list, rowList } = loadList();
	const [e5, c5, nf3] = ["e5", "c5", "Nf3"].map((name) => ({ name }));
	const picked = [];
	list.onMoveSelect((ply) => picked.push(ply));
	list.onSideSelect((position) => picked.push(position.name));
	list.setMoves(["e4", "e5"], undefined, [
		{ number: 1, cells: [{ text: "e4", ply: 1, position: {} }, { text: "e5", ply: 2, position: e5 }] },
		{ level: 1, cells: [{ text: "1... c5", ply: null, position: c5 }, { text: "2. Nf3", ply: null, position: nf3 }] },
	]);
	const [pair, side] = rowList.children;
	assert.deepEqual(pair.children.map((cell) => cell.textContent), ["1.", "e4", "e5"]);
	assert.deepEqual(side.children.map((cell) => cell.textContent), ["t:Side line: ", "1... c5", "2. Nf3"]);
	assert.equal(side.children[0].className, "srOnly");
	assert.deepEqual([side.className, side.style["--level"]], ["side", 1]);
	const event = (target, key) => ({ target, key, preventDefault() { }, stopPropagation() { } });
	rowList.listeners.click(event(pair.children[1]));
	rowList.listeners.click(event(side.children[2]));
	rowList.listeners.click(event(side.children[0])); // THE HIDDEN WORDS ARE NO MOVE
	rowList.listeners.keydown(event(pair, "Enter")); // A PAIR'S LAST MOVE
	rowList.listeners.keydown(event(side, " ")); // A SIDE LINE'S FIRST
	assert.deepEqual(picked, [1, "Nf3", 2, "c5"]);
	list.setMoves(["d4"]);
	assert.deepEqual(rowList.children.map((row) => row.children.map((cell) => cell.textContent)), [["1.", "d4", ""]], "a game's list has none");
});
