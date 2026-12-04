/*
 *  siteKeys.js  --  chess frontend
 *	Site Keys
 *	G then a letter goes to one of the site bar's pages: H Home, P Puzzles, A Analysis, W Watch, R Leaderboard, S Settings.
 *	Only on pages with the site bar, only to a link the bar has, never while a field takes typing or the sidebar is open.
 *	Only the letter right after G is used, so W, A, S & D stay arrows (nav.js arrowKey) the rest of the time
 *
 */

import { typedIn } from "./nav.js"; // A text box keeps its letters

const PAGES = { h: "/", p: "/puzzles", a: "/analysis", w: "/live", r: "/leaderboard", s: "/settings" }; // The letter after G
const ARMED_MS = 1500; // How long G waits for its letter

/**
 * @description The G shortcuts' listener, on pages with the site bar (board pages have none & get nothing)
 * @param  {[object]} doc [optional: the page]
 * @param  {[function]} go [optional: go(href) leaves for the page]
 */
export function startSiteKeys(doc = document, go = (href) => location.assign(href)) {
	if (!doc.querySelector(".siteBar")) { return; }
	let armedAt = null; // When G was pressed, null when it isn't waiting
	// Capture: before nav.js's own keys, which would take A & S as arrows
	doc.addEventListener("keydown", function (e) {
		const free = !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !typedIn(doc.activeElement) &&
			doc.getElementById("menuContainer")?.style.display != "flex" &&
			!doc.querySelector(".dropdownList:not([hidden]), dialog[open]"); // AN OPEN LIST OR DIALOG KEEPS ITS LETTERS
		const key = typeof e.key == "string" ? e.key.toLowerCase() : e.key; // CAPS LOCK'S G IS STILL G
		const waiting = armedAt != null && Date.now() - armedAt <= ARMED_MS;
		armedAt = null; // Any key disarms it
		const href = PAGES[key];
		if (waiting && free && href && doc.querySelector(`.siteBar a[href="${href}"]`)) {
			e.preventDefault();
			e.stopPropagation();
			return go(href);
		}
		if (free && key == "g") { armedAt = Date.now(); }
	}, true);
}
