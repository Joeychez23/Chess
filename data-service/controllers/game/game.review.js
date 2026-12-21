/*
 *  game.review.js  --  data service
 *	Game Routes: game review
 *  The chess server's finished review of a closed game, saved once in its own item (db.review.js) & read back. Only the chess server calls
 *  these (signed, no player)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveGame, saveReview, loadReview } = require("../../db/index.js");
const { refuse } = require("../../utils/refuse.js");

// A 400 ply review is about 30000 characters
const REVIEW_LENGTH = 100000;

/* ---------------------------------------------------------------- */
// Save Review (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a closed game's review: one position per board (the start & after each move), one label per move.
 * A game that already has a review keeps it & answers that one, so two saves at once both get the review that landed
 * @param  {[string]} req.params.gameId [game id]
 * @param  {[object]} req.body [{ review: { version: 1, positions, labels, white, black } }]
 * @return {[object]} response [{ status: 200, review (the saved one) } | 404 no game | 409 not closed | 400 a card game or "Invalid review"]
 */
async function saveReviewGame(req, res) {
	const response = await retrieveGame(req.params.gameId, true);
	// Game not found
	if (!response.game_data) { return res.json(response); }
	const gameData = response.game_data;
	if (gameData.mode?.S == "cards") { return refuse(req, res, 400, "Not for a card game"); }
	if (gameData.state?.S != "CLOSED") { return refuse(req, res, 409, "Game is not over"); }

	const { review } = req.body || {};
	if (!validReview(review, gameData.moves.S.length)) { return refuse(req, res, 400, "Invalid review"); }
	const kept = gameData.reviewed && await loadReview(req.params.gameId); // A reviewed game whose review item is gone takes this one
	if (kept) { return res.json({ status: 200, review: kept }); }
	if (await saveReview(gameData, review)) { return res.json({ status: 200, review }); }
	// Another save landed since the read
	const saved = await loadReview(req.params.gameId);
	if (!saved) { return refuse(req, res, 409, "Game is not over"); } // The condition failed on the state, not on a review
	return res.json({ status: 200, review: saved });
}

/* ---------------------------------------------------------------- */
// Load Review (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A game's saved review, for the chess server's review route once the game says reviewed. Checked against no player: the
 * chess server has already checked the asker is in the game
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status: 200, review } | 404 none]
 */
async function loadReviewGame(req, res) {
	const review = await loadReview(req.params.gameId);
	if (!review) { return refuse(req, res, 404, "No review"); }
	return res.json({ status: 200, review });
}

/**
 * @description Whether a review fits the game: version 1, a position per board, a label per move, & small enough to store
 * @param  {[object]} review [the body's review]
 * @param  {[number]} plies [the game's moves]
 * @return {[boolean]} valid
 */
function validReview(review, plies) {
	return review?.version === 1 && Array.isArray(review.positions) && review.positions.length == plies + 1
		&& Array.isArray(review.labels) && review.labels.length == plies && JSON.stringify(review).length <= REVIEW_LENGTH;
}

module.exports = { saveReviewGame, loadReviewGame };
