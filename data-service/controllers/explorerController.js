/*
 *  explorerController.js  --  data service
 *	Explorer Routes
 *  The opening explorer's cache of Lichess answers. Only the chess server calls it (signed, no player)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { loadExplorer, saveExplorer } = require("../db/db.explorer.js");
const { refuse } = require("../utils/refuse.js");

const EXPLORER_KEY = /^explorer-[0-9a-f]{64}$/; // Never a game id, so these routes can't read or overwrite a game
const EXPLORER_LENGTH = 8000; // A trimmed answer (12 moves) is well under 1000 characters

/* ---------------------------------------------------------------- */
// Get Explorer (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A cached explorer answer
 * @param  {[string]} req.params.key [explorer-<64 hex>]
 * @return {[object]} response [{ status: 200, data } | 404 "Not cached" | 400 a bad key | 403 a player]
 */
async function getExplorer(req, res) {
	if (req.player) { return refuse(req, res, 403, "Not for a player"); }
	if (!EXPLORER_KEY.test(req.params.key)) { return refuse(req, res, 400, "Invalid key"); }
	const data = await loadExplorer(req.params.key);
	if (!data) { return res.json({ status: 404, message: "Not cached" }); } // Not refused: a miss is the usual answer, no log line
	return res.json({ status: 200, data });
}

/* ---------------------------------------------------------------- */
// Put Explorer (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves an explorer answer for 30 days, replacing any saved one
 * @param  {[string]} req.params.key [explorer-<64 hex>]
 * @param  {[object]} req.body [{ data: { white, draws, black, moves } }]
 * @return {[object]} response [{ status: 200 } | 400 a bad key or "Invalid data" | 403 a player]
 */
async function putExplorer(req, res) {
	if (req.player) { return refuse(req, res, 403, "Not for a player"); }
	if (!EXPLORER_KEY.test(req.params.key)) { return refuse(req, res, 400, "Invalid key"); }
	const { data } = req.body || {};
	if (!data || typeof data != "object" || Array.isArray(data) || JSON.stringify(data).length > EXPLORER_LENGTH) {
		return refuse(req, res, 400, "Invalid data");
	}
	await saveExplorer(req.params.key, data);
	return res.json({ status: 200 });
}

module.exports = { getExplorer, putExplorer };
