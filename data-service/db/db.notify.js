/*
 *  db.notify.js  --  data service
 *	Chess Move Engine
 *  Notifications (#84): what the chess server reads before it tells a player something (their switches, their push subscriptions,
 *  a block, whether it's their move), the push subscriptions on their user_db row, and claiming the deadline warnings that are due
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { NOTIFY_FIELDS, LANGUAGES, PUSH_MAX_SUBSCRIPTIONS, isAiGame, gameOpen, gamePending, turnColor, playerColor, playerName } = require("../utils/games.js");
const dbClient = require("./db.client.js");
const dbUsers = require("./db.users.js");
const dbFriends = require("./db.friends.js");
const dbGames = require("./db.games.js");

const SWITCH_DEFAULTS = Object.fromEntries(NOTIFY_FIELDS.map((field) => [field, field.startsWith("push_")])); // EMAIL OFF UNTIL THEY TURN IT ON, PUSH ON (IT STILL NEEDS A DEVICE)
const PUSH_SAVE_TRIES = 3; // A SAVE THAT LOST A RACE (ANOTHER DEVICE AT THE SAME INSTANT) READS THE ROW AGAIN
const CLAIM_LIMIT = 25; // DEADLINE WARNINGS HANDED OUT PER CLAIM

/* ---------------------------------------------------------------- */
// Notify target (GET)
/* ---------------------------------------------------------------- */
/**
 * @description What a notification to a player needs, read at send time so a switch turned off or a block made a moment ago counts
 * @param  {[string]} playerId [who'd be told]
 * @param  {[string]} fromId [the other player, left out = not blocked]
 * @param  {[string]} gameId [left out = turn is false]
 * @return {[object]} response [{ status: 200, notify: { settings (the six switches, defaults applied, & language: "en" unless a listed one is saved), push_subs, blocked, turn } } | { status: 404, message }]
 */
async function retrieveNotifyTarget(playerId, fromId, gameId) {
	const user = await dbUsers.retrieveUser(playerId, true);
	if (!user.user_data) { return user; }
	const stored = dbUsers.storedSettings(user.user_data.settings?.S);
	const settings = Object.fromEntries(NOTIFY_FIELDS.map((field) => [field, typeof stored[field] == "boolean" ? stored[field] : SWITCH_DEFAULTS[field]]));
	settings.language = LANGUAGES.includes(stored.language) ? stored.language : "en"; // WHAT THE EMAIL & PUSH ARE WRITTEN IN (#71)
	const [blocked, turn] = await Promise.all([fromId ? dbFriends.blockedEither(playerId, fromId) : false, gameId ? onTheirMove(playerId, gameId) : false]);
	return { status: 200, notify: { settings, push_subs: readPushSubs(user.user_data), blocked, turn }, message: "Notify target" };
}

/**
 * @description Whether it's a player's move in an open friend chess game (not an AI game, a card game or an invite)
 * @return {[boolean]} turn
 */
async function onTheirMove(playerId, gameId) {
	const { game_data: game } = await dbGames.retrieveGame(gameId, true);
	if (!game || isAiGame(game) || game.mode?.S == "cards" || gamePending(game) || !gameOpen(game)) { return false; }
	if (playerId != game.white_player_id.S && playerId != game.black_player_id.S) { return false; }
	return turnColor(game) == playerColor(playerId, game);
}

/* ---------------------------------------------------------------- */
// Push subscriptions (POST)
/* ---------------------------------------------------------------- */
/**
 * @description A row's push subscriptions, [] when there are none or the attribute isn't a JSON list
 * @param  {[object]} userData [user row]
 * @return {[array]} subscriptions [[{ endpoint, keys: { p256dh, auth } }], oldest first]
 */
function readPushSubs(userData) {
	try {
		const subs = JSON.parse(userData?.push_subs?.S || "[]");
		return Array.isArray(subs) ? subs.filter((sub) => typeof sub?.endpoint == "string" && typeof sub.keys?.p256dh == "string" && typeof sub.keys?.auth == "string") : []; // A BROKEN ENTRY IS DROPPED, NOT TRIPPED OVER
	} catch { return []; }
}

/**
 * @description Saves a device's subscription, replacing one with the same endpoint; past PUSH_MAX_SUBSCRIPTIONS the oldest goes
 * @param  {[string]} playerId [the signed in requester]
 * @param  {[object]} subscription [{ endpoint, keys: { p256dh, auth } }, checked in notifyController.js]
 * @return {[object]} response [changePushSubs' { status, message }]
 */
function savePushSub(playerId, subscription) {
	return changePushSubs(playerId, (subs) => [...subs.filter((sub) => sub.endpoint != subscription.endpoint), subscription].slice(-PUSH_MAX_SUBSCRIPTIONS));
}

/**
 * @description Removes subscriptions by endpoint. One that isn't there, or a player with no row, is fine
 * @param  {[string]} playerId [whose]
 * @param  {[array]} endpoints [strings]
 * @return {[object]} response [changePushSubs' { status, message }]
 */
function removePushSubs(playerId, endpoints) {
	return changePushSubs(playerId, (subs) => subs.filter((sub) => !endpoints.includes(sub.endpoint)));
}

/**
 * @description Whether a device's subscription is on the player's row (the settings page asks, so one the server dropped is saved again)
 * @param  {[string]} playerId [the signed in requester]
 * @param  {[string]} endpoint [the device's endpoint]
 * @return {[object]} response [{ status: 200, saved: boolean }, false for a player with no row]
 */
async function hasPushSub(playerId, endpoint) {
	const user = await dbUsers.retrieveUser(playerId, true);
	return { status: 200, saved: readPushSubs(user.user_data).some((sub) => sub.endpoint == endpoint) };
}

/**
 * @description Changes a row's push_subs, only if they haven't changed since the read (two devices at once both land), up to PUSH_SAVE_TRIES reads.
 * A player with no row has nothing to change (no row is made)
 * @param  {[string]} playerId [whose]
 * @param  {[function]} change [subscriptions -> the new subscriptions]
 * @return {[object]} response [{ status: 200 | 500, message }]
 */
async function changePushSubs(playerId, change) {
	for (let tries = 0; tries < PUSH_SAVE_TRIES; tries++) {
		const user = await dbUsers.retrieveUser(playerId, true);
		if (!user.user_data) { return { status: 200, message: "No subscriptions to change" }; }
		const read = user.user_data.push_subs;
		const params = {
			TableName: dbClient.USER_TABLE,
			Key: { user_id: { S: playerId } },
			UpdateExpression: "SET push_subs = :subs",
			ConditionExpression: `attribute_exists(user_id) AND ${read ? "push_subs = :read" : "attribute_not_exists(push_subs)"}`,
			ExpressionAttributeValues: { ":subs": { S: JSON.stringify(change(readPushSubs(user.user_data))) }, ...(read ? { ":read": read } : {}) }
		};
		const saved = await dbClient.updateOrConflict(params, "Push subscriptions changed");
		if (saved.status == 200) { return { status: 200, message: "Push subscriptions saved" }; }
	}
	return { status: 500, message: "Push subscriptions changed too often" };
}

/* ---------------------------------------------------------------- */
// Unsubscribe (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Turns a player's three email switches off, merged like the settings page's save (push & every other setting stay)
 * @param  {[string]} playerId [from the email link's checked token]
 * @return {[object]} response [{ status: 200 | 404, message } | updateUserSettings' { status: 500, message } when the save kept losing races]
 */
async function unsubscribeEmail(playerId) {
	const user = await dbUsers.retrieveUser(playerId, true);
	if (!user.user_data) { return user; } // updateUserSettings WOULD MAKE A ROW
	const saved = await dbUsers.updateUserSettings(playerId, Object.fromEntries(NOTIFY_FIELDS.filter((field) => field.startsWith("email_")).map((field) => [field, false])));
	if (saved.status != 200) { return { status: saved.status, message: saved.message }; }
	return { status: 200, message: "Email notifications are off" };
}

/* ---------------------------------------------------------------- */
// Claim due deadline warnings (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Takes the deadline warnings that are due (warn_at <= now on the due-games index). Each is taken off the list only if its warn_at is
 * still the one read, so of two claims at once (or a move saving meanwhile) one wins & a warning goes out once. A game whose deadline already
 * passed is taken off but not returned
 * @param  {[number]} now [epoch seconds]
 * @return {[object]} response [{ status: 200, games: [{ game_id, player_id (to move), opponent_id, opponent_name, move_deadline }], message }]
 */
async function claimDueWarnings(now) {
	const due = await dbClient.connection.query({
		TableName: dbClient.CHESS_TABLE,
		IndexName: "due-games",
		KeyConditionExpression: "#due = :due AND warn_at <= :now",
		ExpressionAttributeNames: { "#due": "due" },
		ExpressionAttributeValues: { ":due": { S: dbGames.DUE_VALUE }, ":now": { N: `${now}` } },
		ProjectionExpression: "game_id, warn_at",
		Limit: CLAIM_LIMIT
	});
	const claimed = await Promise.all((due.Items || []).map((item) => claimOne(item)));
	const games = claimed.filter((game) => game && gameOpen(game) && Number(game.move_deadline?.N) > now).map((game) => {
		const toMove = turnColor(game);
		const other = toMove == "w" ? "b" : "w";
		return {
			game_id: game.game_id.S,
			player_id: game[toMove == "w" ? "white_player_id" : "black_player_id"].S,
			opponent_id: game[other == "w" ? "white_player_id" : "black_player_id"].S,
			opponent_name: playerName(game, other),
			move_deadline: Number(game.move_deadline.N)
		};
	});
	return { status: 200, games, message: `Claimed ${games.length} deadline warnings` };
}

/**
 * @description Takes one game off the due list, only while its warn_at is the one the index read
 * @param  {[object]} item [{ game_id, warn_at } from the index]
 * @return {[object]} game [the game as saved, null when another claim or a save got there first]
 */
async function claimOne(item) {
	const saved = await dbClient.updateOrConflict({
		TableName: dbClient.CHESS_TABLE,
		Key: { game_id: item.game_id },
		UpdateExpression: "REMOVE #due, warn_at",
		ConditionExpression: "warn_at = :warn_at",
		ExpressionAttributeNames: { "#due": "due" },
		ExpressionAttributeValues: { ":warn_at": item.warn_at },
		ReturnValues: "ALL_NEW"
	}, "Already claimed");
	return saved.status == 200 ? saved.response.Attributes : null;
}


module.exports = {
	retrieveNotifyTarget,
	savePushSub,
	removePushSubs,
	hasPushSub,
	unsubscribeEmail,
	claimDueWarnings,
	readPushSubs
};
