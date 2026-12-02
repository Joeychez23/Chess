globalThis.CHESS_SPANISH = true; // SPANISH IS OFF IN THE APP UNTIL IT IS FINISHED; THESE TESTS KEEP IT WORKING
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { localCard } = require("../../src/js/i18n/cards.js");
const SPANISH = require("../../src/js/i18n/es/cards.json");

// Every card the engine has, as the server's catalog sends it: a module's key, and "<key>-<rarity>" for each of its versions (its own text, its base's name)
const ENGINE = path.join(__dirname, "../../../cards-engine/cards");
const CARDS = ["active", "curse", "passive"].flatMap((kind) => fs.readdirSync(path.join(ENGINE, kind)).filter((f) => f.endsWith(".js")).flatMap((f) => {
	const card = require(path.join(ENGINE, kind, f));
	return [{ key: card.key, name: card.name, text: card.text }, ...(card.versions || []).map((v) => ({ key: `${card.key}-${v.rarity}`, base: card.key, name: card.name, text: v.text || card.text }))];
}));
const digits = (text) => text.match(/\d+/g) || [];

test("every card has a Spanish name and rules text", () => {
	assert.ok(CARDS.length > 50);
	const missing = CARDS.filter((card) => {
		const entry = SPANISH[card.key] || {};
		const name = entry.name || (card.base && (SPANISH[card.base] || {}).name);
		return !(typeof name === "string" && name.trim() && typeof entry.text === "string" && entry.text.trim());
	}).map((card) => card.key);
	assert.deepEqual(missing, []);
});

test("a card reads in Spanish, an unknown card in English, and English is untouched", () => {
	const card = { name: "Cleanse", text: "x", rarity: "common" };
	assert.deepEqual(localCard("cleanse", card, "es"), { name: SPANISH.cleanse.name, text: SPANISH.cleanse.text, rarity: "common" });
	assert.deepEqual(card, { name: "Cleanse", text: "x", rarity: "common" }, "the catalog's own entry is not changed");
	assert.deepEqual(localCard("no-such", card, "es"), card);
	assert.equal(localCard("cleanse", card, "en"), card);
	assert.equal(localCard("cleanse", card), card, "in Node the language is English");
	const version = localCard("fog-of-war-rare", { name: "Fog of War", text: "y", rarity: "rare" }, "es");
	assert.deepEqual(version, { name: SPANISH["fog-of-war"].name, text: SPANISH["fog-of-war-rare"].text, rarity: "rare" }, "a version: its base card's name, its own text");
	assert.equal(localCard("fog-of-war-legendary", { name: "Fog of War", text: "z" }, "es").name, SPANISH["fog-of-war"].name, "an unlisted version falls back to its base card");
});

test("a number in a card's rules is the same number in Spanish", () => {
	const differ = CARDS.filter((card) => SPANISH[card.key] && digits(SPANISH[card.key].text).join(",") !== digits(card.text).join(","))
		.map((card) => `${card.key}: ${digits(card.text)} vs ${digits(SPANISH[card.key].text)}`);
	assert.deepEqual(differ, []);
});

test("the Spanish rules use one term per game term", () => {
	const all = Object.values(SPANISH).map((entry) => entry.text || "").join("\n");
	// English or synonym leftovers the card text must not use (the report lists the terms chosen)
	for (const word of [/\bDebuff\b/, /\bhelad[oa]/i, /\bcongelad[oa]/, /\bprotegid[oa]/, /\bmarcad[oa]\b/, /\breina\b/i, /\boponente\b/i, /\badversario\b/i, /\bcurse\b/i]) {
		assert.ok(!word.test(all), `the Spanish rules use ${word}`);
	}
});

test("the store keeps every catalog card in the page's language", (t) => {
	const i18n = require("../../src/js/i18n/index.js");
	const { cards, takeResponse } = require("../../src/js/gameplay/cards/store.js");
	const catalog = { cleanse: { name: "Cleanse", kind: "active", text: "x", skulls: 0, rarity: "common" }, "new-card": { name: "New", kind: "curse", text: "y" } };
	takeResponse({ view: {}, catalog });
	assert.equal(cards.catalog, catalog, "English: the server's catalog as it came");
	t.mock.method(i18n, "lang", () => "es");
	takeResponse({ view: {}, catalog });
	assert.deepEqual(cards.catalog, { cleanse: { ...catalog.cleanse, name: SPANISH.cleanse.name, text: SPANISH.cleanse.text }, "new-card": catalog["new-card"] });
	takeResponse({ view: {} });
	assert.deepEqual(cards.catalog, {}, "no catalog: none");
});

/**
 * @description A fresh copy of a client module on a Spanish page (localStorage chess_lang "es"), the cached copies put back after
 * @param  {[string]} file [the module, from client/src/js]
 * @return {[object]} its exports
 */
function onSpanishPage(file) {
	const SRC = path.join(__dirname, "../../src/js");
	const fresh = [path.join(SRC, "i18n/index.js"), path.join(SRC, file)];
	const kept = fresh.map((f) => require.cache[f]);
	const stored = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => "es" }, configurable: true, writable: true });
	try {
		fresh.forEach((f) => delete require.cache[f]);
		return require(path.join(SRC, file));
	} finally {
		fresh.forEach((f, i) => { if (kept[i]) { require.cache[f] = kept[i]; } else { delete require.cache[f]; } });
		if (stored) { Object.defineProperty(globalThis, "localStorage", stored); } else { delete globalThis.localStorage; }
	}
}

test("a prompt's buttons read in Spanish, with the piece, square and card names as they come", () => {
	const L = onSpanishPage("gameplay/cards/cards.labels.js");
	const UI = require("../../src/js/i18n/es/cardsUi.json");
	const view = { you: "w", board: { sq: [{ id: "n1", t: "n", c: "w" }] }, players: { w: { hand: [] }, b: {} }, effects: [] };
	assert.equal(L.PIECE_NAMES.n, UI.Knight);
	assert.equal(L.label({ type: "move", from: "e2", to: "e4", card: null }, view, {}), "e2 a e4 sin carta");
	assert.equal(L.label({ type: "active", target: { mark: "n1" } }, view, {}), `Marcar: ${UI.Knight} en a8`);
	assert.deepEqual(L.promptButtons({ pick: [] }, view, {}).map((b) => b.label), [UI.Cancel]);
	assert.deepEqual(L.promptButtons({ pick: [{ type: "duel", stop: true }, { type: "duel", stop: false }], choosing: true }, view, {}).map((b) => b.label), [UI["Stop|duel"], UI["Continue|duel"]]);
	const english = require("../../src/js/gameplay/cards/cards.labels.js");
	assert.equal(english.label({ type: "move", from: "e2", to: "e4", card: null }, view, {}), "e2 to e4 without a card", "English is as it was");
});
