/*
 *  retry.js  --  chess frontend
 *	Retry Row
 *	The "Retry Now" button & the countdown inside the message area (status/index.js), & how long each automatic try waits. The waits grow so
 *	open games don't all ask a struggling server every 5 seconds
 *
 */

import { t } from "../../i18n/index.js"; // THE PLAYER'S LANGUAGE (i18n/es/game.json)

const WAITS = [5000, 10000, 20000, 40000, 60000]; // BEFORE THE 1st, 2nd... AUTOMATIC TRY, THE LAST ONE REPEATS (ms)
const SPREAD = 0.2; // UP TO THIS PART OF A WAIT IS TAKEN OFF AT RANDOM, SO THE PLAYERS OF A SERVER THAT WENT DOWN DON'T ALL COME BACK AT ONCE
const TICK = 500; // HOW OFTEN THE COUNTDOWN IS REDRAWN (ms)
export const PRESS_GAP = 5000; // THE BUTTON CAN BE PRESSED ONCE IN THIS LONG (ms)

let row = null; // { el, button, count }, MADE ON THE FIRST FAILURE & KEPT, SO THE BUTTON DOESN'T LOSE THE FOCUS BETWEEN TRIES
let ticker = null;
let press = null; // WHAT THE BUTTON DOES, FOR THE MESSAGE THAT'S UP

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
 * @description Puts the row in the message area, or takes it out
 * @param  {[object]} area [#gameStatus]
 * @param  {[object|null]} retry [the shown message's { at, lockedUntil }, null: it has none]
 * @param  {[function]} onPress [a press that counts]
 */
export function drawRetry(area, retry, onPress) {
	clearInterval(ticker);
	if (!retry) { row?.el.remove(); return; }
	row ||= makeRow();
	press = onPress;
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
		if (button.getAttribute("aria-disabled") != "true") { press(); }
	});
	el.append(button, count);
	return { el, button, count };
}
