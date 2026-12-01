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

const path = require("path");
const { readSessionUser } = require("../middleware/auth.js");
const { retrieveProfile, retrieveLeaderboard } = require("../dataClient.js");
const { userPlayerId, reply } = require("./chess/index.js");
const { gameSummary } = require("./chess/chess.shapers.js");
const { checkUsername } = require("../utils/username.js");
const { ratingSummary } = require("../utils/rating.js");

const BUILD_DIR = path.join(__dirname, "../../client/dist"); // SAME FOLDER pageController.js SENDS ITS PAGES FROM
const NO_PLAYER = "No player has that username";

/* ---------------------------------------------------------------- */
// Profile (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A player's profile for /u/:username, found by their username in any capitals. The games are told from the profile owner's side
 * @param  {[string]} req.params.username [the name in the url, one no username could be finds nobody]
 * @return {[object]} response [{ status: 200, username, is_me, rating ({ rating, provisional, rated_games }),
 * record ({ friend: { wins, losses, draws }, ai: { wins, losses, draws } }),
 * recent_games ([{ game_id, mode, ai, ai_level, opponent_name, player_color, winner, reason, can_replay }], newest first, at most 20),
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
		record: response.record,
		recent_games: response.games.map((game) => recentGame(game, response.player_id, viewerId)),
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
 * @return {[object]} game [{ game_id, mode, ai, ai_level, opponent_name, player_color, winner, reason,
 * can_replay (the viewer played in it: the replay only loads a player's own games, & a card game has no replay) }]
 */
function recentGame(game, ownerId, viewerId) {
	const { game_id, mode, ai, ai_level, opponent_name, player_color } = gameSummary(game, ownerId);
	return {
		game_id, mode, ai, ai_level, opponent_name, player_color,
		winner: game.winner || null,
		reason: game.reason || null,
		can_replay: mode != "cards" && (viewerId == game.white_player_id || viewerId == game.black_player_id),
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
	return res.sendFile(path.join(BUILD_DIR, "profile.html"));
}

/**
 * @description /leaderboard -> leaderboard.html. Signed out players sign in first
 */
function leaderboardPage(req, res) {
	if (!readSessionUser(req)) { return res.redirect(`/api/auth/resume?returnTo=${encodeURIComponent(req.originalUrl)}`); }
	return res.sendFile(path.join(BUILD_DIR, "leaderboard.html"));
}


module.exports = { getProfile, getLeaderboard, profilePage, leaderboardPage };
