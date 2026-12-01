/*
 *  push.js  --  chess server
 *	Sending Push
 *  Checks a browser's push subscription & sends one notification to it with web-push. Only the four known push services are
 *  ever saved or sent to, so the server can't be told to POST to an arbitrary address. Endpoints are logged by host only
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const webpush = require("web-push");
const config = require("../../config.js");

const PUSH_HOSTS = ["fcm.googleapis.com"]; // EXACT
const PUSH_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"]; // ANY SUBDOMAIN
const PUSH_TTL = 24 * 3600; // SECONDS THE PUSH SERVICE KEEPS IT FOR AN OFFLINE DEVICE
const PUSH_TIMEOUT = 10000; // MS, A SLOW PUSH SERVICE GIVES UP INSTEAD OF HANGING

/* ---------------------------------------------------------------- */
// Checks
/* ---------------------------------------------------------------- */
/**
 * @description Whether an endpoint is https on a known push service, with no credentials and the default port
 * @param  {[string]} endpoint [the subscription's endpoint]
 * @return {[boolean]} allowed
 */
function pushAllowed(endpoint) {
	if (typeof endpoint !== "string") { return false; }
	let url;
	try { url = new URL(endpoint); } catch { return false; }
	if (url.protocol !== "https:" || url.username || url.password || url.port) { return false; }
	const host = url.hostname;
	return PUSH_HOSTS.includes(host) || PUSH_SUFFIXES.some(suffix => host.endsWith(suffix));
}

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
		if (err?.statusCode === 404 || err?.statusCode === 410) { return "gone"; }
		console.error(`PUSH to ${host} failed: ${err?.statusCode || err?.code || err?.message || "unknown"}`); // err.endpoint & err.body CAN CARRY THE ENDPOINT, NEVER LOGGED
		return "failed";
	}
}

module.exports = { pushAllowed, validSubscription, sendPush };
