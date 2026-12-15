/*
 *  dataClient.users.js  --  chess server
 *	Data Service Client: health, sessions & the requester's row
 *  Part of dataClient.js, which every other file requires (the tests patch its functions there)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { call, DELETE_ACCOUNT_WAIT } = require("./dataClient.call.js");


/* ---------------------------------------------------------------- */
// Health
/* ---------------------------------------------------------------- */
/**
 * @description The data service reads both tables (GET /api/health). Throws like any call when it's down or DynamoDB
 * can't answer.
 * @return {[object]} response [{ status: 200, message }]
 */
function checkTables() {
	return call("GET", "/health/tables");
}

/* ---------------------------------------------------------------- */
// Sessions
/* ---------------------------------------------------------------- */
/**
 * @description Signs a player in: the data service checks Auth0's id_token and that the user is the one it names, then
 * signs the session tokens
 * @param  {[string]} idToken [Auth0's id_token from the password login]
 * @param  {[object]} user [sessionUser(getAuth0User()), what the tokens hold]
 * @return {[object]} response [{ status: 200, access_token, refresh_token } | { status: 401, message } (a bad id_token,
 * or not its user)]
 */
function startSession(idToken, user) {
	return call("POST", "/session/login", { id_token: idToken, user });
}

/**
 * @description New session tokens from the refresh cookie, while the player's session hasn't been ended (logout,
 * Delete my data)
 * @return {[object]} response [{ status: 200, access_token, refresh_token } | { status: 401, message }]
 */
function refreshSession(refreshToken) {
	return call("POST", "/session/refresh", { refresh_token: refreshToken });
}

/**
 * @description Ends the player's session on every device (logout)
 */
function endSession(refreshToken) {
	return call("POST", "/session/logout", { refresh_token: refreshToken });
}

/* ---------------------------------------------------------------- */
// The Requester's Row
/* ---------------------------------------------------------------- */
/**
 * @description The requester's user_db row as stored
 * @param  {[boolean]} consistent [true = right after a save]
 * @return {[object]} response [{ status, user_data, message }, "User data not found" when there's no row (after Delete
 * my data, until the next login)]
 */
function retrieveUser(consistent) {
	return call("GET", `/users/me${consistent ? "?consistent=true" : ""}`);
}

/**
 * @description The requester's row with expired games and invites pruned, plus ai_game_id, friend_game_id,
 * open_game_list, closed_game_list, sent_invite and received_invites
 */
function myGames() {
	return call("GET", "/users/me?games=true");
}

/**
 * @description Saves the requester's default start settings
 * @param  {[object]} settings [{ ai_level, ai_color, friend_color }]
 */
function updateUserSettings(settings) {
	return call("POST", "/users/me/settings", settings);
}

/**
 * @description Saves the requester's username, { status: 409 } when someone else has it
 */
function claimUsername(username) {
	return call("POST", "/users/me/username", { username });
}

/**
 * @description Who holds a username, { status: 200, player_id, username } | { status: 404 }
 */
function findUsername(username) {
	return call("GET", `/users/named/${encodeURIComponent(username)}`);
}

/**
 * @description The usernames starting with a prefix, { status: 200, usernames }, names only
 */
function searchUsernames(prefix) {
	return call("GET", `/users/search?prefix=${encodeURIComponent(prefix)}`);
}

/**
 * @description A player's profile by username: { status: 200, player_id, username, rating, record, games, rating_history } | { status: 404 }
 */
function retrieveProfile(username) {
	return call("GET", `/users/profile/${encodeURIComponent(username)}`);
}

/**
 * @description The highest rated players with 10+ rated games, { status: 200, players: [{ username, rating, rated_games }] }
 */
function retrieveLeaderboard() {
	return call("GET", "/users/leaderboard");
}

/**
 * @description The requester's friends and requests, { status: 200, friends, sent, received }, each list
 * [{ player_id, username }]
 */
function retrieveFriends() {
	return call("GET", "/users/me/friends");
}

/**
 * @description One friend action on the player holding a username, saved on both rows
 * @param  {[string]} action ["request", "accept", "decline", "cancel", "remove", "block" or "unblock"]
 * @param  {[string]} username [the other player's username]
 * @param  {[string]} ref [unblock only: a blocked player without a username, from retrieveFriends' blocked]
 * @return {[object]} response [{ status: 200, player_id, message } | { status: 400 | 404 | 409, message }]
 */
function changeFriend(action, username, ref) {
	return call("POST", `/users/me/friends/${action}`, { username, ref });
}

/**
 * @description Deletes the requester's row and frees their username, once they've left every game (leaveAllGames).
 * They're taken off everyone's friend lists; friend_ids says who to tell.
 */
function deleteUser() {
	// Waits longer than other writes (Auth0's login is already gone by then)
	return call("POST", "/users/me/delete", undefined, DELETE_ACCOUNT_WAIT);
}


module.exports = { checkTables, startSession, refreshSession, endSession, retrieveUser, myGames, updateUserSettings, claimUsername, findUsername, searchUsernames, retrieveProfile, retrieveLeaderboard, retrieveFriends, changeFriend, deleteUser };
