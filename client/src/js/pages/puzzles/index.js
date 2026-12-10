/*
 *  index.js  --  chess frontend
 *	Puzzles Page (/puzzles, #135, #136, #137)
 *	Tactics puzzles from the Lichess puzzle database. The server picks this page (server/controllers/pageController.js). Like the
 *	analysis page (pages/analysis/index.js): the board is gameplay/puzzle & the server checks every move. A signed in player's open
 *	gauntlet opens first; otherwise unlimited, nothing recorded. ?mode=unlimited plays unlimited while a gauntlet waits, ?range=
 *	& ?theme= pick its puzzles
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/style.css"; // PLAY PAGE STYLES (CANVAS LAYOUT)
import "../../../css/panel.css"; // THE SIDE PANEL'S LOOK: MOVES, ANALYSIS & PUZZLE (#moveList), AFTER style.css SO IT WINS
import "../../../css/peekSheet.css"; // A PHONE'S PANEL AS A SHEET THAT PEEKS ABOVE THE TAB BAR, AFTER panel.css SO IT WINS
import "../../../css/boardLeft.css"; // 2D, LANDSCAPE: THE BOARD ON THE LEFT & THE PANEL THAT HOLDS WHAT SAT AROUND IT (body.boardLeft); ITS RULES WIN BY SPECIFICITY, NOT ORDER
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/gauntlet.css"; // THE GAUNTLET'S BOXES & RESULT CARD IN THE PANEL
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
document.body.classList.add("panelPeek"); // A PHONE'S PANEL IS THE PEEK SHEET (css/peekSheet.css): SET BEFORE THE FIRST LAYOUT, SO THE BOARD CENTRES ABOVE IT
const { t, startLanguage } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE
startLanguage(); // BEFORE THE BOARD'S MODULES LOAD (SOME SET THEIR WORDS AS THEY LOAD)
require("../../gameplay/movelist/peekSheet.js").addPeekListeners(require("../../gameplay/three/constants.js").DRAG_HOLD_MS); // THE PEEK'S TOGGLE, ITS DRAG (HELD AS LONG AS A PIECE BEFORE IT DRAGS), ITS BUTTON & ESCAPE (play.html #panelPeek)

const { renderCanvas, VIEWS } = require("../../gameplay/index.js");
const { preparePuzzle, startPuzzle, onPuzzleOver } = require("../../gameplay/puzzle/index.js"); // THE PUZZLE BOARD & ITS PANEL
const { getGauntlet, getNextPuzzle } = require("../../gameplay/validate/index.js");
const { panelOutOfRoom } = require("../../gameplay/movelist/index.js"); // NO ROOM BESIDE THE BOARD: A PHONE
const { openMenuOn } = require("../../gameplay/menu/index.js"); // THE MENU ON ITS PUZZLE TAB
const { preloadImages } = require("../../gameplay/images/index.js");
const { InternalAuth } = require("../../auth/index.js");
const { startNav, startLogoutButtons, showTable, showPage } = require("../utils/index.js");
const { setUpBar } = require("../../gameplay/menu/boardBar.js"); // THE BAR FOR THE VISITOR WHEN NO GAME STARTS (startGame DOES IT OTHERWISE)

const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js), SAME ORIGIN AS THE AUTH ROUTES

const resultDisplay = document.getElementById("resultDisplay");
const optSettingsBtn = document.getElementById("optSettings");
const optExitBtn = document.getElementById("optExit");

const auth = new InternalAuth;
const params = new URLSearchParams(window.location.search);
const theme = params.get("theme") || ""; // ONE OF LICHESS'S THEMES, THE SERVER CHECKS IT
const range = params.get("range") || ""; // "1400-1600", THE SERVER CHECKS IT
const unlimited = params.get("mode") === "unlimited"; // UNLIMITED EVEN WHILE A GAUNTLET WAITS
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

preloadImages();
setTimeout(showPage, 8000); // THE BOARD ISN'T DRAWN YET: SHOW THE PAGE ANYWAY
window.addEventListener("pageshow", function (e) { if (e.persisted) { window.location.reload(); } }); // BACK FROM ANOTHER PAGE CAN SHOW THE BOARD AS IT WAS LEFT (ITS RENDER LOOP STOPPED)

/* ---------------------------------------------------------------- */
// Window Load
/* ---------------------------------------------------------------- */
/**
 * @description Asks for a signed in player's open gauntlet, else an unlimited puzzle, then starts the board on it
 */
window.addEventListener("load", async function () {
	const sessionUser = await sessionCheck;
	optSettingsBtn.parentElement.hidden = !sessionUser;
	optExitBtn.textContent = sessionUser ? t("Logout") : t("Login/Signup");
	const playerId = sessionUser ? sessionUser.userId.split("auth0|")[1] : null;

	const open = sessionUser ? await getGauntlet(CHESS_URL) : null; // AFTER THE SESSION CHECK: IT MAY HAVE REFRESHED THE SESSION
	const resume = open?.status == 200 && !open.serverError;
	const answer = resume && !unlimited ? open : await getNextPuzzle(CHESS_URL, theme, range);
	if (answer?.status != 200 || answer.serverError) { return refuse(t("No puzzle could be loaded. Try again later."), sessionUser); }

	if (answer === open) { preparePuzzle(answer, "gauntlet"); } // BEFORE startGame: IT DRAWS THE PUZZLE AT ONCE
	else { preparePuzzle(answer, "unlimited", sessionUser ? open || {} : null); } // THE PANEL READS IT: A RESUME LINK, A LOST PUZZLE'S FORFEIT, OR WHY IT COULDN'T BE CHECKED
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
 * @param  {[object]} sessionUser [the signed in player, null for a guest]
 */
function refuse(title, sessionUser) {
	showPage(); // NO BOARD TO WAIT FOR, SHOW THE MENU
	setUpBar({ signedIn: !!sessionUser, username: sessionUser?.username, narrow: window.matchMedia("(max-width: 799px)").matches }, document, t); // NO GAME: PLAIN LINKS, NOTHING TO LEAVE
	showTable();
	resultDisplay.innerText = title;
	for (const id of ["optResume", "optSound", "optFlip", "optView", "optTypeMove", "optPgn", "optRestart"]) {
		document.getElementById(id).parentElement.hidden = true;
	}
	if (sessionUser) {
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
