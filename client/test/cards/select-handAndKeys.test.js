// The pure decisions the hand cards take (cards/select.js): which card a click or tap zooms in on to read & which it lifts (zooms, handRead, liftedCard),
// & what Escape ends first (keyPlan). The wiring (pointer/, flow.js) is untested here
const { test } = require("node:test");
const assert = require("node:assert/strict");
const S = require("../../src/js/gameplay/cards/select.js");

test("a click on an ability card (an active, the passive, a curse) zooms in on it; a move card & the King card lift", () => {
	assert.deepEqual(["active", "passive", "curse", "move", "king"].map(S.zooms), [true, true, true, false, false]);
});

test("an ability card clicked or tapped is zoomed in on to be read & never lifted; the keys' pick & a move card or the King card lift", () => {
	const at = (kind, keys) => S.handRead({ kind, keys, showing: false, duel: false, promoting: false });
	for (const kind of ["active", "passive", "curse"]) {
		assert.deepEqual(at(kind, false), { read: true, zoom: true }, `${kind}, a click or a tap`);
		assert.deepEqual(at(kind, true), { read: false, zoom: false }, `${kind}, the keys`);
	}
	for (const kind of ["move", "king"]) { for (const keys of [false, true]) { assert.deepEqual(at(kind, keys), { read: false, zoom: false }, `${kind}, keys ${keys}`); } }
});

test("the zoom reads a card whoever's turn it is (the turn isn't asked), not while an answer's steps play, a card duel is on or the promotion cards are out", () => {
	const free = { kind: "active", keys: false, showing: false, duel: false, promoting: false };
	assert.deepEqual(S.handRead(free), { read: true, zoom: true });
	for (const busy of ["showing", "duel", "promoting"]) { assert.deepEqual(S.handRead({ ...free, [busy]: true }), { read: true, zoom: false }, busy); } // STILL READ: NOT LIFTED, NO "CAN'T BE PLAYED"
});

test("the card the table lifts: the one being played, unless a click or tap picked it to be read; dropped on its place for its targets it's lifted (its readable copy shows)", () => {
	const pick = (card) => ({ card, actions: [], picks: [] });
	assert.equal(S.liftedCard(pick("a1"), null, null), "a1", "the keys' pick");
	assert.equal(S.liftedCard(pick("a1"), null, "a1"), null, "a click or a tap: zoomed in on, not lifted");
	assert.equal(S.liftedCard(pick("m1"), null, "a1"), "m1", "a move card picked since");
	assert.equal(S.liftedCard(pick("a1"), "a1", "a1"), "a1", "then dragged to the active spot: its targets are picked");
	assert.equal(S.liftedCard(null, "a1", null), "a1", "its play on its way");
	assert.equal(S.liftedCard(pick(null), null, null), null, "a choice, the drop buttons");
	assert.equal(S.liftedCard(null, null, "a1"), null);
});

test("Escape ends a zoom before it opens the menu, as it closes a pile; a pick goes down first", () => {
	const plan = (k = {}) => S.keyPlan({ key: "Escape", on: true, yours: true, ...k });
	assert.equal(plan({ zoomed: true }), "hand", "zoomed: the hand ends it");
	assert.equal(plan({ zoomed: true, yours: false }), "hand", "off the turn too");
	assert.equal(plan({ zoomed: true, picked: true }), "hand");
	assert.equal(plan(), "page", "nothing to end: the menu");
});
