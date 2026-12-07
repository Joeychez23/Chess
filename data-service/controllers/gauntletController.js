/*
 *  gauntletController.js  --  data service
 *	Gauntlet Routes
 *  A signed in player's running gauntlet (start, read, a box's result, next, forfeit) and their result cards (list, save, unsave, feature)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const gauntlets = require("../db/db.gauntlets.js");
const { THEMES, LENGTHS, validRange } = require("../utils/puzzleData.js");
const { refuse } = require("../utils/refuse.js");

const RESULTS = ["solved", "missed"]; // "forfeited" ONLY COMES FROM A FORFEIT

/* ---------------------------------------------------------------- */
// Open Gauntlet
/* ---------------------------------------------------------------- */
/**
 * @description Starts a gauntlet
 * @param  {[object]} req.body [{ min, max, theme?, length }]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 400 "Invalid gauntlet" | 404 | 409]
 */
async function postStart(req, res) {
	const body = req.body || {};
	if (Array.isArray(body)) { return refuse(req, res, 400, "Invalid gauntlet"); } // A JSON BODY CAN BE AN ARRAY, WHOSE .length IS NOT A SETTING
	const { min, max, theme = null, length } = body;
	if (typeof length !== "number" || (theme !== null && typeof theme !== "string")) { return refuse(req, res, 400, "Invalid gauntlet"); }
	if (!validRange(min, max) || !LENGTHS.includes(length) || (theme !== null && !THEMES.includes(theme))) { return refuse(req, res, 400, "Invalid gauntlet"); }
	return res.json(await gauntlets.startGauntlet(req.player, { min, max, theme, length }));
}

async function getOpen(req, res) {
	return res.json(await gauntlets.openGauntlet(req.player));
}

/**
 * @description The current box's result
 * @param  {[object]} req.body [{ index, result: "solved" | "missed" }]
 */
async function postBox(req, res) {
	const { index, result } = req.body || {};
	if (!Number.isInteger(index) || index < 0 || !RESULTS.includes(result)) { return refuse(req, res, 400, "Invalid gauntlet"); }
	return res.json(await gauntlets.decideBox(req.player, index, result));
}

async function postNext(req, res) {
	return res.json(await gauntlets.nextBox(req.player));
}

async function postForfeit(req, res) {
	return res.json(await gauntlets.forfeitGauntlet(req.player));
}

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */

async function getCards(req, res) {
	return res.json(await gauntlets.listCards(req.player));
}

/**
 * @description Saves, unsaves or features a card
 * @param  {[string]} action ["save" | "unsave" | "feature", from the route]
 * @return {[function]} handler [{ status: 200, card, featured } | 400 "Invalid gauntlet" | 404 "Gauntlet not found"]
 */
function postCard(action) {
	return async function (req, res) {
		if (!gauntlets.CARD_ID.test(req.params.id)) { return refuse(req, res, 400, "Invalid gauntlet"); }
		return res.json(await gauntlets.changeCard(req.player, req.params.id, action));
	};
}

async function postUnfeature(req, res) {
	return res.json(await gauntlets.unfeatureCard(req.player));
}

module.exports = { postStart, getOpen, postBox, postNext, postForfeit, getCards, postCard, postUnfeature };
