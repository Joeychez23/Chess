/*
 *  push.js  --  chess server
 *	Sending Push
 *  Checks a browser's push subscription & sends one notification to it with web-push. Only the four known push services (pushHosts.js) are
 *  ever saved or sent to, so the server can't be told to POST to an arbitrary address. Endpoints are logged by host only
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const webpush = require("web-push");
const config = require("../../config.js");
const { pushAllowed } = require("../pushHosts.js"); // THE DATA SERVICE CHECKS WITH THE SAME FILE

const PUSH_TTL = 24 * 3600; // SECONDS THE PUSH SERVICE KEEPS IT FOR AN OFFLINE DEVICE
const PUSH_TIMEOUT = 10000; // MS, A SLOW PUSH SERVICE GIVES UP INSTEAD OF HANGING

/* ---------------------------------------------------------------- */
// Checks
/* ---------------------------------------------------------------- */
/**
 * @description A subscription the browser sent, cut down to endpoint & keys, or null when any part is missing, not a string, too long or not allowed
 * @param  {[object]} body [{ endpoint, keys: { p256dh, auth } }]
 * @return {[object]} subscription [{ endpoint, keys: { p256dh, auth } } | null]
 */
function validSubscription(body) {
	const endpoint = body?.endpoint, p256dh = body?.keys?.p256dh, auth = body?.keys?.auth;
	const fits = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max;
	if (!fits(endpoint, 1000) || !fits(p256dh, 200) || !fits(auth, 100) || !pushAllowed(endpoint)) { return null; }
	return { endpoint, keys: { p256dh, auth } };
}

/* ---------------------------------------------------------------- */
// Send
/* ---------------------------------------------------------------- */
/**
 * @description Sends one notification. Never throws; a payload that is not an object answers failed
 * @param  {[object]} subscription [{ endpoint, keys: { p256dh, auth } }]
 * @param  {[object]} payload [{ title, body, url, tag }, sent as JSON to the service worker]
 * @param  {[function]} send [webpush.sendNotification unless a test passes a fake]
 * @return {[string]} result ["sent" | "gone" (404/410, drop the subscription) | "failed"]
 */
async function sendPush(subscription, payload, send = webpush.sendNotification) {
	let host;
	try { // VALIDATION TOO, SO A SUBSCRIPTION WITH THROWING GETTERS CAN'T REJECT
		const sub = validSubscription(subscription);
		if (!config.pushEnabled || !sub || !payload || typeof payload !== "object") { return "failed"; }
		host = new URL(sub.endpoint).hostname;
		const { title, body, url, tag } = payload;
		const vapidDetails = { subject: config.vapidSubject, publicKey: config.vapidPublicKey, privateKey: config.vapidPrivateKey }; // PER CALL, SO THE KEYS ARE READ AT SEND TIME
		await send(sub, JSON.stringify({ title, body, url, tag }), { TTL: PUSH_TTL, timeout: PUSH_TIMEOUT, vapidDetails });
		return "sent";
	} catch (err) {
		let status, reason = "unknown";
		try { // AN ERROR WHOSE FIELDS THROW WHEN READ STILL ANSWERS FAILED, NOT A REJECTION
			status = err?.statusCode;
			reason = String(status || err?.code || err?.message || "unknown"); // STRING HERE, SO A SYMBOL OR A THROWING toString CAN'T REJECT IN THE LOG LINE
		} catch { /* KEEPS WHAT WAS READ */ }
		if (status === 404 || status === 410) { return "gone"; }
		console.error(`PUSH to ${host} failed: ${reason}`); // err.endpoint & err.body CAN CARRY THE ENDPOINT, NEVER LOGGED
		return "failed";
	}
}

module.exports = { pushAllowed, validSubscription, sendPush };
