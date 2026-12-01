/*
 *  cards.js  --  chess frontend
 *	Card Translations
 *	The server's catalog sends every card in English; the client puts in the Spanish name and rules text by card key (es/cards.json).
 *	No DOM, so the Node tests load it.
 *
 */

const i18n = require("./index.js");
const SPANISH = { es: require("./es/cards.json") };

// A version's key ("fog-of-war-rare") to its card's, as cards-engine/cards/index.js baseKey (the client loads no engine registry)
const VERSION = /-(common|uncommon|rare|epic|legendary)$/;

/**
 * @description A catalog entry in the page's language: the same object in English or for a key the dictionary doesn't know;
 * else a copy with name and text from the card's own entry, falling back to its base card's entry, then to the English
 * @param  {[string]} key [the card key]
 * @param  {[object]} card [the catalog entry: { name, kind, text, skulls, rarity }]
 * @param  {[string]} language ["en" | "es", the page's by default, read at call time]
 * @return {[object]} card
 */
function localCard(key, card, language = i18n.lang()) {
	const words = SPANISH[language];
	if (!words || !card) { return card; }
	const own = Object.hasOwn(words, key) ? words[key] : {};
	const baseKey = String(key).replace(VERSION, "");
	const base = Object.hasOwn(words, baseKey) ? words[baseKey] : {};
	const name = own.name || base.name;
	const text = own.text || base.text;
	if (!name && !text) { return card; }
	return { ...card, name: name || card.name, text: text || card.text };
}

module.exports = { localCard };
