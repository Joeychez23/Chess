/*
 *  index.js  --  chess frontend
 *	Analysis Page (/analysis, /analysis/:gameId)
 *	A free-move board with Stockfish running in a Web Worker in the visitor's browser. The server picks this page (server/controllers/pageController.js).
 *	Like the play page (pages/play/index.js) without guests' games, chat, ratings or cards: the board is gameplay/freeboard, both sides
 *	move & nothing is sent. /analysis/:gameId opens one of the player's finished games (?ply= at that position), ?fen= a position,
 *	anything else the standard start
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/style.css"; // PLAY PAGE STYLES (CANVAS LAYOUT)
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { t, startLanguage } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE
const { renderSiteNav, fillSiteNav } = require("../utils/siteNav.js"); // THE SITE'S LINKS, AFTER THE GAME'S OWN GROUPS
const urlSignedIn = !!window.location.pathname.split("/")[2]; // /analysis/:gameId NEEDS A SESSION, A BARE /analysis IS DRAWN AGAIN ONCE THE SESSION IS KNOWN
renderSiteNav({ signedIn: urlSignedIn, current: "analysis", keep: true }); // BEFORE startLanguage FILLS #langBtn & THE BOARD BINDS THE LINKS
startLanguage(); // BEFORE THE BOARD'S MODULES LOAD (SOME SET THEIR WORDS AS THEY LOAD)

// THE ENGINE FILES ARE EMITTED UNCHANGED TO /engine/ (THE ASSET RULE IN webpack.config.js), THESE ONLY MAKE WEBPACK EMIT THEM: THE WORKER LOADS THEM BY URL (gameplay/engine/index.js ENGINE_URL)
require("stockfish/bin/stockfish-19-single.js");
require("stockfish/bin/stockfish-19-single.wasm");
require("stockfish/bin/stockfish-19.js"); // THE THREADED BUILD, FOR A CROSS-ORIGIN ISOLATED PAGE (ENGINE_URL_THREADS)
require("stockfish/bin/stockfish-19.wasm");
require("stockfish/Copying.txt");

const { renderCanvas, VIEWS } = require("../../gameplay/index.js");
const { prepareFreeBoard, startFreeBoard, currentLine, onLineChange, playLineMove } = require("../../gameplay/freeboard/index.js"); // THE BOARD WHERE BOTH SIDES MOVE
const { startEnginePanel } = require("../../gameplay/freeboard/enginePanel.js"); // STOCKFISH'S LINES, THE BAR & THE ARROW
const { createLineToken, startExplorer } = require("../../gameplay/explorer/page.js"); // THE OPENING EXPLORER (#93)
const { openableGame, LOAD_MESSAGES } = require("../../gameplay/freeboard/board.js");
const { newLine, lineFromMoves, readInput } = require("../../gameplay/freeboard/line.js");
const { preloadImages } = require("../../gameplay/images/index.js");
const { validate } = require("../../gameplay/validate/index.js");
const { InternalAuth } = require("../../auth/index.js");
const { startNav, startLogoutButtons, showTable, showPage } = require("../utils/index.js");

const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js), SAME ORIGIN AS THE AUTH ROUTES

const resultDisplay = document.getElementById("resultDisplay");
const loadMessage = document.getElementById("analysisLoadMessage"); // A ?fen= THAT DIDN'T LOAD SAYS WHY HERE

const auth = new InternalAuth;
const gameId = decodeURIComponent(window.location.pathname.split("/")[2] || ""); // /analysis/:gameId, EMPTY ON /analysis
const query = new URLSearchParams(window.location.search); // ?ply= WITH A GAME, ?fen= WITHOUT ONE
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

preloadImages();
setTimeout(showPage, 8000); // THE BOARD ISN'T DRAWN YET: SHOW THE PAGE ANYWAY
window.addEventListener("pageshow", function (e) { if (e.persisted) { window.location.reload(); } }); // BACK FROM ANOTHER PAGE CAN SHOW THE BOARD AS IT WAS LEFT (ITS RENDER LOOP STOPPED)

/* ---------------------------------------------------------------- */
// Window Load
/* ---------------------------------------------------------------- */
/**
 * @description Finds the line to start on (a finished game, a ?fen= or the standard start), then starts the board. A guest's board
 * makes no request: no game is read or made & no socket is opened
 */
window.addEventListener("load", async function () {
	const sessionUser = await sessionCheck;
	if (gameId && !sessionUser) { return auth.login(window.location.pathname + window.location.search); } // A GAME IS THE PLAYER'S: LOGIN, THEN BACK HERE (THE SERVER USUALLY CATCHES THIS FIRST)
	if (!!sessionUser != urlSignedIn) { renderSiteNav({ signedIn: !!sessionUser, current: "analysis", keep: true }); } // BEFORE THE BOARD BINDS THE LINKS
	if (sessionUser) { fillSiteNav(sessionUser); } // NOT AWAITED
	const playerId = sessionUser ? sessionUser.userId.split("auth0|")[1] : null;

	let line;
	let viewColor = "w"; // A GUEST'S BOARD, A ?fen= & LOADED TEXT: WHITE AT THE BOTTOM
	if (gameId) {
		const response = await validate(CHESS_URL, gameId, playerId, false, false, false); // IS IT THEIR GAME?
		if (!openableGame(response)) { return refuse(response?.status == 200 ? t("Finish the game before analysing it.") : t("Game not found")); }
		try {
			line = lineFromMoves(response.moves || [], response.start_params?.fen, Number(query.get("ply") || undefined)); // NO ?ply= (OR AN EMPTY ONE): THE LAST POSITION
		} catch (err) { // OLD OR DAMAGED MOVES
			console.log(err);
			return refuse(t("The game couldn't be loaded. Reload the page to try again."));
		}
		viewColor = response.player_color == "b" ? "b" : "w"; // THEIR SIDE AT THE BOTTOM, LIKE /replay
	} else if (query.has("fen")) {
		const read = readInput(query.get("fen"));
		line = read.line || newLine();
		if (read.error) { loadMessage.textContent = t(LOAD_MESSAGES[read.error]); } // OVER THE STANDARD START
	} else {
		line = newLine();
	}

	prepareFreeBoard({ line, viewColor }); // BEFORE startGame: IT DRAWS THE LINE FROM THIS SIDE AT ONCE
	const loaded = await renderCanvas({
		FREE_BOARD: true,
		VIEW: VIEWS.TWO_D, // 2D ONLY FOR NOW
		GAME_URL: CHESS_URL,
		GAME_ID: gameId || null,
		PLAYER_ID: playerId,
		SIGNED_IN: !!sessionUser,
		USERNAME: sessionUser?.username || null,
	});
	if (loaded) {
		startFreeBoard({ line });
		startEnginePanel(); // AFTER THE BOARD HAS ITS FIRST POSITION
		const explorer = startExplorer({ onPlay: playLineMove, canPlay: function () { return true; } }); // A CLICKED MOVE IS PLAYED ON THE BOARD
		const lineToken = createLineToken(); // A NEW TOKEN ON A NEW LINE: THE PANEL FORGETS WHERE THE OLD ONE RAN OUT OF GAMES
		const showExplorer = function (next) {
			explorer.show({ fen: next.positions[next.index].fen, index: next.index, line: lineToken(next.positions) });
		};
		onLineChange(showExplorer);
		showExplorer(currentLine());
	}
}, false);

/* ---------------------------------------------------------------- */
// Refused
/* ---------------------------------------------------------------- */
/**
 * @description The game can't be analysed (still going, not the player's, gone): the menu with its reason, Home & Logout. The board
 * never starts, so startNav() runs the menu button (like the play page's gameNotFound)
 * @param  {[string]} title [the menu's title]
 */
function refuse(title) {
	showPage(); // NO BOARD TO WAIT FOR, SHOW THE MENU
	showTable();
	resultDisplay.innerText = title;
	for (const id of ["optResume", "optSound", "optFlip", "optView", "optTypeMove", "optPgn", "optRestart"]) {
		document.getElementById(id).parentElement.hidden = true;
	}
	startLogoutButtons(auth); // THE SITE MENU'S Logout, THE SAME SECOND PRESS AS HOME & SETTINGS
	const toggleNav = startNav();
	toggleNav(true); // OPEN, THE TITLE SAYS WHAT HAPPENED
	resultDisplay.tabIndex = -1; // A SCREEN READER READS IT FIRST, THE TAB KEY STILL SKIPS IT
	resultDisplay.focus();
}
