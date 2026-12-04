// homeLedger.test.js: Home's ledger lines (ledger.js): which line is open, numbering, hiding empty sections, touch close, hover preview, keeping the open line across a redraw.
// NO DOM LIBRARY HERE, SO A SMALL FAKE DOM BELOW: ELEMENTS, SIMPLE SELECTORS (tag, .class, #id, [attr], [attr=value], COMMA LISTS), BUBBLING EVENTS
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

function parse(sel) {
	return sel.split(",").map((part) => {
		const want = { classes: [], attrs: [] };
		for (const m of part.trim().matchAll(/\[([\w-]+)(?:=([\w-]+))?\]|([a-z]+)|\.([\w-]+)|#([\w-]+)/g)) {
			if (m[1]) { want.attrs.push([m[1], m[2]]); } else if (m[3]) { want.tag = m[3]; } else if (m[4]) { want.classes.push(m[4]); } else { want.id = m[5]; }
		}
		return want;
	});
}

class El {
	constructor(tag, attrs = {}, children = []) {
		this.tagName = tag.toUpperCase();
		this.attrs = new Map();
		this.classes = new Set();
		this.listeners = {};
		this.children = [];
		this.parentNode = null;
		this.textContent = "";
		for (const [k, v] of Object.entries(attrs)) { this.setAttribute(k, v); }
		for (const c of children) { this.append(c); }
		const el = this;
		this.classList = {
			contains: (c) => el.classes.has(c),
			add: (c) => el.classes.add(c),
			remove: (c) => el.classes.delete(c),
			toggle: (c, on) => { if (on ?? !el.classes.has(c)) { el.classes.add(c); } else { el.classes.delete(c); } return el.classes.has(c); },
		};
	}
	setAttribute(k, v) { if (k === "class") { String(v).split(/\s+/).filter(Boolean).forEach((c) => this.classes.add(c)); } else { this.attrs.set(k, String(v)); } }
	getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
	hasAttribute(k) { return this.attrs.has(k); }
	removeAttribute(k) { this.attrs.delete(k); }
	get id() { return this.getAttribute("id") || ""; }
	get hidden() { return this.attrs.has("hidden"); }
	get disabled() { return this.attrs.has("disabled"); }
	get type() { return this.getAttribute("type") || ""; }
	set hidden(v) { if (v) { this.attrs.set("hidden", ""); } else { this.attrs.delete("hidden"); } }
	append(c) { c.parentNode = this; this.children.push(c); }
	replaceChildren(...cs) { this.children.forEach((c) => { c.parentNode = null; }); this.children = []; cs.forEach((c) => this.append(c)); }
	getBoundingClientRect() { return { top: this.top ? this.top() : 0 }; } // A TEST SETS el.top = () => px
	matches(sel) {
		return parse(sel).some((w) => (!w.tag || w.tag.toUpperCase() === this.tagName) && (!w.id || w.id === this.id) && w.classes.every((c) => this.classes.has(c)) && w.attrs.every(([a, v]) => this.attrs.has(a) && (v === undefined || this.attrs.get(a) === v)));
	}
	closest(sel) { for (let n = this; n && n.matches; n = n.parentNode) { if (n.matches(sel)) { return n; } } return null; }
	*walk() { for (const c of this.children) { yield c; yield* c.walk(); } }
	querySelectorAll(sel) { return new Set([...this.walk()].filter((n) => n.matches(sel))); } // ITERABLE BUT NOT AN ARRAY, LIKE A NodeList
	querySelector(sel) { return [...this.querySelectorAll(sel)][0] || null; }
	contains(n) { for (; n; n = n.parentNode) { if (n === this) { return true; } } return false; }
	addEventListener(type, f) { (this.listeners[type] ||= []).push(f); }
	focus() { global.document.activeElement = this; }
	fire(type, props = {}) {
		const path = [];
		for (let n = this; n; n = n.parentNode) { path.push(n); }
		const event = { type, target: this, preventDefault() {}, composedPath: () => path, ...props };
		const bubbles = !["pointerenter", "pointerleave"].includes(type);
		for (const n of bubbles ? path : [this]) { (n.listeners[type] || []).forEach((f) => f(event)); } // THE PATH IS FIXED AT DISPATCH, AS IN A REAL DOM
		return event;
	}
}
const h = (tag, attrs, ...children) => new El(tag, attrs, children);

// A LINE AS IN THE MARKUP CONTRACT: WITH SETTINGS (id + lnSet) OR A GAME LINE (data-game-id, NO lnSet)
function line(id, { exp, game, hidden } = {}) {
	const attrs = { class: "box ln", tabindex: "-1" };
	if (game) { attrs["data-game-id"] = game; attrs["data-line"] = "game"; } else { attrs.id = id; }
	if (exp) { attrs["data-exp"] = ""; }
	if (hidden) { attrs.hidden = ""; }
	const head = game ? h("button", { class: "lnHead" }) : h("button", { class: "lnHead", "aria-expanded": "false" });
	const kids = [h("span", { class: "lnNo spec" }), head, h("div", { class: "lnAct" }, h("button", { "data-open": "" }))];
	if (!game) { kids.push(h("div", { class: "lnSet", hidden: "" }, h("input", { id: `${id}Field` }))); }
	return h(game ? "li" : "div", attrs, ...kids);
}

let L, root, body;
function page(...sections) {
	root = h("section", { id: "ledger" }, ...sections);
	body = h("body", {}, root, h("p", { id: "outside" }));
	const doc = h("html", {}, body);
	doc.body = body;
	global.document = doc;
}

beforeEach(async () => {
	L ??= await import("../../src/js/pages/home/ledger.js");
	page(h("section", { class: "sec" }, line("a"), line("b")));
});

test("nextOpen closes on the same id and switches to another", () => {
	assert.equal(L.nextOpen("a", "a"), null);
	assert.equal(L.nextOpen("a", "b"), "b");
	assert.equal(L.nextOpen(null, "b"), "b");
});

test("numberLines skips hidden lines and numbers experimental lines on their own", () => {
	page(h("section", {}, line("a"), line("x", { hidden: true }), line("b")), h("section", { hidden: "" }, line("y")), h("section", {}, line("c", { exp: true })));
	L.numberLines(root);
	const no = (id) => root.querySelector(`#${id}`).querySelector(".lnNo").textContent;
	assert.equal(no("a"), "No. 01");
	assert.equal(no("b"), "No. 02");
	assert.equal(no("c"), "Exp. 01");
	assert.equal(no("y"), "", "a line in a hidden section is not numbered");
});

test("hideEmptySections hides a section whose only li is hidden, and shows it again once one is visible", () => {
	const item = h("li", { hidden: "" });
	const sec = h("section", { "data-hide-empty": "" }, h("ul", {}, item));
	const full = h("section", { "data-hide-empty": "" }, line("a"));
	page(sec, full);
	L.hideEmptySections(root);
	assert.equal(sec.hidden, true);
	assert.equal(full.hidden, false);
	item.hidden = false;
	L.hideEmptySections(root);
	assert.equal(sec.hidden, false);
});

test("hideEmptySections keeps a section with no visible line shown while a status message in it has text", () => {
	const note = h("p", { role: "status" });
	const sec = h("section", { "data-hide-empty": "" }, h("ul", {}, h("li", { hidden: "" })), note);
	page(sec);
	L.hideEmptySections(root);
	assert.equal(sec.hidden, true, "empty note: hidden");
	note.textContent = "That invite was cancelled";
	L.hideEmptySections(root);
	assert.equal(sec.hidden, false);
	note.hidden = true;
	L.hideEmptySections(root);
	assert.equal(sec.hidden, true, "a hidden note does not count");
});

test("closing a line puts back a button asking Are you sure?", async () => {
	const { confirmPress } = await import("../../src/js/pages/utils/confirm.js");
	const a = root.querySelector("#a");
	const btn = h("button");
	btn.textContent = "Forfeit";
	L.openLine(a);
	confirmPress(btn);
	assert.notEqual(btn.textContent, "Forfeit");
	L.openLine(null);
	assert.equal(btn.textContent, "Forfeit");
});

test("opening line B closes line A and sets aria-expanded and the settings on both", () => {
	const a = root.querySelector("#a"), b = root.querySelector("#b");
	L.openLine(a);
	assert.ok(a.classList.contains("on"));
	assert.equal(a.querySelector(".lnHead").getAttribute("aria-expanded"), "true");
	assert.equal(a.querySelector(".lnSet").hidden, false);
	L.openLine(b);
	assert.ok(!a.classList.contains("on"));
	assert.equal(a.querySelector(".lnHead").getAttribute("aria-expanded"), "false");
	assert.equal(a.querySelector(".lnSet").hidden, true);
	assert.ok(b.classList.contains("on"));
	assert.equal(b.querySelector(".lnHead").getAttribute("aria-expanded"), "true");
	L.openLine(null);
	assert.ok(!b.classList.contains("on"));
});

test("a click on a line head opens it and a second click closes it", () => {
	L.startLedger({ root, onPreview() {} });
	const a = root.querySelector("#a");
	a.querySelector(".lnHead").fire("click");
	assert.ok(a.classList.contains("on"));
	a.querySelector(".lnHead").fire("click");
	assert.ok(!a.classList.contains("on"));
});

test("a data-open button opens its line and focuses the first field", () => {
	L.startLedger({ root, onPreview() {} });
	const b = root.querySelector("#b");
	b.querySelector("[data-open]").fire("click");
	assert.ok(b.classList.contains("on"));
	assert.equal(globalThis.document.activeElement, b.querySelector("#bField"));
});

test("a data-open button skips hidden and disabled fields when it focuses", () => {
	L.startLedger({ root, onPreview() {} });
	const b = root.querySelector("#b");
	const set = b.querySelector(".lnSet");
	set.replaceChildren(h("input", { type: "hidden" }), h("button", { disabled: "" }), h("div", { hidden: "" }, h("button", { id: "pick" })), h("select", { hidden: "" }), h("input", { id: "want" }));
	b.querySelector("[data-open]").fire("click");
	assert.equal(globalThis.document.activeElement, b.querySelector("#want"));
});

test("opening a line by its head or a data-open button previews it", () => {
	const seen = [];
	L.startLedger({ root, onPreview: (ln) => seen.push(ln) });
	const a = root.querySelector("#a"), b = root.querySelector("#b");
	a.querySelector(".lnHead").fire("click");
	assert.equal(seen.at(-1), a);
	b.querySelector("[data-open]").fire("click");
	assert.equal(seen.at(-1), b);
});

test("a tap outside the open line closes it on the click; a tap inside it, a mouse click outside or a scroll does not", () => {
	L.startLedger({ root, onPreview() {} });
	const a = root.querySelector("#a"), b = root.querySelector("#b");
	const tap = (el, pointerType = "touch") => { el.fire("pointerdown", { pointerType }); el.fire("click"); };
	L.openLine(a);
	tap(a.querySelector("#aField"));
	assert.ok(a.classList.contains("on"), "tap inside");
	tap(body.querySelector("#outside"), "mouse");
	assert.ok(a.classList.contains("on"), "mouse click outside");
	body.fire("pointerdown", { pointerType: "touch" });
	body.fire("pointercancel", { pointerType: "touch" }); // THE BROWSER TAKES OVER TO SCROLL
	assert.ok(a.classList.contains("on"), "a finger scroll sends no click");
	body.querySelector("#outside").fire("click");
	assert.ok(a.classList.contains("on"), "a keyboard click after a scroll is not a tap");
	tap(body.querySelector("#outside"));
	assert.ok(!a.classList.contains("on"), "tap outside");
	L.openLine(a);
	tap(b.querySelector(".lnHead"));
	assert.ok(b.classList.contains("on") && !a.classList.contains("on"), "a tap on another line's head opens that line");
	tap(b.querySelector("#bField"));
	body.querySelector("#outside").fire("click");
	assert.ok(b.classList.contains("on"), "a keyboard click after a tap inside is not a tap");
});

test("a tap on a dropdown option that removes itself from the open line on its click leaves the line open", () => {
	L.startLedger({ root, onPreview() {} });
	const a = root.querySelector("#a");
	const list = h("ul", { role: "listbox" });
	const option = h("li", { role: "option" });
	list.append(option);
	option.addEventListener("click", () => list.replaceChildren()); // AS dropdown.js pick -> close DOES
	a.querySelector(".lnSet").append(list);
	L.openLine(a);
	option.fire("pointerdown", { pointerType: "touch" });
	option.fire("click");
	assert.equal(option.parentNode, null, "the option is detached by its own click");
	assert.ok(a.classList.contains("on"));
});

test("opening a line that closes an open line above it scrolls by its move, so it stays under the pointer", () => {
	const scrolls = [];
	global.window = { scrollBy: (o) => scrolls.push(o) };
	L.startLedger({ root, onPreview() {} });
	const a = root.querySelector("#a"), b = root.querySelector("#b");
	a.top = () => 100;
	b.top = () => (a.classList.contains("on") ? 500 : 200); // A'S SETTINGS PUSH B DOWN 300PX
	L.openLine(a);
	b.querySelector(".lnHead").fire("click");
	assert.ok(b.classList.contains("on"));
	assert.deepEqual(scrolls, [{ top: -300, behavior: "instant" }], "no smooth scroll: it must not move under the pointer");
	L.openLine(a);
	b.querySelector("[data-open]").fire("click");
	assert.equal(scrolls.length, 2, "the data-open button keeps its place too");
	b.querySelector(".lnHead").fire("click");
	a.querySelector(".lnHead").fire("click");
	assert.equal(scrolls.length, 2, "closing a line or opening one with nothing above it closing does not scroll");
	delete global.window;
});

test("hover and focus preview a line without opening it; leaving the ledger previews the open line", () => {
	const seen = [];
	L.startLedger({ root, onPreview: (ln) => seen.push(ln) });
	const a = root.querySelector("#a"), b = root.querySelector("#b");
	b.querySelector(".lnHead").fire("pointerover", { pointerType: "mouse" });
	assert.deepEqual(seen, [b]);
	assert.ok(!b.classList.contains("on"));
	b.querySelector(".lnHead").fire("pointerover", { pointerType: "touch" });
	assert.deepEqual(seen, [b], "touch does not preview on hover");
	a.querySelector("#aField").fire("focusin");
	assert.deepEqual(seen, [b, a]);
	a.querySelector(".lnHead").fire("focusin");
	assert.deepEqual(seen, [b, a], "focus moving inside the same line does not preview again");
	b.querySelector(".lnHead").fire("focusin");
	assert.deepEqual(seen, [b, a, b]);
	root.fire("pointerleave", { pointerType: "mouse" });
	assert.equal(seen.at(-1), a, "nothing open: the first visible line");
	L.openLine(b);
	root.fire("pointerleave", { pointerType: "mouse" });
	assert.equal(seen.at(-1), b);
	const before = seen.length;
	L.openLine(null);
	root.fire("pointerleave", { pointerType: "touch" });
	assert.equal(seen.length, before, "a touch pointerleave does not reset the preview");
});

test("Escape on an open line's head closes it", () => {
	L.startLedger({ root, onPreview() {} });
	const a = root.querySelector("#a");
	L.openLine(a);
	a.querySelector("#aField").fire("keydown", { key: "Escape" });
	assert.ok(a.classList.contains("on"), "Escape in a field leaves the line open");
	a.querySelector(".lnHead").fire("keydown", { key: "Escape" });
	assert.ok(!a.classList.contains("on"));
});

test("restoreSelected re-opens a game line re-created with the same data-game-id, and a line by id", () => {
	const list = h("ul", {}, line(null, { game: "g1" }), line(null, { game: "g2" }));
	page(h("section", {}, list, line("a")));
	L.openLine(list.children[1]);
	const key = L.selectedKey();
	list.replaceChildren(line(null, { game: "g1" }), line(null, { game: "g2" })); // THE REDRAW
	assert.equal(L.selectedKey(), null);
	L.restoreSelected(key);
	assert.ok(list.children[1].classList.contains("on"));
	L.openLine(root.querySelector("#a"));
	const byId = L.selectedKey();
	L.openLine(null);
	L.restoreSelected(byId);
	assert.ok(root.querySelector("#a").classList.contains("on"));
	L.restoreSelected(null);
	assert.ok(root.querySelector("#a").classList.contains("on"), "no key leaves things as they are");
});

test("restoreSelected tells an invite line from a game line with the same data-game-id", () => {
	const invite = () => { const ln = line(null, { game: "g1" }); ln.setAttribute("data-line", "invite"); return ln; };
	const list = h("ul", {}, line(null, { game: "g1" }), invite());
	page(h("section", {}, list));
	L.openLine(list.children[1]);
	const key = L.selectedKey();
	list.replaceChildren(line(null, { game: "g1" }), invite());
	L.restoreSelected(key);
	assert.ok(list.children[1].classList.contains("on"));
	assert.ok(!list.children[0].classList.contains("on"));
});
