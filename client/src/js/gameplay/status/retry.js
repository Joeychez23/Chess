/*
 *  retry.js  --  chess frontend
 *	Retry Row
 *	A request with no answer: its automatic tries, the "Retry Now" button & the countdown inside the message area (status/index.js), & how
 *	long each automatic try waits. The waits grow so open games don't all ask a struggling server every 5 seconds
 *
 */

import { t } from "../../i18n/index.js"; // THE PLAYER'S LANGUAGE (i18n/es/game.json)

const WAITS = [5000, 10000, 20000, 40000, 60000]; // BEFORE THE 1st, 2nd... AUTOMATIC TRY, THE LAST ONE REPEATS (ms)
const SPREAD = 0.2; // UP TO THIS PART OF A WAIT IS TAKEN OFF AT RANDOM, SO THE PLAYERS OF A SERVER THAT WENT DOWN DON'T ALL COME BACK AT ONCE
const TICK = 500; // HOW OFTEN THE COUNTDOWN IS REDRAWN (ms)
const PRESS_GAP = 5000; // THE BUTTON CAN BE PRESSED ONCE IN THIS LONG (ms)

let row = null; // { el, button, count }, MADE ON THE FIRST FAILURE & KEPT, SO THE BUTTON DOESN'T LOSE THE FOCUS BETWEEN TRIES
let ticker = null;
let shown = null; // THE RETRY THE ROW WAS LAST DRAWN FOR, THE BUTTON PRESSES IT

/**
 * @description How long to wait before an automatic try
 * @param  {[number]} tries [failed tries so far, 1 after the first]
 * @param  {[number]} random [0 to 1]
 * @return {[number]} wait [ms]
 */
export function retryWait(tries, random = Math.random()) {
	return WAITS[Math.min(Math.max(tries, 1), WAITS.length) - 1] * (1 - SPREAD * random);
}

/**
 * @description A request with no answer: asks again after a wait that grows with each failure in a row, or at once from the button or
 * when the device is back online. The message area (status/index.js) makes it, stops it when its message goes & draws it
 * @param  {[function]} again [asks again. When it returns a promise & the retry wasn't stopped by then, the wait starts again]
 * @param  {[function]} stopped [called when it's stopped. It mustn't show a message of this kind itself]
 * @param  {[object]} after [the same kind's retry it replaces: its failures & the button's gap carry over, left out = none]
 * @param  {[function]} redraw [draws the message area again]
 * @return {[object]} retry [{ start, ask, press, restart, stop } & what drawRetry reads: at, lockedUntil]
 */
export function createRetry(again, stopped, after, redraw) {
	let live = true;
	const retry = {
		tries: after ? after.tries + (after.pressed ? 0 : 1) : 1, // A PRESS DOESN'T MAKE THE NEXT AUTOMATIC TRY WAIT LONGER
		lockedUntil: after?.lockedUntil || 0,
		pressed: false,
		at: null, // WHEN THE NEXT AUTOMATIC TRY IS, null: A TRY IS OUT
		timer: null,
		/** Starts the wait & its countdown */
		start() {
			const wait = retryWait(retry.tries);
			retry.at = Date.now() + wait;
			retry.timer = setTimeout(retry.ask, wait);
			redraw();
		},
		/** Asks again now, unless a try is already out (only the timer asks then, & it never fires during one). The message stays until there's an answer */
		async ask(pressed = false) {
			if (retry.at === null) { return; }
			retry.pressed = pressed; // A PRESS COUNTS FOR ITS OWN TRY ONLY
			clearTimeout(retry.timer);
			retry.at = null;
			redraw();
			const asked = again();
			if (!asked?.then) { return; }
			try { await asked; } catch (err) { console.log(err); }
			if (!retry.at && live) { retry.start(); } // IT GAVE UP WITHOUT AN ANSWER (A MOVE WAS IN FLIGHT)
		},
		/** The Retry Now button */
		press() {
			if (retry.at === null) { return; }
			retry.lockedUntil = Date.now() + PRESS_GAP;
			retry.ask(true);
		},
		/** Back online: asks at once & starts the waits over */
		restart() {
			retry.tries = 0;
			retry.ask();
		},
		/** Its message went */
		stop() {
			live = false;
			clearTimeout(retry.timer);
			stopped();
		},
	};
	return retry;
}

/**
 * @description Puts the row in the message area, or takes it out
 * @param  {[object]} area [#gameStatus]
 * @param  {[object|null]} retry [the shown message's retry (createRetry), null: it has none]
 */
export function drawRetry(area, retry) {
	clearInterval(ticker);
	if (!retry) { row?.el.remove(); return; }
	row ||= makeRow();
	shown = retry;
	if (row.el.parentNode != area) { area.append(row.el); }
	const update = function () {
		const locked = String(Date.now() < retry.lockedUntil);
		if (row.button.getAttribute("aria-disabled") != locked) { row.button.setAttribute("aria-disabled", locked); } // NOT disabled, THAT DROPS THE FOCUS
		const text = retry.at ? t("Next try in {seconds}s", { seconds: Math.max(1, Math.ceil((retry.at - Date.now()) / 1000)) }) : t("Trying…");
		if (row.count.textContent != text) { row.count.textContent = text; }
	};
	update();
	ticker = setInterval(update, TICK);
}

/**
 * @description The row's elements. aria-live="off": the area is a live region, the countdown would be read out every second
 */
function makeRow() {
	const el = document.createElement("span"), button = document.createElement("button"), count = document.createElement("span");
	el.className = "statusRetry";
	el.setAttribute("aria-live", "off");
	button.type = "button";
	button.textContent = t("Retry Now");
	button.addEventListener("click", function () {
		if (button.getAttribute("aria-disabled") != "true") { shown.press(); }
	});
	el.append(button, count);
	return { el, button, count };
}
