/*
 *  record.js  --  data service
 *	Win / Loss / Draw Records (#112)
 *  Every signed-in player's user_db row counts their finished games: friend games & AI games apart (db/db.records.js adds to them when a game closes). Chess Cards games & games that ended before both sides moved aren't counted
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { scoreFor } = require("./rating.js");
const { AI_PLAYER_ID, hasUserRow } = require("./games.js");

/* ---------------------------------------------------------------- */
// Record Field
/* ---------------------------------------------------------------- */
/**
 * @description The total one side's result adds to
 * @param  {[object]} gameData [game item]
 * @param  {[string]} color ["w" or "b"]
 * @param  {[string]} winner ["w", "b" or "draw"]
 * @return {[string]} field [friend_wins, friend_losses, friend_draws, ai_wins, ai_losses or ai_draws (numbers on a user_db row), null when nothing is counted: a card game, a game that ended before both sides moved, or a side with no user_db row (the AI, a guest)]
 */
function recordField(gameData, color, winner) {
	if (gameData.mode?.S == "cards") { return null; }
	if (moveCount(gameData) < 2) { return null; } // BOTH SIDES MOVED, AS isRated ASKS (utils/rating.js)
	const playerId = color == "w" ? gameData.white_player_id.S : gameData.black_player_id.S;
	if (!hasUserRow(playerId, gameData.game_id.S)) { return null; } // ITS CONDITIONAL WRITE WOULD ALWAYS FAIL, & A FAILED ONE IS STILL BILLED
	const opponentId = color == "w" ? gameData.black_player_id.S : gameData.white_player_id.S;
	const score = scoreFor(winner, color);
	return `${opponentId == AI_PLAYER_ID ? "ai" : "friend"}_${score == 1 ? "wins" : score == 0 ? "losses" : "draws"}`;
}

/**
 * @description How many moves a game has. retrieveGame parses moves into an array, a batch get or a scan returns it as stored (JSON text)
 * @param  {[object]} gameData [game item]
 * @return {[number]} moves [0 when there are none or they can't be read]
 */
function moveCount(gameData) {
	const moves = gameData.moves?.S;
	if (Array.isArray(moves)) { return moves.length; }
	try {
		const stored = JSON.parse(moves);
		return Array.isArray(stored) ? stored.length : 0;
	} catch {
		return 0;
	}
}

/* ---------------------------------------------------------------- */
// Read Record
/* ---------------------------------------------------------------- */
/**
 * @description A player's record from their user_db row
 * @param  {[object]} userData [user item, rows from before records & a row that's gone read as zeros]
 * @return {[object]} record [{ friend: { wins, losses, draws }, ai: { wins, losses, draws } }]
 */
function readRecord(userData) {
	const total = (field) => Number(userData?.[field]?.N) || 0;
	const totals = (kind) => ({ wins: total(`${kind}_wins`), losses: total(`${kind}_losses`), draws: total(`${kind}_draws`) });
	return { friend: totals("friend"), ai: totals("ai") };
}


module.exports = { recordField, readRecord, moveCount };
