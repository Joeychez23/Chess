/*
 *  notifyController.js  --  chess server
 *	Notify Routes (#84)
 *  The push key, saving & removing this device's push subscription, & an email's unsubscribe link. Answers never hold a player id,
 *  an email address or any subscription but the one the browser just sent
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../config");
const dataClient = require("../dataClient.js"); // CALLED THROUGH THE MODULE, SO TESTS CAN STUB A CALL
const { httpStatus } = require("./chess/index.js");
const { pushAllowed, validSubscription } = require("../utils/notify/push.js");
const { readUnsubToken } = require("../utils/notify/unsubToken.js");

const MAX_ENDPOINT = 1000; // SAME AS validSubscription

/* ---------------------------------------------------------------- */
// Push Key (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The VAPID public key a browser subscribes with, null while push is off (the client hides its buttons)
 * @return {[object]} response [{ status: 200, key }]
 */
function getPushKey(req, res) {
	return res.json({ status: 200, key: config.pushEnabled ? config.vapidPublicKey : null });
}

/* ---------------------------------------------------------------- */
// Save & Remove Push (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves this device's push subscription on the requester's row, only one on a known push service (utils/notify/push.js)
 * @param  {[object]} req.body [{ endpoint, keys: { p256dh, auth } }, anything else is dropped]
 * @return {[object]} response [{ status, message } | { status: 400, message: "Unknown push service" | "Invalid subscription" }]
 */
async function savePushSubscription(req, res) {
	const subscription = validSubscription(req.body);
	if (!subscription) {
		const message = pushAllowed(req.body?.endpoint) && req.body.endpoint.length <= MAX_ENDPOINT ? "Invalid subscription" : "Unknown push service";
		return res.status(400).json({ status: 400, message });
	}
	return answer(res, await dataClient.savePush(subscription), "Notifications are on for this device");
}

/**
 * @description Removes one of the requester's push subscriptions (this device turned push off)
 * @param  {[object]} req.body [{ endpoint }]
 * @return {[object]} response [{ status, message } | { status: 400, message: "Invalid subscription" }]
 */
async function removePushSubscription(req, res) {
	const endpoint = req.body?.endpoint;
	if (typeof endpoint != "string" || !endpoint || endpoint.length > MAX_ENDPOINT) { return res.status(400).json({ status: 400, message: "Invalid subscription" }); }
	return answer(res, await dataClient.removePush(endpoint), "Notifications are off for this device");
}

/**
 * @description Whether this device's push subscription is on the requester's row. POST, so the endpoint is never in a URL
 * @param  {[object]} req.body [{ endpoint }]
 * @return {[object]} response [{ status: 200, saved } | { status, message } | { status: 400, message: "Invalid subscription" }]
 */
async function checkPushSubscription(req, res) {
	const endpoint = req.body?.endpoint;
	if (typeof endpoint != "string" || !endpoint || endpoint.length > MAX_ENDPOINT) { return res.status(400).json({ status: 400, message: "Invalid subscription" }); }
	const response = await dataClient.checkPush(endpoint);
	if (response.status != 200) { return answer(res, response); }
	return res.json({ status: 200, saved: response.saved === true });
}

/**
 * @description The data service's answer as the browser gets it: our own line on a 200, since the data service's can name the player id
 */
function answer(res, response, saved) {
	const status = httpStatus(response);
	return res.status(status).json({ status, message: response.status == 200 ? saved : response.message });
}

/* ---------------------------------------------------------------- */
// Unsubscribe (POST)
/* ---------------------------------------------------------------- */
/**
 * @description An email's unsubscribe link: turns that player's three email switches off. Signed out & with no Origin (a mail provider's
 * one-click POST), the signed token is the proof. A player with no row any more has no email to stop, so that's a 200 too
 * @param  {[string]} req.body.t | req.query.t [the link's token, utils/notify/unsubToken.js]
 * @return {[object]} response [{ status: 200, message: "Email notifications are off" } | { status: 400, message: "That link isn't valid" }]
 */
async function unsubscribe(req, res) {
	const playerId = readUnsubToken(req.body?.t ?? req.query.t);
	if (!playerId) { return res.status(400).json({ status: 400, message: "That link isn't valid" }); }
	const response = await dataClient.unsubscribeEmail(playerId);
	if (response.status != 200 && response.status != 404) { return answer(res, response); }
	return res.json({ status: 200, message: "Email notifications are off" });
}


module.exports = { getPushKey, savePushSubscription, removePushSubscription, checkPushSubscription, unsubscribe };
