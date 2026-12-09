/*
 *  movelistLabels.test.js  --  chess frontend tests
 *	The game review's labels in the move list (movelist/index.js setMoveLabels): a labelled move's cell gets its label, a marked
 *	one its mark & name too, the replay's highlight stays & a new game clears them.
 *	The list's functions are read from the file & run together over a small fake DOM, like chatKeys.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { moveRows } = require("../../src/js/gameplay/movelist/rows.js");
const { labelMark, labelName } = require("../../src/js/gameplay/review/view.js");

const FILE = path.join(__dirname, "../../src/js/gameplay/movelist/index.js");
const NAMES = ["renderRows", "setMoves", "setMoveLabels", "setCurrentPly", "scrollToNewest"];

/** A fake element: what the move list touches */
function element(tag) {
	const el = {
		tag, children: [], dataset: {}, attrs: {}, classes: new Set(), textContent: "", title: "",
		classList: { toggle: (name, on) => { if (on) { el.classes.add(name); } else { el.classes.delete(name); } } },
		setAttribute: (name, value) => { el.attrs[name] = value; },
		removeAttribute: (name) => { delete el.attrs[name]; },
		append: (...kids) => { kids.forEach((kid) => { kid.parent = el; el.children.push(kid); }); },
		replaceChildren: (...kids) => { el.children = []; el.append(...kids); },
		closest: () => el.parent,
		scrollIntoView: () => { },
		querySelectorAll: () => el.children.flatMap((row) => row.children).filter((cell) => cell.dataset.ply !== undefined),
		get lastElementChild() { return el.children[el.children.length - 1] || null; },
	};
	return el;
}

/** The list's module, its functions & state in one scope */
function loadList() {
	const source = fs.readFileSync(FILE, "utf8");
	const grab = (name) => {
		const start = source.search(new RegExp(`^(export )?function ${name}\\(`, "m"));
		assert.notEqual(start, -1, `${name} is in movelist/index.js`);
		return source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
	};
	const rowList = element("ol");
	const document = { activeElement: null, createElement: element, body: { classList: { contains: () => false } } }; // NOT A GAME'S PEEK SHEET (peekMoves): THE ROWS ONLY
	const t = (text) => `t:${text}`; // SHOWS THE TITLE WENT THROUGH t()
	const body = `let moves = [], startFen = null, currentPly = null, labels = []; ${NAMES.map(grab).join("\n")} return { ${NAMES.join(", ")} };`;
	const list = new Function("rowList", "document", "moveRows", "labelMark", "labelName", "t", "toggleBtn", body)(rowList, document, moveRows, labelMark, labelName, t, element("button"));
	const cell = (ply) => rowList.querySelectorAll().find((c) => Number(c.dataset.ply) === ply);
	return { list, cell };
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
