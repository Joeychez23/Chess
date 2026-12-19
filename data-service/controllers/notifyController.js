/*
 *  notifyController.js  --  data service
 *	Notify Routes
 *  Notifications (#84): the chess server's reads & writes about a player who isn't the requester (the notify target, gone push subscriptions,
 *  an email's unsubscribe, the due deadline warnings), and the signed in requester's own push subscriptions
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveNotifyTarget, savePushSub, removePushSubs, hasPushSub, unsubscribeEmail, claimDueWarnings } = require("../db/index.js");
const { isId } = require("../utils/games.js");
const { refuse } = require("../utils/refuse.js");
const { pushAllowed } = require("../utils/pushHosts.js");

const ENDPOINT_MAX = 1000; // KEEPS THE ROW SMALL
const KEY_MAX = 200;

/* ---------------------------------------------------------------- */
// Server only
/* ---------------------------------------------------------------- */
/**
 * @description Refuses (400) a :playerId that isn't a player id. The routes on another player's row are the chess server's own calls (noPlayer
 * runs first), so a player's request can never read or change someone else's switches or devices
 */
function checkPlayerId(req, res, next) {
	if (!isId(req.params.playerId)) { return refuse(req, res, 400, "Bad player id"); }
	next();
}

/* ---------------------------------------------------------------- */
// Notify target (GET)
/* ---------------------------------------------------------------- */
/**
 * @description What a notification to a player needs (retrieveNotifyTarget)
 * @param  {[string]} req.query.from [the other player, optional]
 * @param  {[string]} req.query.game [the game, optional]
 * @return {[object]} response [{ status: 200, notify: { settings, push_subs, blocked, turn } } | { status: 404, message }]
 */
async function getTarget(req, res) {
	const { from, game } = req.query;
	if ((from !== undefined && !isId(from)) || (game !== undefined && !isId(game))) { return refuse(req, res, 400, "Bad query"); }
	return res.json(await retrieveNotifyTarget(req.params.playerId, from, game));
}

/* ---------------------------------------------------------------- */
// Push subscriptions (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves the requester's device (savePushSub), only on a known push service (utils/pushHosts.js)
 * @param  {[object]} req.body [{ endpoint, keys: { p256dh, auth } }, strings]
 */
async function savePush(req, res) {
	const { endpoint, keys } = req.body || {};
	const sizes = [[endpoint, ENDPOINT_MAX], [keys?.p256dh, KEY_MAX], [keys?.auth, KEY_MAX]];
	if (sizes.some(([value, max]) => typeof value != "string" || !value || value.length > max) || Object.keys(keys).length != 2) { return refuse(req, res, 400, "Invalid subscription"); }
	if (!pushAllowed(endpoint)) { return refuse(req, res, 400, "Unknown push service"); } // THE SAME LIST AS THE CHESS SERVER'S, SO A CALL STRAIGHT HERE CAN'T SAVE ANOTHER ADDRESS
	return res.json(await savePushSub(req.player.id, { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }));
}

/**
 * @description Removes one of the requester's devices, 200 whether or not it was there
 * @param  {[object]} req.body [{ endpoint }]
 */
async function removePush(req, res) {
	const endpoint = req.body?.endpoint;
	if (typeof endpoint != "string") { return refuse(req, res, 400, "Invalid endpoint"); }
	return res.json(await removePushSubs(req.player.id, [endpoint]));
}

/**
 * @description Whether one of the requester's devices is saved (hasPushSub)
 * @param  {[object]} req.body [{ endpoint }]
 * @return {[object]} response [{ status: 200, saved }]
 */
async function checkPush(req, res) {
	const endpoint = req.body?.endpoint;
	if (typeof endpoint != "string") { return refuse(req, res, 400, "Invalid endpoint"); }
	return res.json(await hasPushSub(req.player.id, endpoint));
}

/**
 * @description Removes the devices a push service reported gone (404 or 410), from the named player only
 * @param  {[object]} req.body [{ endpoints: [string] }]
 */
async function removeGonePush(req, res) {
	const endpoints = req.body?.endpoints;
	if (!Array.isArray(endpoints) || endpoints.some((endpoint) => typeof endpoint != "string")) { return refuse(req, res, 400, "Invalid endpoints"); }
	return res.json(await removePushSubs(req.params.playerId, endpoints));
}

/* ---------------------------------------------------------------- */
// Unsubscribe (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Turns the named player's three email switches off (the chess server checked the email link's token)
 */
async function unsubscribe(req, res) {
	return res.json(await unsubscribeEmail(req.params.playerId));
}

/* ---------------------------------------------------------------- */
// Due deadline warnings (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Hands out the deadline warnings that are due, each once (claimDueWarnings)
 * @param  {[object]} req.body [{ now: epoch seconds }]
 */
async function claimDue(req, res) {
	const now = req.body?.now;
	if (!Number.isInteger(now) || now <= 0) { return refuse(req, res, 400, "Invalid time"); }
	return res.json(await claimDueWarnings(now));
}


module.exports = { checkPlayerId, getTarget, savePush, removePush, checkPush, removeGonePush, unsubscribe, claimDue };
