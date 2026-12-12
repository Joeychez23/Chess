/*
 *  index.js  --  chess frontend
 *	Status
 *	The message area on the play page (#gameStatus, role="status" so screen readers read it out): refused moves, a lost
 *	connection & the server or AI not answering. One message per kind, the newest shows, the one under it comes back when it goes.
 *	A request that got no answer (showRetry) also gets a button & a countdown (status/retry.js)
 *
 */

import { retryWait, drawRetry, PRESS_GAP } from "./retry.js"; // THE BUTTON, THE COUNTDOWN & THE WAITS

const statusArea = document.getElementById("gameStatus");
let messages = []; // [{ kind, text, timer, retry }], THE LAST ONE SHOWS
let shownText = ""; // WHAT THE AREA SAYS, WITHOUT THE RETRY ROW
let hiddenKinds = []; // KINDS KEPT IN THE LIST BUT NOT SHOWN: SOMETHING ELSE SAYS THEM (THE 3D MONITOR, "connection")

export const MESSAGE_TIME = 6000; // A MESSAGE WITH NOTHING TO WAIT FOR GOES AWAY AFTER THIS (ms)

/**
 * @description Puts what should show in the message area. Only touches it when the text changes, so it isn't read out twice
 */
function showNewest() {
	const shown = messages.filter((message) => !hiddenKinds.includes(message.kind));
	const { text = "", retry = null } = shown[shown.length - 1] || {};
	if (shownText != text) {
		shownText = text;
		statusArea.textContent = text; // TAKES THE ROW OUT TOO, drawRetry PUTS IT BACK
	}
	drawRetry(statusArea, retry, function () { pressRetry(retry); });
}

/**
 * @description Takes a kind of message out of the list & stops its timer
 * @param  {[string]} kind [same as showStatus]
 */
function removeMessage(kind) {
	messages = messages.filter(function (message) {
		if (message.kind == kind) {
			clearTimeout(message.timer);
			clearTimeout(message.retry?.timer);
			message.retry?.stopped?.();
		}
		return message.kind != kind;
	});
}

/**
 * @description Shows a message, replacing the last one of its kind
 * @param  {[string]} kind ["move", "server", "ai", "action", "connection" or "view" (3D board loading)]
 * @param  {[string]} text [what the player reads]
 * @param  {[number]} clearAfter [ms until it goes away, leave it out to keep it until clearStatus(kind)]
 */
export function showStatus(kind, text, clearAfter) {
	removeMessage(kind);
	const message = { kind, text };
	if (clearAfter) { message.timer = setTimeout(function () { clearStatus(kind); }, clearAfter); }
	messages.push(message);
	showNewest();
}

/* ---------------------------------------------------------------- */
// Retry
/* ---------------------------------------------------------------- */
/**
 * @description A request got no answer: says so with a Retry Now button, & asks again by itself after a wait that grows with each failure in
 * a row. Any other message of this kind, or clearStatus(kind), stops it & starts the waits over
 * @param  {[string]} kind ["server" or "ai"]
 * @param  {[string]} text [what the player reads]
 * @param  {[function]} again [asks again. When it returns a promise & this message is still up after it, the wait starts again]
 * @param  {[function]} stopped [called when the message goes, left out = none]
 */
export function showRetry(kind, text, again, stopped) {
	const last = messages.find((message) => message.kind === kind)?.retry;
	const tries = last ? last.tries + (last.pressed ? 0 : 1) : 1; // A PRESS DOESN'T MAKE THE NEXT AUTOMATIC TRY WAIT LONGER
	const retry = { again, stopped, tries, lockedUntil: last?.lockedUntil || 0 };
	removeMessage(kind);
	messages.push({ kind, text, retry });
	waitToRetry(retry);
}

/**
 * @description Starts a retry's wait & its countdown
 */
function waitToRetry(retry) {
	const wait = retryWait(retry.tries);
	retry.at = Date.now() + wait;
	retry.timer = setTimeout(function () { askAgain(retry); }, wait);
	showNewest();
}

/**
 * @description Asks again now. The message stays until there's an answer
 */
async function askAgain(retry) {
	clearTimeout(retry.timer);
	retry.at = null;
	showNewest();
	const asked = retry.again();
	if (!asked?.then) { return; }
	try { await asked; } catch (err) { console.log(err); }
	if (!retry.at && messages.some((message) => message.retry === retry)) { waitToRetry(retry); } // IT GAVE UP WITHOUT AN ANSWER (A MOVE WAS IN FLIGHT)
}

/**
 * @description The Retry Now button
 */
function pressRetry(retry) {
	retry.pressed = true;
	retry.lockedUntil = Date.now() + PRESS_GAP;
	askAgain(retry);
}

window.addEventListener("online", function () { // THE DEVICE IS BACK ON A NETWORK: NO REASON TO WAIT OUT A MINUTE
	for (const { retry } of messages) {
		if (!retry) { continue; }
		retry.tries = 0;
		askAgain(retry);
	}
});

/**
 * @description Whether a kind of request is waiting to be asked again, or is being asked again
 * @param  {[string]} kind [same as showRetry]
 * @return {[boolean]}
 */
export function retrying(kind) {
	return messages.some((message) => message.kind === kind && message.retry);
}

/**
 * @description Stops showing some kinds of message, they stay in the list (& keep their timers) & come back when no longer hidden
 * @param  {[string[]]} kinds [same as showStatus's kind, [] shows them all again]
 */
export function hideKinds(kinds) {
	hiddenKinds = kinds;
	showNewest();
}

/**
 * @description Whether a kind of message is up (hidden or not)
 * @param  {[string]} kind [same as showStatus]
 * @return {[boolean]}
 */
export function showing(kind) {
	return messages.some((message) => message.kind === kind);
}

/**
 * @description Takes a kind of message away, things recovered
 * @param  {[string]} kind [same as showStatus]
 */
export function clearStatus(kind) {
	removeMessage(kind);
	showNewest();
}
