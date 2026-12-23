/*
 *  chess.review.js  --  chess server
 *	Chess Routes: game review (#149)
 *  A finished game's review: the saved one, or the game queued for the engine & its progress. This file holds the one
 *  review queue (reviewQueue), so reviews use at most one engine call at a time
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { analyzePosition, hasAnalysis, logEngineFailure } = require("../../utils/ai.js");
const { startParams } = require("../../utils/plainItems.js");
const { gamePositions, MAX_REVIEW_PLIES } = require("../../utils/review.js");
const { createReviewQueue } = require("../../utils/reviewQueue.js");
const { saveReview, loadReview } = require("../../dataClient.js");
const chessGuards = require("./chess.guards.js");

const reviewQueue = createReviewQueue({
	analyze: analyzePosition,
	cached: hasAnalysis,
	onFail: (err) => logEngineFailure("NO REVIEW", err), // THE SAME ALARM AS A FAILED ANALYSIS (chess.play.js), ONLY ONCE THE QUEUE'S RETRY FAILED TOO
	save: saveReview,
});

// Review state -> the answer it gives (failed also answers a saved review that could not be read)
const REVIEW_ANSWERS = {
	failed: { status: 503, message: "The review couldn't be made. Try again later." },
	full: { status: 503, message: "Reviews are busy. Try again later." },
	busy: { status: 409, message: "One review at a time" }, // NOT 429: THAT IS THE RATE LIMIT'S (middleware/rateLimit.js limitReview)
};

/* ---------------------------------------------------------------- */
// Review (POST)
/* ---------------------------------------------------------------- */
/**
 * @description A finished game's review for a signed in player in it. The saved review if there is one, otherwise the game is queued
 * (the positions come from the game's saved moves, never the request) and the answer is its progress; the client asks again until it's done
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status: 200, review } | { status: 202, done, total, waiting } | { status: 400 | 401 | 403 | 409 | 429 | 503, message }]
 */
async function reviewGame(req, res) {
	if (!req.user) { return res.status(401).json({ status: 401, message: "NOT SIGNED IN" }); }
	const response = await chessGuards.loadMyGame(req, res, { consistentRead: true });
	if (!response) { return; }

	const gameData = response.game_data;
	if (gameData.mode == "cards") { return chessGuards.useCardsRoutes(res); }
	if (!chessGuards.playerInGame(req, gameData)) { return chessGuards.notInGame(req, res); }
	if (gameData.state != "CLOSED") { return res.status(409).json({ status: 409, message: "This game is still going" }); }
	if (gameData.reviewed) { // SAVED IN ITS OWN ITEM (#587), READ ONLY HERE
		const saved = await loadReview(gameData.game_id);
		if (saved.status == 200) { return res.json({ status: 200, review: saved.review }); }
		if (saved.status != 404) { return chessGuards.reply(res, REVIEW_ANSWERS.failed); }
		// 404: ITS REVIEW ITEM IS GONE, SO IT'S QUEUED LIKE A GAME NEVER REVIEWED
	}

	const sans = gameData.moves || [];
	let positions;
	try {
		if (!sans.length || sans.length > MAX_REVIEW_PLIES) { throw new Error("no moves or too many"); }
		positions = gamePositions(sans, startParams(gameData).fen);
	} catch {
		return res.status(400).json({ status: 400, message: "This game can't be reviewed" });
	}

	const answer = reviewQueue.ask({ gameId: gameData.game_id, playerId: chessGuards.userPlayerId(req.user), ...positions });
	if (answer.state == "done") { return res.json({ status: 200, review: answer.review }); }
	if (answer.state == "queued") { return res.status(202).json({ status: 202, done: answer.done, total: answer.total, waiting: answer.waiting }); }
	return chessGuards.reply(res, REVIEW_ANSWERS[answer.state]);
}


module.exports = { reviewGame, reviewQueue };
