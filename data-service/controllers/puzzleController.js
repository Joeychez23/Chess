/*
 *  puzzleController.js  --  data service
 *	Puzzle Routes
 *  A random puzzle of a range for anyone (unlimited, nothing saved) and a puzzle by id for the chess server (signed, no player)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomPuzzle, retrievePuzzle } = require("../db/db.puzzles.js");
const { THEMES, PUZZLE_ID, validRange } = require("../utils/puzzleData.js");
const { refuse } = require("../utils/refuse.js");
const { retrieveUser } = require("../db/db.users.js");

/* ---------------------------------------------------------------- */
// Next Puzzle (POST)
/* ---------------------------------------------------------------- */
/**
 * @description A random puzzle of a range, for any player, guest or nobody; never one of the player's open gauntlet puzzles (its link would come before the box is decided)
 * @param  {[object]} req.body [{ theme?, min, max }]
 * @return {[object]} response [{ status: 200, puzzle } | 404 "No puzzles found" | 400 "Invalid theme" or "Invalid range"]
 */
async function getNextPuzzle(req, res) {
	const { theme, min, max } = req.body || {};
	if (theme !== undefined && !THEMES.includes(theme)) { return refuse(req, res, 400, "Invalid theme"); }
	if (!validRange(min, max)) { return refuse(req, res, 400, "Invalid range"); }
	return res.json(await randomPuzzle(min, theme, await gauntletIds(req.player)));
}

/**
 * @description The puzzle ids a player's open gauntlet reserved
 * @param  {[object]} player [req.player, undefined for nobody]
 * @return {[object]} ids [a Set, empty without a player or an open gauntlet]
 */
async function gauntletIds(player) {
	if (!player?.id || player.guest) { return new Set(); }
	const open = (await retrieveUser(player.id)).user_data?.gauntlet_open?.S;
	try { return new Set(open ? JSON.parse(open).ids : []); } catch { return new Set(); }
}

/* ---------------------------------------------------------------- */
// Get Puzzle (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A puzzle by id, for the chess server only: a player could read every puzzle's solution with it
 * @param  {[string]} req.params.puzzleId
 * @return {[object]} response [{ status: 200, puzzle } | 404 "Puzzle not found" | 400 "Invalid puzzle" | 403 a player]
 */
async function getPuzzle(req, res) {
	if (req.player) { return refuse(req, res, 403, "Not for a player"); }
	if (!PUZZLE_ID.test(req.params.puzzleId)) { return refuse(req, res, 400, "Invalid puzzle"); }
	const puzzle = await retrievePuzzle(req.params.puzzleId);
	if (!puzzle) { return res.json({ status: 404, message: "Puzzle not found" }); }
	return res.json({ status: 200, puzzle });
}

module.exports = { getNextPuzzle, getPuzzle };
