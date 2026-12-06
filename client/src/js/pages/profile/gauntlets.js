/*
 *  gauntlets.js  --  chess frontend
 *	Profile Gauntlets
 *	How the profile page (/u/:username) words a Recent gauntlets row & which gauntlet boxes it shows. No page state, the client tests run it
 *
 */

const { tn, lang } = require("../../i18n/index.js");
const { daysLeft, forfeitedAt } = require("../../gameplay/puzzle/gauntlet.js");

/* ---------------------------------------------------------------- */
// Text
/* ---------------------------------------------------------------- */
/**
 * @description What a row's two buttons say, each naming what pressing it would do
 * @param  {[object]} card [a card: { id, saved }]
 * @param  {[string]} featuredId [the featured card's id, null when none is]
 * @return {[object]} labels [{ save: "Save" | "Unsave", feature: "Feature" | "Unfeature" }]
 */
function cardButtons(card, featuredId) {
	return { save: card.saved ? "Unsave" : "Save", feature: card.id === featuredId ? "Unfeature" : "Feature" };
}

/**
 * @description A row's line of facts: accuracy, length, the day it finished, then Forfeited & the card's state
 * @param  {[object]} card [a card: { id, length, accuracy, completedAt, saved, boxes }]
 * @param  {[string]} featuredId [the featured card's id, null when none is]
 * @param  {[number]} now [ms, for the days left]
 * @param  {[function]} t [the page's t]
 * @return {[string]} line ["70% · 10 puzzles · 6 Dec · Featured", "20% · 10 puzzles · 29 Nov · Forfeited · 14 days left"]
 */
function cardFacts(card, featuredId, now, t) {
	const day = new Date(card.completedAt).toLocaleDateString(lang() === "en" ? "en-GB" : lang(), { day: "numeric", month: "short" }); // en-GB: "6 Dec", NOT "Dec 6"
	const parts = [`${card.accuracy}%`, tn("{count} puzzle", "{count} puzzles", card.length), day];
	if (forfeitedAt(card) !== null) { parts.push(t("Forfeited")); }
	if (card.id === featuredId) { parts.push(t("Featured")); }
	else if (card.saved) { parts.push(t("Saved")); }
	else { parts.push(tn("{count} day left", "{count} days left", daysLeft(card, now))); }
	return parts.join(" · ");
}

/**
 * @description Which gauntlet boxes a profile shows
 * @param  {[object]} profile [the profile response: { is_me, gauntlet (card | null) }]
 * @return {[object]} sections [{ featured: the card's box, recent: Recent gauntlets (your own profile only) }]
 */
function gauntletSections({ is_me, gauntlet }) {
	return { featured: !!gauntlet, recent: !!is_me };
}

module.exports = { cardButtons, cardFacts, gauntletSections };
