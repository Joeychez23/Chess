/*
 *  puzzleController.js  --  data service
 *	Puzzle Routes
 *  The next puzzle for a signed in player or nobody, a puzzle by id for the chess server (signed, no player), and a signed in player's result
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { nextPuzzle, retrievePuzzle, savePuzzleResult } = require("../db/index.js");
const { THEMES, PUZZLE_ID } = require("../utils/puzzleData.js");
const { refuse } = require("../utils/refuse.js");

/* ---------------------------------------------------------------- */
// Next Puzzle (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The player's next puzzle. A guest is served like nobody: they have no row to rate
 * @param  {[object]} req.body [{ theme? }]
 * @return {[object]} response [{ status: 200, puzzle, rated, puzzle_rating } | 404 "No puzzles found" | 400 "Invalid theme"]
 */
async function getNextPuzzle(req, res) {
	const { theme } = req.body || {};
	if (theme !== undefined && !THEMES.includes(theme)) { return refuse(req, res, 400, "Invalid theme"); }
	return res.json(await nextPuzzle(req.player?.guest ? null : req.player, theme));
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

/* ---------------------------------------------------------------- */
// Puzzle Result (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a signed in player's result on their open puzzle
 * @param  {[object]} req.body [{ solved: boolean }]
 * @return {[object]} response [{ status: 200, counted, rating? } | 400 "Invalid puzzle" or "Invalid result"]
 */
async function postPuzzleResult(req, res) {
	if (!PUZZLE_ID.test(req.params.puzzleId)) { return refuse(req, res, 400, "Invalid puzzle"); }
	if (typeof req.body?.solved != "boolean") { return refuse(req, res, 400, "Invalid result"); }
	return res.json(await savePuzzleResult(req.player, req.params.puzzleId, req.body.solved));
}

module.exports = { getNextPuzzle, getPuzzle, postPuzzleResult };
