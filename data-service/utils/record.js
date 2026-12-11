/*
 *  record.js  --  data service
 *	Win / Loss / Draw Records (#112)
 *  Every signed-in player's user_db row counts their finished games: friend games & AI games apart (db/db.records.js adds to them when a game closes,
 *  scripts/backfillRecords.js counted the games from before). Chess Cards games & games that ended before both sides moved aren't counted
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { scoreFor } = require("./rating.js");
const { AI_PLAYER_ID } = require("./games.js");

const RECORD_FIELDS = ["friend_wins", "friend_losses", "friend_draws", "ai_wins", "ai_losses", "ai_draws"]; // NUMBERS ON A user_db ROW

/* ---------------------------------------------------------------- */
// Record Field
/* ---------------------------------------------------------------- */
/**
 * @description The total one side's result adds to
 * @param  {[object]} gameData [game item]
 * @param  {[string]} color ["w" or "b"]
 * @param  {[string]} winner ["w", "b" or "draw"]
 * @return {[string]} field [one of RECORD_FIELDS, null when nothing is counted: a card game, a game that ended before both sides moved, or the AI's side]
 */
function recordField(gameData, color, winner) {
	if (gameData.mode?.S == "cards") { return null; }
	if (moveCount(gameData) < 2) { return null; } // BOTH SIDES MOVED, AS isRated ASKS (utils/rating.js)
	const playerId = color == "w" ? gameData.white_player_id.S : gameData.black_player_id.S;
	if (playerId == AI_PLAYER_ID) { return null; }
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

/* ---------------------------------------------------------------- */
// Count Records
/* ---------------------------------------------------------------- */
/**
 * @description A player's totals from a list of their games (the backfill), only finished games with a winner count
 * @param  {[array]} games [game items]
 * @param  {[string]} userId [the player]
 * @return {[object]} totals [{ friend_wins, friend_losses, friend_draws, ai_wins, ai_losses, ai_draws }]
 */
function countRecords(games, userId) {
	const totals = Object.fromEntries(RECORD_FIELDS.map((field) => [field, 0]));
	for (const game of games) {
		if (game.state?.S != "CLOSED" || !game.winner?.S) { continue; }
		const color = game.white_player_id.S == userId ? "w" : "b";
		const field = recordField(game, color, game.winner.S);
		if (field) { totals[field]++; }
	}
	return totals;
}


module.exports = { RECORD_FIELDS, recordField, readRecord, countRecords };
