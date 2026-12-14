/*
 *  boardRefusal.js  --  chess frontend
 *	Board Refusal
 *	A board page whose board never starts (play's Game not found, analysis & puzzles refusing): the menu open with the reason as its
 *	title, the game's items hidden & Exit as Logout, or Login/Signup for a guest. The game never starts, so startNav() runs the
 *	menu button. Each page sets up its bar first
 *
 */

const { startNav, startLogoutButtons, showTableBackground } = require("./index.js");
const { t } = require("../../i18n/index.js");

const GAME_ITEM_IDS = ["optResume", "optSound", "optFlip", "optView", "optTypeMove", "optPgn", "optRestart"]; // NO GAME: THEIR LISTENERS ARE ADDED WHEN IT STARTS

/**
 * @description Opens the menu on what happened, with Home & Logout (or Login/Signup's sign in & back for a guest)
 * @param  {[string]} title [the menu's title]
 * @param  {[object]} auth [the page's InternalAuth]
 * @param  {[object]} sessionUser [the signed in player, null for a guest: Exit signs in & comes back here]
 */
export function openRefusalMenu(title, auth, sessionUser) {
	const resultDisplay = document.getElementById("resultDisplay");
	const optExitBtn = document.getElementById("optExit");
	showTableBackground();
	resultDisplay.innerText = title;
	for (const id of GAME_ITEM_IDS) {
		document.getElementById(id).parentElement.hidden = true;
	}
	if (!sessionUser) {
		optExitBtn.textContent = t("Login/Signup"); // AS ON THE GAME PAGE ITSELF
		optExitBtn.addEventListener("click", function () { auth.login(window.location.pathname + window.location.search); }); // BACK HERE AFTER
	} else {
		optExitBtn.textContent = t("Logout");
		optExitBtn.classList.add("logoutBtn");
		startLogoutButtons(auth); // THE SAME SECOND PRESS AS HOME & SETTINGS
	}
	const toggleNav = startNav();
	toggleNav(true); // OPEN, THE TITLE SAYS WHAT HAPPENED
	resultDisplay.tabIndex = -1; // A SCREEN READER READS IT FIRST, THE TAB KEY STILL SKIPS IT
	resultDisplay.focus();
}
