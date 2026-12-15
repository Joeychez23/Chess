/*
 *  game.watch.js  --  data service
 *	Game Routes: spectating
 *  A friend game read by a signed in player who isn't in it (watchable, utils/games.js) & the friend games being played that can be watched.
 *  Nothing here saves: a spectator can never change a game
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveGame, retrieveLiveGames, retrieveRatings } = require("../../db/index.js");
const { watchable } = require("../../utils/games.js");
const { refuse } = require("../../utils/refuse.js");
const { closedOnRead } = require("./game.shared.js");

/* ---------------------------------------------------------------- */
// Watch Game (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A game for any signed in player, only when it can be watched. Every game that can't answers one refusal, whatever the reason.
 * Always a consistent read: a spectator reads right after a room event & must see the save that sent it. Both players' ratings come with it,
 * for the names by the clocks (#582)
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [retrieveGame's { status, game_data, message, timed_out? } plus ratings ({ player id: { rating, rated_games } }), "Game data not found" is { status: 404, message } |
 * { status: 403, message: "This game can't be watched", timed_out?, closed_game? }]
 */
async function watchGame(req, res) {
	const response = await retrieveGame(req.params.gameId, true);
	// Game not found
	if (!response.game_data) { return res.json(response); }
	// A read that closed the game on time: the chess server tells both players, even when this spectator is refused
	const closed = closedOnRead(response) || {};
	if (!watchable(response.game_data)) { return refuse(req, res, 403, "This game can't be watched", closed); }
	const players = [response.game_data.white_player_id.S, response.game_data.black_player_id.S];
	return res.json({ ...response, ratings: await retrieveRatings(players) });
}

/* ---------------------------------------------------------------- */
// Live Games (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The friend games being played that can be watched, for any signed in player: names & game ids only
 * @return {[object]} response [retrieveLiveGames' { status: 200, games: [{ game_id, white_name, black_name }], message }]
 */
async function liveGames(req, res) {
	return res.json(await retrieveLiveGames());
}


module.exports = { watchGame, liveGames };
