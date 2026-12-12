// a hand ability card clicked or tapped zooms (the camera frames it as an opened pile), the keys' pick & a move card lift (an ability card with its readable copy), a hold past the threshold drags,
// & a left press on any card (the table's, both decks, the promotion cards) keeps the camera still. createCardTable with real three.js in node (helpers/cardTableHarness.js: a stub DOM, a stand-in
// card template, the animations stepped by hand). The pure decisions pointer/ & flow.js take are in cards/select-handAndKeys.test.js & board3d/hoverRules.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");

global.window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} };
const appended = []; // WHAT THE TABLE PUT ON THE PAGE: ITS SCREEN READER LINE & THE LIFTED CARD'S READABLE COPY (showPreview)
const { THREE, installDocument, mountTable, rayDown } = require("../helpers/cardTableHarness.js");
installDocument({ appended });
const copies = () => appended.filter((el) => el.className === "cardPreview" && !el.removed).map((el) => el["aria-label"]); // THE READABLE COPIES ON THE PAGE
const CATALOG = { stronghold: { name: "Stronghold", kind: "active", text: "Shields a piece" }, veto: { name: "Veto", kind: "passive", text: "Stops a card" }, shackles: { name: "Shackles", kind: "curse", text: "Binds a piece" } };
const { tableSpots, duelSpot, columnBox, PILES, DISCARD, DUEL_STACK } = require("../../src/js/gameplay/three/cardTable/tableLayout.js");
const { CARD_SIZE, DECK } = require("../../src/js/gameplay/three/cardLayout.js");

function setup() { // THE TABLE & WHAT IT ASKED THE CAMERA TO FRAME
	const framed = [], told = [], snaps = [];
	return { framed, told, snaps, ...mountTable({ frame: (box, zoom = null, snap = false) => { framed.push(box); told.push(zoom); snaps.push(snap); } }) };
}
const move = (id) => ({ id, key: "move", piece: "p" });
// YOUR HAND: THE KING CARD, A MOVE CARD, AN ACTIVE, THE PASSIVE, A CURSE. CARD GUY'S: 2 FACE DOWN. A PLACED PASSIVE EACH, AN ACTIVE IN EFFECT EACH, BOTH DISCARD PILES
const view = (w = {}) => ({
	you: "w", effects: [{ id: "e1", owner: "w", card: { id: "e1", key: "spite" } }, { id: "e2", owner: "b", card: { id: "e2", key: "veto" } }], piled: [{ player: "b", card: { down: true } }, { player: "w", card: move("m6") }],
	players: {
		w: { king: true, moves: [move("m1")], actives: [{ id: "a1", key: "stronghold" }], passive: { id: "p1", key: "veto" }, curses: [{ id: "x1", key: "shackles" }], spot: [{ id: "s1", key: "fog-of-war" }], pile: { n: 1, top: move("m6") }, kept: null, ...w },
		b: { king: false, hand: { count: 2, shown: [] }, spot: [{ id: "s2", key: "swap" }], pile: { n: 1, top: { down: true } }, kept: null },
	},
});
const spots = (v) => tableSpots(v, { base: 0, layer: 0 });
const footprint = (s) => ({ x0: s.x - CARD_SIZE.w / 2, x1: s.x + CARD_SIZE.w / 2, z0: s.z - CARD_SIZE.h / 2, z1: s.z + CARD_SIZE.h / 2 });
const rootAt = (room, s) => room.children.find((o) => o.type === "Group" && Math.abs(o.position.x - s.x) < 1e-6 && Math.abs(o.position.z - s.z) < 1e-6);

test("a lifted card floats high, an ability card too, & one with rules text shows its readable copy beside the board (the keys' pick, unchanged); a move card shows none", () => {
	const { room, table, run } = setup(), v = view(), at = spots(v);
	table.set(v, { catalog: CATALOG });
	run();
	const down = new Map(["m1", "king", "a1", "p1", "x1"].map((id) => [id, rootAt(room, at.get(`w:${id}`)).position.y]));
	const y = (id) => rootAt(room, at.get(`w:${id}`)).position.y - down.get(id);
	const copy = { m1: [], king: [], a1: ["Stronghold, Active: Shields a piece"], p1: ["Veto, Passive: Stops a card"], x1: ["Shackles, Curse: Binds a piece"] };
	for (const id of down.keys()) {
		table.lift(id);
		run();
		assert.ok(y(id) > 1, `${id} lifted: ${y(id)}`);
		assert.deepEqual(copies(), copy[id], `${id}'s readable copy`);
	}
	table.lift(null);
	assert.deepEqual(copies(), [], "put down: the copy goes");
	table.lift("a1");
	table.dispose();
	assert.deepEqual(copies(), [], "the table taken away: the copy too");
});

test("an active dropped on its place for its targets lies there & shows its readable copy while it's the lifted one (the drop's target pick, unchanged)", () => {
	const { room, table, run } = setup(), v = view(), spot = PILES.mineSpot;
	const onSpot = () => room.children.filter((o) => o.type === "Group" && Math.abs(o.position.x - spot.x) < 1e-6 && Math.abs(o.position.z - spot.z) < 1e-6).length;
	table.set(v, { catalog: CATALOG });
	run();
	assert.equal(onSpot(), 1, "Fog of War in effect");
	assert.equal(table.grab({ id: "a1" }, ["spot"]), true);
	table.follow(rayDown(spot.x, spot.z));
	assert.deepEqual(table.release().place, { side: "mine", place: "spot" });
	table.settle(true);
	table.lift("a1"); // flow.js: onPlace, ITS TARGETS BEING PICKED
	run();
	assert.equal(onSpot(), 2, "it lies on the active spot");
	assert.deepEqual(copies(), ["Stronghold, Active: Shields a piece"]);
	table.dispose();
});

test("zoom frames the hand card's footprint as an opened pile is framed, & zoom(null) sends the camera back", () => {
	const { table, framed, run } = setup(), v = view(), at = spots(v);
	table.set(v, {});
	run();
	const before = framed.length;
	table.zoom("a1");
	assert.equal(table.zoomed(), "a1");
	assert.deepEqual(framed.slice(before), [footprint(at.get("w:a1"))]);
	table.set(v, {}); // A REFRESH THAT CHANGES NOTHING LEAVES THE CAMERA ALONE
	assert.equal(framed.length, before + 1);
	table.zoom(null);
	assert.equal(table.zoomed(), null);
	assert.equal(framed.at(-1), null, "the camera goes back");
	table.zoom("b:#0"); // NOT ONE OF YOUR HAND CARDS: NOTHING
	assert.equal(table.zoomed(), null);
	table.dispose();
});

test("the zoom ends when its card leaves the hand, a pile opens, a duel is dealt or the card is dragged", () => {
	const ended = (why, act) => {
		const { table, framed, run } = setup(), v = view();
		table.set(v, {});
		run();
		table.zoom("a1");
		act(table, v);
		assert.equal(table.zoomed(), null, why);
		assert.notDeepEqual(framed.at(-1), footprint(spots(v).get("w:a1")), `${why}: the camera no longer frames it`);
		table.dispose();
	};
	ended("played", (table) => table.set(view({ actives: [] }), {}));
	ended("a pile opened", (table) => table.togglePile("mine"));
	ended("a duel dealt", (table) => table.dealDuel({ player: "w", piece: "w12", card: "all-or-nothing", step: "pick", wins: 0, round: 1, hands: { w: [null, null, null], b: [null, null, null] }, picked: { w: [], b: [] }, spades: null }));
	ended("dragged", (table, v) => { const s = spots(v).get("w:a1"); assert.equal(table.grab({ id: "a1" }, ["spot"]), true); table.follow(rayDown(s.x, s.z - 8)); });
	const { table, framed, run } = setup(), v = view();
	table.set(v, {});
	run();
	table.zoom("a1");
	table.togglePile("mine");
	assert.deepEqual(framed.at(-1), columnBox("mine", 1), "the opened pile has the frame");
	table.dispose();
});

test("a drag of the zoomed-in card ends the zoom at once, with no glide", () => {
	const { table, framed, snaps, run } = setup(), v = view(), s = spots(v).get("w:a1");
	table.set(v, {});
	run();
	table.zoom("a1");
	assert.equal(snaps.at(-1), false, "the zoom itself glides in");
	assert.equal(table.grab({ id: "a1" }, ["spot"]), true);
	table.follow(rayDown(s.x, s.z - 8));
	assert.equal(framed.at(-1), null, "back to the table view");
	assert.equal(snaps.at(-1), true, "a snap, not a glide");
	table.dispose();
});

test("the player's pile cards drag open or closed and the camera stays still; Card Guy's don't drag", () => {
	const { table, framed, run } = setup(), v = view(), at = spots(v), s1 = at.get("w:s1");
	table.set(v, {});
	run();
	const before = framed.length;
	assert.equal(table.grab({ id: "s1" }, ["discard"]), true, "the active spot, closed");
	table.follow(rayDown(s1.x + 6, s1.z));
	assert.equal(framed.length, before, "no camera move for a closed pile's drag");
	table.release();
	table.settle(false);
	table.togglePile("mineSpot");
	run();
	const opened = framed.length;
	assert.equal(table.grab({ id: "s1" }, ["discard"]), true, "the active spot, opened");
	table.follow(rayDown(s1.x + 6, s1.z + 4));
	assert.equal(framed.length, opened, "no camera move for an opened pile's drag");
	table.release();
	table.settle(false);
	assert.equal(table.grab({ id: "s2" }, ["discard"]), false, "Card Guy's active spot");
	table.dispose();
});

test("covers: a ray over any card on the table, the ones hit() leaves out too, blocks the camera; the bare desk doesn't", () => {
	const { table, run } = setup(), v = view(), at = spots(v), over = (x, z) => table.covers(rayDown(x, z));
	table.set(v, {});
	run();
	for (const key of ["w:m1", "w:a1", "b:#0", "b:#1", "w:e1", "b:e2", "w:s1", "b:s2"]) { assert.equal(over(at.get(key).x, at.get(key).z), true, key); }
	assert.equal(table.hit(rayDown(at.get("b:#0").x, at.get("b:#0").z)), null, "Card Guy's hand: no hit, still covered");
	assert.equal(over(DISCARD.mine.x, DISCARD.mine.z), true, "your discard pile");
	assert.equal(over(DISCARD.his.x, DISCARD.his.z), true, "Card Guy's, face down");
	assert.equal(over(0, 0), false, "the board's middle: no card");
	assert.equal(over(PILES.mine.x, PILES.mine.z + 12), false, "the desk past a shut pile");
	table.togglePile("discard");
	run();
	const list = tableSpots(v, { open: "discard", base: 0, layer: 0 }).get("log:0");
	assert.equal(over(list.x, list.z), true, "the discard list's hidden card, painted as a back");
	table.togglePile(null);
	run();
	table.dealDuel({ player: "w", piece: "w12", card: "all-or-nothing", step: "pick", wins: 0, round: 1, hands: { w: [null, null, null], b: [null, null, null] }, picked: { w: [], b: [] }, spades: null });
	run();
	const his = duelSpot("his", "round", 0);
	assert.equal(table.hit(rayDown(his.x, his.z)), null, "Card Guy's duel card: never picked");
	assert.equal(over(his.x, his.z), true, "...still covered");
	assert.equal(table.hit(rayDown(DUEL_STACK.mine.x, DUEL_STACK.mine.z)), null, "your stacked hand: no hit during a duel");
	assert.equal(over(DUEL_STACK.mine.x, DUEL_STACK.mine.z), true, "...still covered");
	assert.equal(over(at.get("w:e1").x, at.get("w:e1").z), true, "a pile during a duel");
	table.dispose();
});

test("covers: both decks are table cards for the camera, the green deck & the red one baked into the room; neither is picked", () => {
	const { table, run } = setup(), v = view();
	table.set(v, {});
	run();
	for (const [name, x] of [["the green deck", -DECK.x], ["the red deck", DECK.x]]) {
		assert.equal(table.covers(rayDown(x, DECK.z)), true, name);
		assert.equal(table.hit(rayDown(x, DECK.z)), null, `${name}: no hit`);
	}
	const side = new THREE.Raycaster(new THREE.Vector3(DECK.x - 20, DECK.y - 0.3, DECK.z), new THREE.Vector3(1, 0, 0)); // LOW ACROSS THE DESK: THE RED DECK'S SIDE, UNDER ITS TOP
	assert.equal(table.covers(side), true, "the red deck's side");
	const greenSide = new THREE.Raycaster(new THREE.Vector3(-DECK.x - 10, DECK.y - 0.3, DECK.z), new THREE.Vector3(1, 0, 0)); // THE GREEN DECK IS BAKED TOO: ITS SIDE, UNDER ITS TOP, FROM THE BOARD'S SIDE (AWAY FROM THE RED DECK)
	assert.equal(table.covers(greenSide), true, "the green deck's side");
	table.dispose();
});

test("the table tells its framer which hand card is zoomed in on, & null when the zoom ends (flow.js: Escape, a prompt button & a play end it)", () => {
	const { table, told, run } = setup(), v = view();
	table.set(v, {});
	run();
	table.zoom("a1");
	assert.equal(told.at(-1), "a1");
	table.zoom(null);
	assert.equal(told.at(-1), null);
	table.zoom("a1");
	table.togglePile(null); // flow.js endZoom: NO PILE OPEN, SO ONLY THE ZOOM ENDS
	assert.equal(told.at(-1), null);
	assert.equal(table.open(), null);
	table.zoom("a1");
	table.togglePile("mine");
	assert.equal(told.at(-1), null, "a pile opened: it has the frame");
	table.togglePile(null);
	table.zoom("a1");
	assert.equal(told.at(-1), "a1");
	table.dispose();
	assert.equal(told.at(-1), null, "the table taken away");
});
