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
const { clearStatus } = require("../status/index.js"); // THE MESSAGE AREA, WHICH HOLDS THE RETRY WHEN THE AI DIDN'T ANSWER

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
 * @return {[number]} the timer
 */
function aiTurnAfter(ms) {
	return setTimeout(giveAiTurn, ms);
}

/**
 * @description Stops the AI's waiting turn, a retry's too (a takeback or a forfeit is asked for first)
 */
function cancelAiTurn() {
	clearTimeout(game.aiTimer);
	clearStatus("ai");
}

module.exports = { giveAiTurn, aiTurnAfter, cancelAiTurn };
