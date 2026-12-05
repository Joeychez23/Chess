/*
 *  index.js  --  chess frontend
 *	Puzzles Page (/puzzles, #135, #136, #137)
 *	Rated tactics puzzles from the Lichess puzzle database, for anyone. The server picks this page (server/controllers/pageController.js).
 *	Like the analysis page (pages/analysis/index.js): the board is gameplay/puzzle, the server checks every move & a signed in
 *	player's result changes their puzzle rating. ?theme= picks puzzles of one theme
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/style.css"; // PLAY PAGE STYLES (CANVAS LAYOUT)
import "../../../css/panel.css"; // THE SIDE PANEL'S LOOK: MOVES, ANALYSIS & PUZZLE (#moveList), AFTER style.css SO IT WINS
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { t, startLanguage } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE
startLanguage(); // BEFORE THE BOARD'S MODULES LOAD (SOME SET THEIR WORDS AS THEY LOAD)

const { renderCanvas, VIEWS } = require("../../gameplay/index.js");
const { askPuzzle, preparePuzzle, startPuzzle, onPuzzleOver } = require("../../gameplay/puzzle/index.js"); // THE PUZZLE BOARD & ITS PANEL
const { panelOutOfRoom } = require("../../gameplay/movelist/index.js"); // NO ROOM BESIDE THE BOARD: A PHONE
const { openMenuOn } = require("../../gameplay/menu/index.js"); // THE MENU ON ITS PUZZLE TAB
const { preloadImages } = require("../../gameplay/images/index.js");
const { InternalAuth } = require("../../auth/index.js");
const { startNav, startLogoutButtons, showTable, showPage } = require("../utils/index.js");

const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js), SAME ORIGIN AS THE AUTH ROUTES

const resultDisplay = document.getElementById("resultDisplay");
const optSettingsBtn = document.getElementById("optSettings");
const optExitBtn = document.getElementById("optExit");

const auth = new InternalAuth;
const theme = new URLSearchParams(window.location.search).get("theme") || ""; // ONE OF LICHESS'S THEMES, THE SERVER CHECKS IT
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

preloadImages();
setTimeout(showPage, 8000); // THE BOARD ISN'T DRAWN YET: SHOW THE PAGE ANYWAY
window.addEventListener("pageshow", function (e) { if (e.persisted) { window.location.reload(); } }); // BACK FROM ANOTHER PAGE CAN SHOW THE BOARD AS IT WAS LEFT (ITS RENDER LOOP STOPPED)

/* ---------------------------------------------------------------- */
// Window Load
/* ---------------------------------------------------------------- */
/**
 * @description Asks for a puzzle (a signed in player's open one first), then starts the board on it
 */
window.addEventListener("load", async function () {
	const sessionUser = await sessionCheck;
	optSettingsBtn.parentElement.hidden = !sessionUser;
	optExitBtn.textContent = sessionUser ? t("Logout") : t("Login/Signup");
	const playerId = sessionUser ? sessionUser.userId.split("auth0|")[1] : null;

	const answer = await askPuzzle(CHESS_URL, theme); // AFTER THE SESSION CHECK: IT MAY HAVE REFRESHED THE SESSION
	if (answer?.status != 200 || answer.serverError) { return refuse(t("No puzzle could be loaded. Try again later."), !!sessionUser); }

	preparePuzzle(answer); // BEFORE startGame: IT DRAWS THE PUZZLE AT ONCE
	const loaded = await renderCanvas({
		FREE_BOARD: true,
		PUZZLE: true,
		VIEW: VIEWS.TWO_D, // 2D ONLY FOR NOW
		GAME_URL: CHESS_URL,
		GAME_ID: null,
		PLAYER_ID: playerId,
		SIGNED_IN: !!sessionUser,
		USERNAME: sessionUser?.username || null,
	});
	if (loaded) {
		onPuzzleOver(function () { if (panelOutOfRoom()) { openMenuOn("panel"); } }); // A PHONE: THE PANEL HAS NO ROOM, THE MENU SHOWS THE RESULT ON ITS PUZZLE TAB
		startPuzzle();
	}
}, false);

/* ---------------------------------------------------------------- */
// Refused
/* ---------------------------------------------------------------- */
/**
 * @description No puzzle (none found, the server down, no answer): the menu with its reason, Home & Logout (Login/Signup for a guest).
 * The board never starts, so startNav() runs the menu button (like the analysis page's refuse)
 * @param  {[string]} title [the menu's title]
 * @param  {[boolean]} signedIn
 */
function refuse(title, signedIn) {
	showPage(); // NO BOARD TO WAIT FOR, SHOW THE MENU
	showTable();
	resultDisplay.innerText = title;
	for (const id of ["optResume", "optSound", "optFlip", "optView", "optTypeMove", "optPgn", "optRestart"]) {
		document.getElementById(id).parentElement.hidden = true;
	}
	if (signedIn) {
		optExitBtn.textContent = t("Logout");
		optExitBtn.classList.add("logoutBtn");
		startLogoutButtons(auth); // THE SAME SECOND PRESS AS HOME & SETTINGS
	} else {
		optExitBtn.addEventListener("click", function () { auth.login(window.location.pathname + window.location.search); }); // BACK HERE AFTER
	}
	const toggleNav = startNav();
	toggleNav(true); // OPEN, THE TITLE SAYS WHAT HAPPENED
	resultDisplay.tabIndex = -1; // A SCREEN READER READS IT FIRST, THE TAB KEY STILL SKIPS IT
	resultDisplay.focus();
}
