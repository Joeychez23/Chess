/*
 *  reviewable.js  --  chess frontend
 *	Which games the game review takes (#91): the replay's Review button, the game-over menu's & Home's Review links
 *
 */

const MAX_REVIEW_PLIES = 400; // THE SERVER'S (server/utils/review.js)

/**
 * @description Whether a finished game can be reviewed: a chess game, not aborted, with 1 to MAX_REVIEW_PLIES moves
 * @param  {[object]} gameInfo [{ mode ("cards" is never), reason, plies (moves played) }]
 * @return {[boolean]}
 */
function reviewable({ mode, reason, plies }) {
	return mode !== "cards" && reason !== "abort" && plies >= 1 && plies <= MAX_REVIEW_PLIES;
}

module.exports = { MAX_REVIEW_PLIES, reviewable };
