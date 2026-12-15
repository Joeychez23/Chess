/*
 *  chess.watch.js  --  chess server
 *	Chess Routes: spectating (#104, #106)
 *  A friend game as anyone signed in sees it (from white's side, names only, nothing that plays) & the friend games being played.
 *  Which games can be watched is the data service's call (watchable in utils/games.js), the bodies here never carry a player id
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveWatchGame, retrieveLiveGames } = require("../../dataClient.js");
const { playerName, readRating } = require("../../utils/plainItems.js");
const { ratingSummary } = require("../../utils/rating.js");
const chessShapers = require("./chess.shapers.js");
const chessGuards = require("./chess.guards.js");
const { refusal } = require("../answers.js");
const { armClock } = require("../../utils/clockTimers.js");

/* ---------------------------------------------------------------- */
// Watch Game (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A friend game for a spectator. A read that closes it on time tells both players & the room (the data client tells them, refused or not)
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [spectatorGame | { status: 403, message: "This game can't be watched" } | { status: 404, message }]
 */
async function getWatchGame(req, res) {
	const response = await retrieveWatchGame(req.params.gameId);
	if (!response.game_data) { return chessGuards.reply(res, refusal(response)); }
	armClock(response.game_data); // A TIMED GAME'S FLAG GETS ITS TIMER (utils/clockTimers.js), LIKE A PLAYER'S READ & THE SPECTATOR'S SOCKET JOIN
	return res.json(spectatorGame(response));
}

/**
 * @description The whole game from white's side with both names. A standing draw offer or takeback request by color, nothing else that's only a player's (takebacks left)
 * @param  {[object]} response [{ status, game_data, ratings ({ player id: { rating, rated_games } }), message }]
 * @return {[object]} body [playerGame's, plus white_name, black_name, white_rating & black_rating ({ rating, provisional, rated_games }), watching: true]
 */
function spectatorGame(response) {
	const gameData = response.game_data;
	const rating = (playerId) => ratingSummary(response.ratings?.[playerId] || readRating(null)); // BY COLOR, NEVER THE ID
	return {
		...chessShapers.playerGame(response, gameData.white_player_id),
		white_name: playerName(gameData, "w"),
		black_name: playerName(gameData, "b"),
		white_rating: rating(gameData.white_player_id),
		black_rating: rating(gameData.black_player_id),
		watching: true,
		takebacks_left: null, // draw_offer & takeback_request STAY: COLORS, NO IDS (#520)
		chat: false, // SPECTATORS NEVER SEE CHAT
	};
}

/* ---------------------------------------------------------------- */
// Live Games (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The friend games being played that can be watched, newest move first, at most 50 (the Live Games page)
 * @return {[object]} response [{ status: 200, games: [{ game_id, white_name, black_name }] }]
 */
async function getLiveGames(req, res) {
	const response = await retrieveLiveGames();
	if (response.status != 200) { return chessGuards.reply(res, refusal(response)); }
	return res.json({
		status: 200,
		games: response.games.map(({ game_id, white_name, black_name }) => ({ game_id, white_name, black_name })),
	});
}


module.exports = { getWatchGame, getLiveGames };
