/*
 *  userController.js  --  chess server
 *	User Routes
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveUser, updateUserSettings, claimUsername, searchUsernames, retrieveFriends, changeFriend, deleteUser } = require("../dataClient.js");
const { leaveAllGames, readSettings, isStatusDisplay } = require("./chess/index.js");
const { userPlayerId, httpStatus } = require("./answers.js");
const { isChatSetting } = require("./chess/chess.shapers.js");
const { checkUsername, readSearchPrefix } = require("../utils/username.js");
const { NOTIFY_FIELDS, LANGUAGES, isThemeName } = require("../utils/games.js");
const { disconnectPlayer, tellFriends, isOnline } = require("../socket.js");
const { deleteAuth0User } = require("../utils/auth0.js");
const { isDown } = require("../errors.js");

/* ---------------------------------------------------------------- */
// Get User
/* ---------------------------------------------------------------- */
/**
 * @description Returns the signed-in user from the access token (requireAuth runs first), same response shape the client has always read,
 * & their username from their user_db row (it can change, so it isn't in the token)
 * @return {[object]} response [{ status, userData, username (null until they pick one on the settings page), message }]
 */
async function getUser(req, res) {
	const user = await retrieveUser(true).catch(() => null); // THE REQUESTER'S ROW, CONSISTENT: THE SETTINGS PAGE READS IT RIGHT AFTER A SAVE. A FAILED READ STILL RETURNS THE USER
	return res.json({ status: 200, userData: req.user, username: user?.user_data?.username || null, message: "USER DATA FOUND" });
}

/* ---------------------------------------------------------------- */
// Save Settings (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description The settings page's Default start settings, Home's dropdowns start on them (GET /api/chess/user/:userId returns them)
 * @param  {[object]} req.body [{ ai_level, ai_color, friend_color }, anything that isn't a level or a color gets the default]
 * @return {[object]} response [{ status, settings (as saved), message: "Settings saved" }]
 */
async function saveSettings(req, res) {
	const { status_display, chat, language, theme, ...settings } = readSettings(req.body); // NOT status_display, chat, language, theme OR THE NOTIFY SWITCHES: EACH HAS ITS OWN ROUTE, SENDING THEM HERE WOULD OVERWRITE THE SAVED ONES
	for (const field of NOTIFY_FIELDS) { delete settings[field]; }
	const response = await updateUserSettings(settings); // THE REQUESTER'S ROW
	const message = response.status == 200 ? "Settings saved" : response.message; // THE DATA SERVICE'S OWN LINE NAMES THE PLAYER ID
	return res.status(httpStatus(response)).json({ status: httpStatus(response), settings, message });
}

/**
 * @description Refuses a Status display body that isn't "effects" or "badges". It runs before limitStatusDisplay, so a 400 spends no token
 * @param  {[object]} req.body [{ status_display }]
 * @return {[object]} response [{ status: 400, message } | next()]
 */
function checkStatusDisplay(req, res, next) {
	if (!isStatusDisplay(req.body?.status_display)) { return res.status(400).json({ status: 400, message: "Invalid status display" }); }
	return next();
}

/**
 * @description The Status display setting (the settings page's User Experience box, a card game's menu): how a card game draws statuses
 * @param  {[object]} req.body [{ status_display: "effects" | "badges" }, checked by checkStatusDisplay]
 * @return {[object]} response [{ status, settings: { status_display } (as saved), message: "Settings saved" }]
 */
const saveStatusDisplay = saveOneSetting({ field: "status_display", saved: "Settings saved", echo: "settings" }); // CHECKED BY checkStatusDisplay

/**
 * @description The Chat setting (the settings page's User Experience box): who can chat with the player in their friend games
 * @param  {[object]} req.body [{ chat: "on" | "quick" (quick messages only) | "off" }]
 * @return {[object]} response [{ status, settings: { chat } (as saved), message: "Settings saved" } | { status: 400, message }]
 */
const saveChatSetting = saveOneSetting({ field: "chat", valid: isChatSetting, invalid: "Invalid chat setting", saved: "Settings saved", echo: "settings" });

/**
 * @description The notification switches (the settings page's Notifications box, #124): any of the six NOTIFY_FIELDS, each a boolean
 * @param  {[object]} req.body [{ email_turn, email_invite, email_deadline, push_turn, push_invite, push_deadline }, one or more]
 * @return {[object]} response [{ status, settings (as saved), message } | { status: 400, message: "Invalid settings" }]
 */
async function saveNotifySettings(req, res) {
	const fields = Object.keys(req.body || {});
	if (!fields.length || fields.some((field) => !NOTIFY_FIELDS.includes(field) || typeof req.body[field] != "boolean")) {
		return res.status(400).json({ status: 400, message: "Invalid settings" });
	}
	const settings = Object.fromEntries(fields.map((field) => [field, req.body[field]]));
	const response = await updateUserSettings(settings); // ONLY THESE FIELDS, THE DATA SERVICE MERGES THEM INTO THE SAVED SETTINGS
	const message = response.status == 200 ? "Notification settings saved" : response.message; // THE DATA SERVICE'S OWN LINE NAMES THE PLAYER ID
	return res.status(httpStatus(response)).json({ status: httpStatus(response), settings, message });
}

/**
 * @description The account's language (Home & the settings page send the page's language, #71): what the player's emails & push are written in
 * @param  {[object]} req.body [{ language: one of LANGUAGES }]
 * @return {[object]} response [{ status, message: "Language saved" } | { status: 400, message: "Invalid language" }]
 */
const saveLanguage = saveOneSetting({ field: "language", valid: (language) => LANGUAGES.includes(language), invalid: "Invalid language", saved: "Language saved" });

/**
 * @description The account's board & piece theme (the settings page's Theme box, #153): a new device starts on it
 * @param  {[object]} req.body [{ theme: an id passing isThemeName }]
 * @return {[object]} response [{ status, theme (as saved), message: "Theme saved" } | { status: 400, message: "Invalid theme" }]
 */
const saveTheme = saveOneSetting({ field: "theme", valid: isThemeName, invalid: "Invalid theme", saved: "Theme saved", echo: "field" });

/**
 * @description A handler that saves one setting: only that field, the data service merges it into the saved settings
 * @param  {[object]} setting [{ field (the body's & the settings' key), valid (value => boolean, left out = checked before), invalid (the 400's message),
 * saved (our own message on a 200, left out = the data service's), echo ("settings": { settings: { field } }, "field": { field }, left out = neither) }]
 * @return {[function]} handler [(req, res) => { status, ..., message } | { status: 400, message: invalid }]
 */
function saveOneSetting({ field, valid, invalid, saved, echo }) {
	return async function (req, res) {
		if (valid && !valid(req.body?.[field])) { return res.status(400).json({ status: 400, message: invalid }); }
		const settings = { [field]: req.body[field] };
		const response = await updateUserSettings(settings);
		const status = httpStatus(response);
		const message = saved && response.status == 200 ? saved : response.message; // THE DATA SERVICE'S OWN LINE CAN NAME THE PLAYER ID
		const echoed = echo == "settings" ? { settings } : echo == "field" ? settings : {};
		return res.status(status).json({ status, ...echoed, message });
	};
}

/* ---------------------------------------------------------------- */
// Save Username (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description The settings page's Username, the name friends see on invites & games. Home sends a player who has none to the settings page first
 * @param  {[object]} req.body [{ username }, 3 - 20 letters, numbers, _ or -, unique ignoring case (utils/username.js)]
 * @return {[object]} response [{ status, username (as saved), message: "Settings saved" } | { status: 400, message } (can't be used) | { status: 409, message } (taken)]
 */
async function saveUsername(req, res) {
	const checked = checkUsername(req.body?.username);
	if (checked.message) { return res.status(400).json({ status: 400, message: checked.message }); }
	const response = await claimUsername(checked.username); // THE DATA SERVICE CHECKS THE RULES AGAIN
	const message = response.status == 200 ? "Settings saved" : response.message; // THE DATA SERVICE'S OWN LINE NAMES THE PLAYER ID
	return res.status(response.status).json({ ...response, message });
}

/* ---------------------------------------------------------------- */
// Search Players (GET)
/* ---------------------------------------------------------------- */
/**
 * @description Home's player search as you type: the usernames starting with what was typed, ignoring capitals. Names only, never an email or Auth0 id
 * @param  {[string]} req.query.q [at least 2 characters a username can have, anything else finds nobody]
 * @return {[object]} response [{ status: 200, usernames (at most 10, sorted) }]
 */
async function searchPlayers(req, res) {
	const prefix = readSearchPrefix(req.query.q);
	if (!prefix) { return res.json({ status: 200, usernames: [] }); }
	const response = await searchUsernames(prefix);
	return res.status(response.status).json({ status: response.status, usernames: response.usernames || [] });
}

/* ---------------------------------------------------------------- */
// Friends (#40)
/* ---------------------------------------------------------------- */
/**
 * @description The Friends page & Home's waiting line. Names only, never an email or Auth0 id. online is read when this is asked: a socket open on Home, Friends or in a friend game
 * @return {[object]} response [{ status: 200, friends: [{ username, online, watch_game_id (their friend game anyone can watch | null) }], sent: [{ username }], received: [{ username }],
 * blocked: [{ username } | { username: null, ref }] (the players they blocked, ref for one without a username) }]
 */
async function getFriends(req, res) {
	const response = await retrieveFriends();
	if (response.status != 200) { return res.status(response.status).json({ status: response.status, message: response.message }); }
	const names = (players) => players.map(({ username }) => ({ username }));
	return res.json({
		status: 200,
		friends: response.friends.map(({ player_id, username, watch_game_id }) => ({ username, online: isOnline(player_id), watch_game_id: watch_game_id || null })),
		sent: names(response.sent),
		received: names(response.received),
		blocked: (response.blocked || []).map(({ username, ref }) => (username ? { username } : { username: null, ref }))
	});
}

/**
 * @description One friend action on the player holding a username, then both players' tabs redraw (socket "friends")
 * @param  {[string]} action ["request", "accept", "decline", "cancel", "remove", "block" or "unblock"]
 * @return {[function]} route [req.body: { username }, or for unblock { ref } (getFriends' blocked), answers { status, message }]
 */
function friendAction(action) {
	return async function (req, res) {
		const ref = action === "unblock" && typeof req.body?.ref === "string" ? req.body.ref.slice(0, 64) : undefined;
		const response = await changeFriend(action, req.body?.username, ref);
		if (response.status == 200) { tellFriends(userPlayerId(req.user), response.player_id); }
		return res.status(response.status).json({ status: response.status, message: response.message });
	};
}

/* ---------------------------------------------------------------- */
// Delete Account (DELETE)
/* ---------------------------------------------------------------- */
/**
 * @description Delete my account (the settings page): deletes the Auth0 login, leaves every game (forfeits, cancels & declines), takes the player off everyone's friend lists,
 * replaces their name in their finished friend games, deletes their user_db row & frees their username. The client logs out after this.
 * Auth0 goes first: a refusal there changes nothing, & the session still works until the row is gone, so a failure later on can be pressed again (Auth0's delete is safe to repeat)
 * @return {[object]} response [{ status, message }]
 */
async function deleteUserData(req, res) {
	const playerId = userPlayerId(req.user);
	try {
		await deleteAuth0User(req.user.user_id);
	} catch (err) {
		if (isDown(err)) { throw err; } // AUTH0 DIDN'T ANSWER: 503 "Try again in a moment"
		console.error(err.message); // A REFUSAL, E.G. A MANAGEMENT TOKEN WITHOUT delete:users
		return res.status(500).json({ status: 500, message: "Couldn't delete the account" });
	}
	await leaveAllGames(playerId);
	const response = await deleteUser(); // THE DATA SERVICE REFUSES IT WHILE A GAME OR INVITE IS LEFT
	tellFriends(...(response.friend_ids || []));
	if (response.status == 200) { disconnectPlayer(playerId); } // THEIR SESSION IS OVER, THEIR OPEN SOCKETS ON EVERY DEVICE ARE CLOSED (#298)
	return res.status(httpStatus(response)).json({ status: httpStatus(response), message: response.message });
}


module.exports = { getUser, saveSettings, checkStatusDisplay, saveStatusDisplay, saveChatSetting, saveNotifySettings, saveLanguage, saveTheme, saveUsername, deleteUserData, searchPlayers, getFriends, friendAction };
