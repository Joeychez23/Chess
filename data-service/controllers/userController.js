/*
 *  userController.js  --  data service
 *	User Routes
 *  A signed in player's own user_db row: reading it (with their games), their Default start settings, their username, their friends & Delete my data.
 *  Every route is on the requester's row only, the player id comes from their token (middleware/player.js)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveUser, pruneOpenGames, pruneClosedGames, pruneInvites, updateUserSettings, claimUsername, findUsername, searchUsernames, deleteUser, changeFriends, retrieveFriends, findBlocked, leaveFriends, erasePlayer, retrieveProfile, retrieveLeaderboard } = require("../db/index.js");
const { checkUsername, readSearchPrefix } = require("../utils/username.js");
const { readAiLevel, isColor, NOTIFY_FIELDS, LANGUAGES, isThemeName } = require("../utils/games.js");
const { currentGame } = require("./game/index.js");
const { refuse } = require("../utils/refuse.js");
const { FRIEND_ACTIONS } = require("../utils/friends.js");
const { CHAT_MODES } = require("../utils/chat.js");

/* ---------------------------------------------------------------- */
// Get User (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The requester's row as stored. With games, expired games & invites are pruned first & the open games are added (what Home lists)
 * @param  {[string]} req.query.consistent ["true" = a strongly consistent read, right after a save]
 * @param  {[string]} req.query.games ["true" = also ai_game_id, friend_game_id, open_game_list, closed_game_list, sent_invite & received_invites (pruneOpenGames, pruneClosedGames, pruneInvites)]
 * @return {[object]} response [retrieveUser's { status, user_data, message }, "User data not found" ({ status: 404 }) for a player with no row yet]
 */
async function getMe(req, res) {
	const response = await retrieveUser(req.player.id, req.query.consistent == "true");
	if (response.user_data && req.query.games == "true") { response.user_data = await pruneInvites(await pruneClosedGames(await pruneOpenGames(response.user_data))); }
	return res.json(withoutSession(response));
}

/* ---------------------------------------------------------------- */
// Save Settings (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The requester's settings (the settings page): Default start settings & how statuses show. Each field is optional, at least one is sent,
 * every one sent must be a real value (the chess server defaults bad ones before this). Only the sent fields change, the rest stay (updateUserSettings)
 * @param  {[object]} req.body [{ ai_level (600 - 3200 in steps of 100), ai_color, friend_color ("w" | "b" | "random"), status_display ("effects" | "badges"),
 * chat ("on" | "quick" | "off"), the six NOTIFY_FIELDS switches (booleans), language (one of LANGUAGES, what emails & push are written in), theme (isThemeName, the board & piece theme) }]
 * @return {[object]} response [updateUserSettings' { status, user_data, message }]
 */
const SETTING_CHECKS = {
	ai_level: (value) => !!readAiLevel(value),
	ai_color: isColor,
	friend_color: isColor,
	status_display: (value) => value === "effects" || value === "badges",
	chat: (value) => CHAT_MODES.includes(value), // #108
	...Object.fromEntries(NOTIFY_FIELDS.map((field) => [field, (value) => typeof value == "boolean"])), // #124
	language: (value) => LANGUAGES.includes(value), // #71
	theme: isThemeName // #153
};
async function saveSettings(req, res) {
	const settings = req.body || {};
	const fields = Object.keys(settings);
	if (!fields.length || fields.some((field) => !Object.hasOwn(SETTING_CHECKS, field) || settings[field] == null || !SETTING_CHECKS[field](settings[field]))) { return refuse(req, res, 400, "Invalid settings"); } // OWN NAMES ONLY (NOT "constructor"); A NULL WOULD QUIETLY RESET A STORED FIELD NOW THAT SAVES MERGE
	return res.json(withoutSession(await updateUserSettings(req.player.id, settings)));
}

/**
 * @description A row as it's answered: without its session id, which stays in this service (controllers/sessionController.js),
 * or its push subscriptions, which only the chess server's notify read gets (db/db.notify.js)
 * @param  {[object]} response [{ status, user_data, message }]
 * @return {[object]} response [the same, user_data.sid & user_data.push_subs removed]
 */
function withoutSession(response) {
	if (response.user_data) { delete response.user_data.sid; delete response.user_data.push_subs; }
	return response;
}

/* ---------------------------------------------------------------- */
// Save Username (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The requester's username, unique ignoring capitals (claimUsername). The rules are checked again (utils/username.js)
 * @param  {[object]} req.body [{ username }]
 * @return {[object]} response [claimUsername's { status, username, message }, { status: 409 } when someone else has it]
 */
async function saveUsername(req, res) {
	const checked = checkUsername(req.body?.username);
	if (checked.message) { return refuse(req, res, 400, checked.message); }
	return res.json(await claimUsername(req.player.id, checked.username));
}

/* ---------------------------------------------------------------- */
// Find Username (GET)
/* ---------------------------------------------------------------- */
/**
 * @description Who holds a username, ignoring capitals. The chess server's invite by username (a name that breaks the rules can't be held)
 * @param  {[string]} req.params.username [the name as typed]
 * @return {[object]} response [findUsername's { status: 200, player_id, username, message } | { status: 404, message }]
 */
async function findByUsername(req, res) {
	const checked = checkUsername(req.params.username);
	if (!checked.username) { return res.json({ status: 404, message: "Username not found" }); }
	return res.json(await findUsername(checked.username));
}

/* ---------------------------------------------------------------- */
// Search Usernames (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The usernames starting with what was typed, ignoring capitals. Names only, never who holds them
 * @param  {[string]} req.query.prefix [the start of a name, nothing is found for one no name could start with]
 * @return {[object]} response [{ status: 200, usernames, message }]
 */
async function searchByUsername(req, res) {
	const prefix = readSearchPrefix(req.query.prefix);
	if (!prefix) { return res.json({ status: 200, usernames: [], message: "Nothing to search for" }); }
	return res.json(await searchUsernames(prefix));
}

/* ---------------------------------------------------------------- */
// Profile (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A player's profile by username, ignoring capitals: their rating, record, newest finished games & rating history.
 * The chess server shapes it for the browser & keeps player_id to itself
 * @param  {[string]} req.params.username [the name as typed]
 * @return {[object]} response [retrieveProfile's { status: 200, player_id, username, rating, record, games, rating_history, blocked (the requester
 * blocked them), message } | { status: 404, message }]
 */
async function getProfile(req, res) {
	const checked = checkUsername(req.params.username);
	const found = checked.username ? await findUsername(checked.username) : null;
	if (!found?.player_id) { return res.json({ status: 404, message: "Username not found" }); }
	return res.json(await retrieveProfile(found.player_id, found.username, req.player.id));
}

/* ---------------------------------------------------------------- */
// Leaderboard (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The highest rated players with 10+ rated games. Names & ratings only, never who holds them
 * @return {[object]} response [retrieveLeaderboard's { status: 200, players: [{ username, rating, rated_games }], message }]
 */
async function getLeaderboard(req, res) {
	return res.json(await retrieveLeaderboard());
}

/* ---------------------------------------------------------------- */
// Friends (#40)
/* ---------------------------------------------------------------- */
/**
 * @description The requester's friends & friend requests
 * @return {[object]} response [retrieveFriends' { status: 200, friends, sent, received, blocked, message }, each list [{ player_id, username }],
 * blocked [{ username } | { username: null, ref }]]
 */
async function getFriends(req, res) {
	return res.json(await retrieveFriends(req.player.id));
}

/**
 * @description One friend action on another player (friendTarget), saved on both rows (changeFriends)
 * @param  {[string]} action ["request", "accept", "decline", "cancel", "remove", "block" or "unblock", utils/friends.js]
 * @return {[function]} route [req.body: { username }, or for unblock { ref } (a blocked player without a username, retrieveFriends),
 * answers { status, player_id (the chess server tells them), message } | { status: 400 | 404 | 409, message }]
 */
function friendAction(action) {
	return async function (req, res) {
		const me = req.player.id;
		const target = await friendTarget(action, me, req.body);
		if (!target.them) { return res.json(target); }
		const { them } = target;
		return res.json({ ...(await changeFriends(me, them, (mine, theirs) => FRIEND_ACTIONS[action](mine, theirs, me, them))), player_id: them });
	};
}

/**
 * @description Who a friend action is on: the player holding the username, or for an unblock without one, the player its ref names on the
 * requester's own blocked list (findBlocked)
 * @param  {[string]} action [the friend action, only "unblock" takes a ref]
 * @param  {[string]} me [the requester's id]
 * @param  {[object]} body [req.body: { username } | { ref }, untrusted]
 * @return {[object]} target [{ them (their player id) } | the refusal: { status: 400 | 404, message }]
 */
async function friendTarget(action, me, body) {
	if (action === "unblock" && !body?.username && typeof body?.ref === "string" && body.ref) {
		const them = await findBlocked(me, body.ref);
		return them ? { them } : { status: 404, message: "You haven't blocked them" };
	}
	const checked = checkUsername(body?.username);
	const found = checked.username ? await findUsername(checked.username) : null;
	if (!found?.player_id) { return { status: 404, message: "No player has that username" }; }
	if (found.player_id == me) { return { status: 400, message: "That's your username" }; }
	return { them: found.player_id };
}

/* ---------------------------------------------------------------- */
// Delete My Data (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Deletes the requester's row & frees their username. Only once they've left every game: the chess server forfeits their open games,
 * cancels their sent invite & declines the ones they got first (through the game routes), so no game is left waiting on a row that's gone.
 * They're taken off everyone's friend & blocked lists, erased from every game (deleted, or anonymized in friend games) & their reports deleted here
 * @return {[object]} response [deleteUser's { status, message } & friend_ids (the players to tell)]
 */
async function deleteMe(req, res) {
	const playerId = req.player.id;
	if ((await currentGame(playerId, true)) || (await currentGame(playerId, false))) { return refuse(req, res, 409, "Leave your open games first"); }
	const user = await retrieveUser(playerId, true);
	if (user.user_data) {
		const invites = await pruneInvites(user.user_data);
		if (invites.sent_invite || invites.received_invites.length) { return refuse(req, res, 409, "Answer your invites first"); }
	}
	const left = await leaveFriends(playerId);
	if (left.status != 200) { return res.json(left); }
	await erasePlayer(playerId); // Throws before the row goes, so Delete my account can run again
	return res.json({ ...(await deleteUser(playerId)), friend_ids: left.friend_ids });
}


module.exports = { getMe, saveSettings, saveUsername, findByUsername, searchByUsername, getProfile, getLeaderboard, getFriends, friendAction, deleteMe };
