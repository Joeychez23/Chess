/*
 *  panelFolds.test.js  --  chess frontend tests
 *	The side panel's folds (gameplay/movelist/folds.js rememberOpen): a <details> opens as it was left, saves "open" or "closed"
 *	on each toggle, and still opens & closes with storage blocked (private mode)
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { rememberOpen } = require("../../src/js/gameplay/movelist/folds.js");

/** A stand-in <details>: toggle() flips open & fires its toggle listeners */
function details() {
	const listeners = [];
	const el = { open: false, addEventListener: (type, fn) => { if (type == "toggle") { listeners.push(fn); } } };
	el.toggle = (open) => { el.open = open; listeners.forEach((fn) => fn()); };
	return el;
}

/** A stand-in storage over a plain object */
function storage(items = {}) {
	return { items, getItem: (key) => (key in items ? items[key] : null), setItem: (key, value) => { items[key] = String(value); } };
}

test("a fold saved open opens, one with nothing saved stays closed", () => {
	const saved = details();
	rememberOpen(saved, "FOLD_EXPLORER", storage({ FOLD_EXPLORER: "open" }));
	assert.equal(saved.open, true);
	const fresh = details();
	rememberOpen(fresh, "FOLD_EXPLORER", storage());
	assert.equal(fresh.open, false);
});

test("a fold saved closed stays closed", () => {
	const el = details();
	rememberOpen(el, "FOLD_LOAD", storage({ FOLD_LOAD: "closed" }));
	assert.equal(el.open, false);
});

test("each toggle saves open or closed under the fold's key", () => {
	const el = details();
	const store = storage();
	rememberOpen(el, "FOLD_LOAD", store);
	el.toggle(true);
	assert.equal(store.items.FOLD_LOAD, "open");
	el.toggle(false);
	assert.equal(store.items.FOLD_LOAD, "closed");
});

test("blocked storage throws nothing and the fold still opens and closes", () => {
	const el = details();
	const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
	assert.doesNotThrow(() => rememberOpen(el, "FOLD_EXPLORER", blocked));
	assert.equal(el.open, false);
	assert.doesNotThrow(() => el.toggle(true));
	assert.equal(el.open, true);
	assert.doesNotThrow(() => el.toggle(false));
	assert.equal(el.open, false);
});

test("with no storage given and localStorage unreachable nothing throws", () => {
	const el = details();
	assert.doesNotThrow(() => rememberOpen(el, "FOLD_EXPLORER")); // node has no localStorage, like a browser that blocks it
	assert.doesNotThrow(() => el.toggle(true));
	assert.equal(el.open, true);
});
