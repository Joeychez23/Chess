/*
 *  dataClient.notify.js  --  chess server
 *	Data Service Client: notifications (#84)
 *  Part of dataClient.js, which every other file requires (the tests patch its functions there)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { call, serverCall } = require("./dataClient.call.js");


/* ---------------------------------------------------------------- */
// Notifications (#84)
/* ---------------------------------------------------------------- */
// The four server calls below are about a player who isn't the requester (or with no request at all: a timer)

/**
 * @description What a notification to a player needs: their switches, their devices, whether either blocked the other & whether it's their move
 * @param  {[string]} playerId [who'd be told]
 * @param  {[string]} fromId [the other player, left out = not blocked]
 * @param  {[string]} gameId [left out = turn is false]
 * @return {[object]} response [{ status, notify: { settings: { the six NOTIFY_FIELDS }, push_subs: [{ endpoint, keys }], blocked, turn } } | 404]
 */
function retrieveNotifyTarget(playerId, fromId, gameId) {
	const query = new URLSearchParams();
	if (fromId) { query.set("from", fromId); }
	if (gameId) { query.set("game", gameId); }
	const search = query.toString();
	return serverCall("GET", `/users/${encodeURIComponent(playerId)}/notify${search ? `?${search}` : ""}`);
}

/**
 * @description Removes the push subscriptions a push service reported gone (404 or 410)
 * @param  {[string]} playerId [whose]
 * @param  {[array]} endpoints [their endpoints]
 */
function removeGonePush(playerId, endpoints) {
	return serverCall("POST", `/users/${encodeURIComponent(playerId)}/push/remove`, { endpoints });
}

/**
 * @description Turns a player's three email switches off (an email's unsubscribe link, they needn't be signed in)
 * @param  {[string]} playerId [from the link's checked token]
 */
function unsubscribeEmail(playerId) {
	return serverCall("POST", `/users/${encodeURIComponent(playerId)}/notify/unsubscribe`, {});
}

/**
 * @description Takes the deadline warnings that are due, each is handed out once
 * @param  {[number]} now [epoch seconds]
 * @return {[object]} response [{ status, games: [{ game_id, player_id (to move), opponent_id, opponent_name, move_deadline }] }]
 */
function claimDueWarnings(now) {
	return serverCall("POST", "/games/due/claim", { now });
}

/**
 * @description Saves a push subscription on the requester's row (this device)
 * @param  {[object]} subscription [{ endpoint, keys: { p256dh, auth } }, already checked (utils/notify/push.js)]
 */
function savePush(subscription) {
	return call("POST", "/users/me/push", subscription);
}

/**
 * @description Removes one of the requester's push subscriptions (this device turned push off)
 * @param  {[string]} endpoint [the subscription's endpoint]
 */
function removePush(endpoint) {
	return call("POST", "/users/me/push/remove", { endpoint });
}

/**
 * @description Whether one of the requester's push subscriptions is saved (the settings page saves it again when it isn't)
 * @param  {[string]} endpoint [the subscription's endpoint]
 * @return {[object]} response [{ status: 200, saved }]
 */
function checkPush(endpoint) {
	return call("POST", "/users/me/push/check", { endpoint });
}


module.exports = { retrieveNotifyTarget, removeGonePush, unsubscribeEmail, claimDueWarnings, savePush, removePush, checkPush };
