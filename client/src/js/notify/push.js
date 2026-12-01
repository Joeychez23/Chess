/*
 *  push.js  --  chess frontend
 *	Push notifications on this device: its state, turning push on (permission, /sw.js, the subscription saved on the server)
 *	& off. Nothing runs on load: permission is asked & the worker registered only by turnOnPush, called from a click.
 *	The Home prompt (pages/home/notifyPrompt.js) & the settings page use it
 *
 */
import { request } from "../gameplay/validate/index.js";

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const NOTIFY_URL = "/api/notify";
const JSON_HEADERS = { "Content-Type": "application/json" };
const ACTIVE_WAIT = 10 * 1000; // ms FOR /sw.js TO ACTIVATE; ONE THAT FAILS TO INSTALL NEVER DOES
const SIGN_OUT_WAIT = 2 * 1000; // ms A SIGN-OUT WAITS FOR removeThisDevice


/* ---------------------------------------------------------------- */
// State
/* ---------------------------------------------------------------- */
/**
 * @description An iPhone, iPod or iPad (iPadOS reports a Mac with touch) outside a home-screen app, where Safari has no push
 */
function iosOutsideApp() {
	const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
	const homeScreenApp = navigator.standalone === true || Boolean(globalThis.matchMedia?.("(display-mode: standalone)").matches);
	return ios && !homeScreenApp;
}

/**
 * @description The browser has a service worker, PushManager & Notification
 */
function supported() {
	return Boolean(globalThis.navigator?.serviceWorker) && "PushManager" in globalThis && "Notification" in globalThis;
}

/**
 * @description The server's VAPID public key (GET /api/notify/key), null with push off on the server or no answer
 */
async function serverKey() {
	const response = await request(`${NOTIFY_URL}/key`, { method: "GET" });
	return response?.status === 200 && typeof response.key === "string" && response.key ? response.key : null;
}

/**
 * @description This device's push subscription, without registering anything
 */
async function currentSubscription() {
	const registration = await navigator.serviceWorker.getRegistration("/");
	return registration ? registration.pushManager.getSubscription() : null;
}

/**
 * @description Push on this device. Saves nothing: a subscription the server dropped (6th device, a 404/410 cleanup, Delete
 * my data, another player's session) reads "off" until turnOnPush saves it again (POST /api/notify/push/check); no answer
 * from the check reads "on"
 * @return {[string]} state ["unsupported" (no browser support or the server's key is null) | "ios-install" | "denied" | "off" | "on"]
 */
export async function pushState() {
	const ios = iosOutsideApp();
	if (!ios && !supported()) { return "unsupported"; }
	if (!(await serverKey())) { return "unsupported"; }
	if (ios) { return "ios-install"; }
	if (Notification.permission === "denied") { return "denied"; }
	let subscription;
	try {
		subscription = Notification.permission === "granted" && (await currentSubscription());
	} catch { return "off"; }
	if (!subscription) { return "off"; }
	const check = await request(`${NOTIFY_URL}/push/check`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ endpoint: subscription.endpoint }) });
	return check?.status === 200 && check.saved === false ? "off" : "on";
}


/* ---------------------------------------------------------------- */
// On & Off
/* ---------------------------------------------------------------- */
/**
 * @description A base64url VAPID key as the bytes pushManager.subscribe takes
 * @param  {[string]} key [base64url, no padding]
 */
function keyBytes(key) {
	const base64 = key.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (key.length % 4)) % 4);
	return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/**
 * @description The same key bytes (an ArrayBuffer from subscription.options, or none)
 * @param  {[ArrayBuffer]} buffer [the subscription's applicationServerKey]
 * @param  {[Uint8Array]} bytes [the server's key]
 */
function sameKey(buffer, bytes) {
	const held = buffer ? new Uint8Array(buffer) : new Uint8Array();
	return held.length === bytes.length && held.every((byte, i) => byte === bytes[i]);
}

/**
 * @description navigator.serviceWorker.ready, rejected after ACTIVE_WAIT
 */
function activeWorker() {
	let timer;
	const timeout = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error("No active service worker")), ACTIVE_WAIT); });
	return Promise.race([navigator.serviceWorker.ready, timeout]).finally(() => clearTimeout(timer));
}

/**
 * @description Call from a click: asks permission, registers /sw.js, subscribes with the server's key & saves the
 * subscription (POST /api/notify/push). A subscription on an old server key is replaced; a refused save unsubscribes
 * the browser again. Never throws
 * @return {[string]} state [pushState's values]
 */
export async function turnOnPush() {
	if (iosOutsideApp() || !supported()) { return pushState(); }
	// FIRST, WHILE THE CLICK STILL COUNTS AS THE PLAYER'S (SAFARI ASKS ONLY THEN)
	let permission;
	try { permission = await Notification.requestPermission(); } catch { return pushState(); }
	if (permission !== "granted") { return permission === "denied" ? "denied" : "off"; }
	const key = await serverKey();
	if (!key) { return "unsupported"; }
	let subscription;
	try {
		const bytes = keyBytes(key);
		await navigator.serviceWorker.register("/sw.js", { scope: "/" });
		const registration = await activeWorker(); // subscribe NEEDS AN ACTIVE WORKER
		const old = await registration.pushManager.getSubscription();
		if (old && !sameKey(old.options?.applicationServerKey, bytes)) { // ELSE subscribe THROWS ON THE KEY CHANGE
			await request(`${NOTIFY_URL}/push/remove`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ endpoint: old.endpoint }) }); // NEVER THROWS
			await old.unsubscribe();
		}
		subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
	} catch { return "off"; }
	const saved = await request(`${NOTIFY_URL}/push`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(subscription.toJSON()) });
	if (saved?.status !== 200) {
		await subscription.unsubscribe().catch(() => {});
		return "off";
	}
	return "on";
}

/**
 * @description Unsubscribes this device's subscription, if it has one, & tells the server (POST /api/notify/push/remove with
 * its endpoint). Registers nothing & asks for nothing. Never throws
 */
async function removeSubscription() {
	if (!supported()) { return; }
	try {
		const subscription = await currentSubscription();
		if (subscription) {
			const { endpoint } = subscription;
			await subscription.unsubscribe();
			await request(`${NOTIFY_URL}/push/remove`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ endpoint }) });
		}
	} catch {}
}

/**
 * @description Unsubscribes this device & tells the server. Never throws
 * @return {[string]} state [pushState's values]
 */
export async function turnOffPush() {
	await removeSubscription();
	return pushState();
}

/**
 * @description Sign-out & Delete my account, before the session ends (the remove needs it): removes this device's subscription so
 * the next player here doesn't get this one's notifications. Resolves after SIGN_OUT_WAIT at most, never throws
 */
export function removeThisDevice() {
	let timer;
	const cap = new Promise((resolve) => { timer = setTimeout(resolve, SIGN_OUT_WAIT); });
	return Promise.race([removeSubscription(), cap]).then(() => clearTimeout(timer));
}
