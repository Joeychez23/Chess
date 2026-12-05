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
const { tellReadTimeout } = require("../../socket.js");
const { playerName } = require("../../utils/plainItems.js");
const chessShapers = require("./chess.shapers.js");
const chessGuards = require("./chess.guards.js");

/* ---------------------------------------------------------------- */
// Watch Game (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A friend game for a spectator. A read that closes it on time tells both players & the room, even when it's refused (tellReadTimeout)
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [spectatorGame | { status: 403, message: "This game can't be watched" } | { status: 404, message }]
 */
async function getWatchGame(req, res) {
	const response = await retrieveWatchGame(req.params.gameId);
	tellReadTimeout(response); // A REFUSED READ STILL TELLS THEM, ITS closed_game NEVER REACHES THE BROWSER
	if (!response.game_data) { return chessGuards.reply(res, { status: response.status, message: response.message }); }
	return res.json(spectatorGame(response));
}

/**
 * @description The whole game from white's side with both names, nothing that's only a player's (offers, requests, takebacks left)
 * @param  {[object]} response [{ status, game_data, message }]
 * @return {[object]} body [playerGame's, plus white_name, black_name, watching: true]
 */
function spectatorGame(response) {
	const gameData = response.game_data;
	return {
		...chessShapers.playerGame(response, gameData.white_player_id),
		white_name: playerName(gameData, "w"),
		black_name: playerName(gameData, "b"),
		watching: true,
		draw_offer: null,
		takeback_request: null,
		takebacks_left: null,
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
	if (response.status != 200) { return chessGuards.reply(res, { status: response.status, message: response.message }); }
	return res.json({
		status: 200,
		games: response.games.map(({ game_id, white_name, black_name }) => ({ game_id, white_name, black_name })),
	});
}


module.exports = { getWatchGame, spectatorGame, getLiveGames };
