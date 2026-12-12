/*
 *  turn.js  --  chess frontend
 *	Ai Turn
 *	The one place that gives the AI its turn: game.aiTurn tells renderLoop (gameplay/index.js) to ask the server for the AI's move on
 *	its next frame, game.aiTimer is the timer that will set it. The player's move (moves/index.js), a game loaded on the AI's turn, the
 *	AI not answering (gameplay/index.js startAiSlide) & a failed takeback or forfeit (menu/offers.js, menu/endGame.js) use it. Each
 *	caller still decides whether the turn is due: their checks differ (a failed takeback's leaves out less than a failed forfeit's)
 *
 */

const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE

/**
 * @description The AI moves on the next frame
 */
function giveAiTurn() {
	game.aiTurn = true;
	game.refresh = true;
}

/**
 * @description The AI moves after a wait, kept as game.aiTimer by the caller (cancelAiTurn stops it)
 * @param  {[number]} ms [the wait]
 * @param  {[function]} stillDue [asked when the wait is over: false gives no turn. Left out: always due]
 * @return {[number]} the timer
 */
function aiTurnAfter(ms, stillDue = () => true) {
	return setTimeout(function () {
		if (stillDue()) { giveAiTurn(); }
	}, ms);
}

/**
 * @description Stops the AI's waiting turn (a takeback or a forfeit is asked for first)
 */
function cancelAiTurn() {
	clearTimeout(game.aiTimer);
}

module.exports = { giveAiTurn, aiTurnAfter, cancelAiTurn };
