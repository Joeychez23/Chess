/*
 *  dock.test.js  --  chess frontend tests
 *	The dock (gameplay/layout/dock.js): in the board-on-the-left layout the clocks, prompts & status lines move into the side panel's
 *	slots, & go back where they were when the layout ends. In two columns each list gets its title. Plain stand-in nodes, no DOM
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

/** A parent that keeps its children in order, like the DOM: adding a node takes it out of its old parent */
function parent(name) {
	const node = { name, children: [] };
	const take = (el) => {
		if (el.parentNode) {
			const old = el.parentNode.children;
			old.splice(old.indexOf(el), 1);
			el.parentNode.relink();
		}
	};
	node.relink = () => node.children.forEach((child, i) => { child.parentNode = node; child.nextSibling = node.children[i + 1] || null; });
	node.append = (el) => { take(el); node.children.push(el); node.relink(); };
	node.insertBefore = (el, ref) => {
		take(el);
		const at = ref ? node.children.indexOf(ref) : -1;
		node.children.splice(at === -1 ? node.children.length : at, 0, el);
		node.relink();
	};
	return node;
}

/** An element with an inline style */
const element = (name) => ({ name, parentNode: null, nextSibling: null, style: { left: "", right: "", top: "", bottom: "" } });

let dockModule;
let page;
let slots;
beforeEach(() => {
	delete require.cache[require.resolve("../../src/js/gameplay/layout/dock.js")];
	page = parent("body");
	slots = { "#clockSlot": parent("clockSlot"), "#statusSlot": parent("statusSlot") };
	const classes = new Set();
	globalThis.document = {
		querySelector: (selector) => slots[selector] || null,
		getElementById: () => null, // NO PAGE ELEMENTS: syncDock'S OWN MAP IS EMPTY, setDock GIVES IT PAIRS
		body: { classList: { contains: (name) => classes.has(name), add: (name) => classes.add(name), remove: (name) => classes.delete(name) } },
	};
	dockModule = require("../../src/js/gameplay/layout/dock.js");
});

test("dock moves each element into its slot, in order", () => {
	const a = element("a"), b = element("b"), c = element("c");
	[a, b, c].forEach((el) => page.append(el));
	dockModule.dock({ "#clockSlot": [a], "#statusSlot": [b, c] });
	assert.deepEqual(slots["#clockSlot"].children.map((el) => el.name), ["a"]);
	assert.deepEqual(slots["#statusSlot"].children.map((el) => el.name), ["b", "c"]);
	assert.equal(page.children.length, 0);
});

test("undock puts every element back before the same sibling", () => {
	const a = element("a"), b = element("b"), c = element("c"), d = element("d");
	[a, b, c, d].forEach((el) => page.append(el));
	dockModule.dock({ "#statusSlot": [a, c] });
	assert.deepEqual(page.children.map((el) => el.name), ["b", "d"]);
	dockModule.undock();
	assert.deepEqual(page.children.map((el) => el.name), ["a", "b", "c", "d"]);
	assert.equal(slots["#statusSlot"].children.length, 0);
});

test("undock puts back two docked neighbours in their order", () => {
	const a = element("a"), b = element("b"), c = element("c");
	[a, b, c].forEach((el) => page.append(el));
	dockModule.dock({ "#statusSlot": [a, b] });
	dockModule.undock();
	assert.deepEqual(page.children.map((el) => el.name), ["a", "b", "c"]);
});

test("a second dock or undock changes nothing", () => {
	const a = element("a"), b = element("b");
	[a, b].forEach((el) => page.append(el));
	dockModule.dock({ "#clockSlot": [a] });
	dockModule.dock({ "#clockSlot": [a] });
	assert.deepEqual(slots["#clockSlot"].children.map((el) => el.name), ["a"]);
	dockModule.undock();
	dockModule.undock();
	assert.deepEqual(page.children.map((el) => el.name), ["a", "b"]);
});

test("undock clears left, right, top and bottom from each element's inline style", () => {
	const a = element("a");
	page.append(a);
	Object.assign(a.style, { left: "4px", right: "10px", top: "20px", bottom: "30px" });
	dockModule.dock({ "#clockSlot": [a] });
	dockModule.undock();
	assert.deepEqual(a.style, { left: "", right: "", top: "", bottom: "" });
});

test("a slot that isn't on the page leaves its elements where they are", () => {
	const a = element("a");
	page.append(a);
	dockModule.dock({ "#missing": [a] });
	assert.equal(a.parentNode, page);
	dockModule.undock();
	assert.equal(a.parentNode, page);
});

test("syncDock docks while body.boardLeft is on and undocks once it is off; setDock adds a pair", () => {
	const a = element("a"), b = element("b");
	[a, b].forEach((el) => page.append(el));
	dockModule.setDock("#clockSlot", a);
	dockModule.syncDock();
	assert.equal(a.parentNode, page); // NOT THE LAYOUT
	globalThis.document.body.classList.add("boardLeft");
	dockModule.syncDock();
	assert.equal(a.parentNode, slots["#clockSlot"]);
	dockModule.setDock("#statusSlot", b); // ADDED WHILE DOCKED: THE NEXT SYNC DOCKS IT TOO
	dockModule.syncDock();
	assert.equal(b.parentNode, slots["#statusSlot"]);
	globalThis.document.body.classList.remove("boardLeft");
	dockModule.syncDock();
	assert.deepEqual(page.children.map((el) => el.name), ["a", "b"]);
});

test("setDock with no element (a page without it) is ignored", () => {
	dockModule.setDock("#clockSlot", null);
	globalThis.document.body.classList.add("boardLeft");
	assert.doesNotThrow(() => dockModule.syncDock());
});

test("setDock moves a docked element to its new slot at once, and a null slot sends it home", () => {
	const a = element("a"), b = element("b");
	[a, b].forEach((el) => page.append(el));
	globalThis.document.body.classList.add("boardLeft");
	dockModule.setDock("#clockSlot", a);
	assert.equal(a.parentNode, slots["#clockSlot"]);
	dockModule.setDock("#statusSlot", a);
	assert.equal(a.parentNode, slots["#statusSlot"]);
	assert.equal(slots["#clockSlot"].children.length, 0);
	dockModule.setDock(null, a);
	assert.deepEqual(page.children.map((el) => el.name), ["a", "b"]);
	dockModule.syncDock();
	assert.equal(a.parentNode, page, "dropped: no sync docks it again");
});

/** The panel's lists & tabs, with attributes, for the two columns' titles */
function columnsPage() {
	const node = (attrs = {}, extra = {}) => ({
		attrs: { ...attrs }, hidden: false,
		getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; },
		setAttribute(name, value) { this.attrs[name] = String(value); },
		removeAttribute(name) { delete this.attrs[name]; },
		...extra,
	});
	const textNode = (text) => ({ nodeType: 3, textContent: text });
	const classes = new Set(["twoColumns"]);
	const els = {
		moveList: node({}, { classList: { contains: (name) => classes.has(name) } }),
		moveListRows: node({ role: "tabpanel", "aria-labelledby": "moveListToggle" }),
		chatPane: node({ role: "tabpanel", "aria-labelledby": "chatTab" }),
		moveListToggle: node({}, { childNodes: [textNode("Jugadas")] }),
		chatTab: node({}, { childNodes: [textNode("Chat"), { nodeType: 1, textContent: "3" }] }), // ITS UNREAD PILL IS NOT THE TITLE
		botAboutTitle: node({}, { textContent: "" }),
	};
	globalThis.document.getElementById = (id) => els[id] || null;
	return { els, classes };
}

test("two columns: each list gets its tab's words as a title & a group label, and its tab role back after", () => {
	const { els, classes } = columnsPage();
	globalThis.document.body.classList.add("boardLeft");
	dockModule.syncDock();
	assert.equal(els.moveListRows.getAttribute("data-title"), "Jugadas");
	assert.equal(els.moveListRows.getAttribute("role"), "group");
	assert.equal(els.moveListRows.getAttribute("aria-label"), "Jugadas");
	assert.equal(els.moveListRows.getAttribute("aria-labelledby"), null);
	assert.equal(els.chatPane.getAttribute("data-title"), "Chat");
	assert.equal(els.chatPane.getAttribute("aria-label"), "Chat");
	classes.delete("twoColumns");
	dockModule.syncDock();
	assert.deepEqual(els.moveListRows.attrs, { role: "tabpanel", "aria-labelledby": "moveListToggle" });
	assert.deepEqual(els.chatPane.attrs, { role: "tabpanel", "aria-labelledby": "chatTab" });
});

test("two columns need a second column: no chat tab and no bot keeps the tabs; the bot's bio is one", () => {
	const { els } = columnsPage();
	els.chatTab.hidden = true;
	globalThis.document.body.classList.add("boardLeft");
	dockModule.syncDock();
	assert.equal(els.moveListRows.getAttribute("role"), "tabpanel", "analysis, puzzles: one column");
	els.botAboutTitle.textContent = "Ada";
	dockModule.syncDock();
	assert.equal(els.moveListRows.getAttribute("role"), "group");
});

test("the titles go when the panel is hidden, handed to the menu, or the layout ends", () => {
	const { els, classes } = columnsPage();
	globalThis.document.body.classList.add("boardLeft");
	for (const leave of [() => { els.moveList.hidden = true; }, () => classes.add("inMenu"), () => globalThis.document.body.classList.remove("boardLeft")]) {
		els.moveList.hidden = false;
		classes.delete("inMenu");
		globalThis.document.body.classList.add("boardLeft");
		dockModule.syncDock();
		assert.equal(els.moveListRows.getAttribute("role"), "group");
		leave();
		dockModule.syncDock();
		assert.deepEqual(els.moveListRows.attrs, { role: "tabpanel", "aria-labelledby": "moveListToggle" });
	}
});

test("the sheet layout docks only the clocks, into the peek, & crossing between the layouts sends everything home first", () => {
	const clockTop = element("clockTop"), clockBottom = element("clockBottom"), status = element("gameStatus");
	[clockTop, status, clockBottom].forEach((el) => page.append(el));
	const byId = { clockTop, clockBottom, gameStatus: status };
	slots["#panelPeekClocks"] = parent("peekClocks");
	slots["#playerTop [data-slot=clock]"] = parent("topClock");
	slots["#playerBottom [data-slot=clock]"] = parent("bottomClock");
	slots["#panelStatus"] = parent("status");
	globalThis.document.getElementById = (id) => byId[id] || null;
	globalThis.document.body.classList.add("boardLeft");
	globalThis.document.body.classList.add("boardSheet");
	dockModule.syncDock();
	assert.deepEqual(slots["#panelPeekClocks"].children.map((el) => el.name), ["clockTop", "clockBottom"]);
	assert.deepEqual(page.children.map((el) => el.name), ["gameStatus"], "the status line keeps its own place: the closed sheet would hide it");
	globalThis.document.body.classList.remove("boardSheet"); // WIDENED: THE SIDE PANEL
	dockModule.syncDock();
	assert.equal(slots["#panelPeekClocks"].children.length, 0);
	assert.deepEqual(slots["#playerTop [data-slot=clock]"].children.map((el) => el.name), ["clockTop"]);
	assert.deepEqual(slots["#panelStatus"].children.map((el) => el.name), ["gameStatus"]);
	globalThis.document.body.classList.remove("boardLeft");
	dockModule.syncDock();
	assert.deepEqual(page.children.map((el) => el.name), ["clockTop", "gameStatus", "clockBottom"], "everything back in its order");
});
