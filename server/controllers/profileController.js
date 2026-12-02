/*
 *  profileController.js  --  chess server
 *	Profiles & Leaderboard (#113, #114, #69)
 *  A player's profile (their record, recent games & rating history) & the top rated players, plus the two pages that show them.
 *  Every answer is built field by field here: a username is all that names a player, never an email or an Auth0 id
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { readSessionUser } = require("../middleware/auth.js");
const { sendPage } = require("./pageController.js");
const { retrieveProfile, retrieveLeaderboard } = require("../dataClient.js");
const { userPlayerId, reply } = require("./chess/index.js");
const { gameSummary } = require("./chess/chess.shapers.js");
const { checkUsername } = require("../utils/username.js");
const { ratingSummary } = require("../utils/rating.js");
const { puzzleSummary } = require("./chess/chess.puzzle.js");

const NO_PLAYER = "No player has that username";
const DELETED_NAME = "Deleted player"; // The data service's name for a deleted account in their friend games (db.prune.js), their id stays

/* ---------------------------------------------------------------- */
// Profile (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A player's profile for /u/:username, found by their username in any capitals. The games are told from the profile owner's side
 * @param  {[string]} req.params.username [the name in the url, one no username could be finds nobody]
 * @return {[object]} response [{ status: 200, username, is_me, rating ({ rating, provisional, rated_games }), puzzle_rating ({ rating, provisional, attempts }),
 * record ({ friend: { wins, losses, draws }, ai: { wins, losses, draws } }),
 * recent_games ([{ game_id, mode, ai, ai_level, opponent_name, player_color, winner, reason, can_replay, can_open }], newest first, at most 20),
 * rating_history ([{ at, rating }], oldest first), watch_game_id (their friend game anyone can watch | null), blocked (the viewer blocked them) } | { status: 404, message }]
 */
async function getProfile(req, res) {
	const checked = checkUsername(req.params.username);
	if (!checked.username) { return res.status(404).json({ status: 404, message: NO_PLAYER }); }
	const response = await retrieveProfile(checked.username);
	if (response.status == 404) { return res.status(404).json({ status: 404, message: NO_PLAYER }); }
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }

	const viewerId = userPlayerId(req.user);
	return res.json({
		status: 200,
		username: response.username,
		is_me: response.player_id == viewerId,
		rating: ratingSummary(response.rating),
		puzzle_rating: puzzleSummary(response.puzzle_rating), // { rating, rd, vol, attempts } FROM THE DATA SERVICE, THE START WHEN ABSENT
		record: response.record,
		recent_games: response.games.map((game) => recentGame(game, response.player_id, viewerId, response.names)),
		rating_history: response.rating_history.map(({ at, rating }) => ({ at, rating })),
		watch_game_id: response.watch_game_id || null,
		blocked: !!response.blocked,
	});
}

/**
 * @description One finished game on a profile, from the profile owner's side
 * @param  {[object]} game [game item]
 * @param  {[string]} ownerId [whose profile it is]
 * @param  {[string]} viewerId [who's looking]
 * @param  {[object]} names [{ [player_id]: username } the opponents' current names, undefined when the data service couldn't read them: the saved names show]
 * @return {[object]} game [{ game_id, mode, ai, ai_level, opponent_name (their name now, null when their row is gone), player_color, winner, reason,
 * can_replay (the viewer played in it: the replay only loads a player's own games, & a card game has no replay),
 * can_open (a card game the viewer played in: it opens on its final board) }]
 */
function recentGame(game, ownerId, viewerId, names) {
	const { game_id, mode, ai, ai_level, opponent_name: savedName, player_color } = gameSummary(game, ownerId);
	const opponentId = player_color == "w" ? game.black_player_id : game.white_player_id;
	const opponent_name = names && opponentId && !ai && savedName != DELETED_NAME ? (Object.hasOwn(names, opponentId) && names[opponentId]) || null : savedName;
	const played = !!viewerId && (viewerId == game.white_player_id || viewerId == game.black_player_id);
	return {
		game_id, mode, ai, ai_level, opponent_name, player_color,
		winner: game.winner || null,
		reason: game.reason || null,
		can_replay: mode != "cards" && played,
		can_open: mode == "cards" && played,
	};
}

/* ---------------------------------------------------------------- */
// Leaderboard (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The top rated players for /leaderboard: only players with 10 rated games are ranked
 * @return {[object]} response [{ status: 200, players: [{ rank (from 1), username, rating, rated_games }] }]
 */
async function getLeaderboard(req, res) {
	const response = await retrieveLeaderboard();
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	return res.json({
		status: 200,
		players: response.players.map(({ username, rating, rated_games }, i) => ({ rank: i + 1, username, rating, rated_games })),
	});
}

/* ---------------------------------------------------------------- */
// Pages
/* ---------------------------------------------------------------- */
/**
 * @description /u/:username -> profile.html, the page asks for the profile itself & says when nobody has the name. Signed out players sign in first
 */
function profilePage(req, res) {
	if (!readSessionUser(req)) { return res.redirect(`/api/auth/resume?returnTo=${encodeURIComponent(req.originalUrl)}`); }
	return sendPage(res, "profile.html");
}

/**
 * @description /leaderboard -> leaderboard.html. Signed out players sign in first
 */
function leaderboardPage(req, res) {
	if (!readSessionUser(req)) { return res.redirect(`/api/auth/resume?returnTo=${encodeURIComponent(req.originalUrl)}`); }
	return sendPage(res, "leaderboard.html");
}


module.exports = { getProfile, getLeaderboard, profilePage, leaderboardPage, recentGame };
