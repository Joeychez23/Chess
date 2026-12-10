/*
 *  index.js  --  chess frontend
 *	Play Page (/play, /play/:gameId, /replay/:gameId, /watch/:gameId)
 *	Starts the game on the canvas. The server picks this page (server/controllers/pageController.js), the game id
 *	comes from the url (signed in) or localStorage (guest). Home, Settings & Exit leave the page, so nothing has to be torn down.
 *	The menu (3 lines, top right) is the game's menu here, the game opens & closes it (createNav in gameplay/menu/index.js)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/style.css"; // PLAY PAGE STYLES (CANVAS LAYOUT)
import "../../../css/panel.css"; // THE SIDE PANEL'S LOOK: MOVES, ANALYSIS & PUZZLE (#moveList), AFTER style.css SO IT WINS
import "../../../css/peekSheet.css"; // A GAME'S MOVES AS A SHEET THAT PEEKS AT THE BOTTOM WHEN THE PANEL HAS NO ROOM, AFTER panel.css SO IT WINS
import "../../../css/boardLeft.css"; // 2D, LANDSCAPE: THE BOARD ON THE LEFT & THE PANEL THAT HOLDS WHAT SAT AROUND IT (body.boardLeft), BEFORE nav.css, WINS ON SPECIFICITY (body.boardLeft & ids)
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
if (!window.location.pathname.startsWith("/replay/")) { document.body.classList.add("panelPeek", "peekMoves"); } // THE PANEL IS THE PEEK SHEET ON A PHONE (css/peekSheet.css), SET BEFORE THE FIRST LAYOUT. A GAME: peekMoves, THE LATEST MOVE PEEKS (movelist renderRows)
else { document.body.classList.add("panelPeek", "stepsInPanel"); } // A REPLAY: ITS REVIEW PEEKS (gameplay/replay/index.js idlePeek & onPeek), NOT ITS LATEST MOVE, & stepsInPanel DOCKS ITS STEP BAR IN THE PANEL (layout/dock.js), LIKE /analysis
const { t, startLanguage } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE
startLanguage(); // BEFORE THE GAME'S MODULES LOAD (SOME SET THEIR WORDS AS THEY LOAD): THE ONE WALK ONLY SEES play.html'S OWN TEXT
require("../../gameplay/movelist/peekSheet.js").addPeekListeners(require("../../gameplay/three/constants.js").DRAG_HOLD_MS); // THE PEEK'S TOGGLE, ITS DRAG (HELD AS LONG AS A PIECE BEFORE IT DRAGS), ITS BUTTON & ESCAPE (play.html #panelPeek)
require("../../gameplay/movelist/peekSheet.js").peekSheet().setText({ title: t("Moves"), detail: "" }); // BEFORE THE FIRST MOVE: THE TOGGLE IS NAMED FROM THE START
const { renderCanvas, VIEWS } = require("../../gameplay/index.js");
const { startReplay } = require("../../gameplay/replay/index.js"); // /replay/:gameId: STEPS THROUGH THE FINISHED GAME
const { startWatch } = require("../../gameplay/watch/index.js"); // /watch/:gameId: FOLLOWS SOMEONE ELSE'S FRIEND GAME
const { watchTitle } = require("../../gameplay/watch/rules.js"); // "alice vs bob"
const { preloadImages } = require("../../gameplay/images/index.js");
const { validate, newAiGame, getRatings, getUserGameData, getWatchGame } = require("../../gameplay/validate/index.js");
const statusPref = require("../../gameplay/cards/statusPref.js"); // CHESS CARDS: A PIECE'S STATUSES AS EFFECTS OR BADGES
const { setGameTitle } = require("../../gameplay/menu/endGame.js"); // THE MENU'S TITLE WHILE A GAME IS GOING
const { showStatusDisplay } = require("../../gameplay/menu/index.js"); // ITS MENU ITEM, CARD GAMES ONLY
const { startChat } = require("../../gameplay/chat/index.js"); // FRIEND GAMES: THE CHAT TAB (#107)
const { chatStarts } = require("../../gameplay/chat/rules.js"); // WHEN IT STARTS
const { setClockNames } = require("../../gameplay/clock/index.js"); // A TIMED GAME: THE NAMES & RATINGS BY THE CLOCKS
const { showPlayers } = require("../../gameplay/movelist/players.js"); // BOARD ON THE LEFT: THE SIDE PANEL'S PLAYER ROWS (THE BOT NAMES ITS OWN, bots/say.js)
const { InternalAuth } = require("../../auth/index.js");
const { startNav, startLogoutButtons, showTable, showPage } = require("../utils/index.js");
const { setUpBar } = require("../../gameplay/menu/boardBar.js"); // THE BAR FOR THE VISITOR WHEN NO GAME STARTS (startGame DOES IT OTHERWISE)

const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js), SAME ORIGIN AS THE AUTH ROUTES
const REMOTE_ONLY = false; // TRUE = REMOTE-ONLY MODE: ARROW KEYS & ENTER INSTEAD OF THE MOUSE

const resultDisplay = document.getElementById("resultDisplay");
const ratingDisplay = document.getElementById("ratingDisplay"); // FRIEND GAMES: BOTH PLAYERS' RATINGS UNDER THE TITLE
const opponentDisplay = document.getElementById("opponentDisplay"); // FRIEND GAMES: "vs Bob" ON THE GAME SCREEN
const optResumeBtn = document.getElementById("optResume");
const optSoundBtn = document.getElementById("optSound");
const optFlipBtn = document.getElementById("optFlip");
const optTypeMoveBtn = document.getElementById("optTypeMove");
const optPgnBtn = document.getElementById("optPgn");
const optRestartBtn = document.getElementById("optRestart");
const optSettingsBtn = document.getElementById("optSettings");
const optExitBtn = document.getElementById("optExit");

const auth = new InternalAuth;
const gameId = decodeURIComponent(window.location.pathname.split("/")[2] || ""); // /play/:gameId, /replay/:gameId OR /watch/:gameId, EMPTY ON A GUEST'S /play
const replay = window.location.pathname.startsWith("/replay/"); // A FINISHED GAME, STEP BY STEP ON A READ-ONLY BOARD (#78)
const watching = window.location.pathname.startsWith("/watch/"); // SOMEONE ELSE'S FRIEND GAME, FOLLOWED ON A READ-ONLY BOARD (#104)
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

preloadImages();
setTimeout(showPage, 8000); // THE BOARD ISN'T DRAWN YET (SERVER DOWN, A LONG FIRST AI MOVE): SHOW THE PAGE ANYWAY, NOT HOME FROZEN ON SCREEN
window.addEventListener("pageshow", function (e) { if (e.persisted) { window.location.reload(); } }); // BACK FROM HOME CAN SHOW THE GAME AS IT WAS LEFT (ITS RENDER LOOP STOPPED): LOAD IT AGAIN

/* ---------------------------------------------------------------- */
// Window Load
/* ---------------------------------------------------------------- */
/**
 * @description Finds the player & the game, sets up the menu, then starts renderCanvas()
 */
window.addEventListener("load", async function () {
	const sessionUser = await sessionCheck;
	if ((gameId || replay) && !sessionUser) { return auth.login(window.location.pathname); } // SIGNED OUT ON A GAME LINK: LOGIN, THEN BACK HERE (THE SERVER USUALLY CATCHES THIS FIRST)
	if (!gameId && sessionUser) { return window.location.replace("/"); } // SIGNED IN PLAYERS PICK THEIR GAME ON HOME
	optSettingsBtn.parentElement.hidden = !sessionUser; // BEFORE THE GAME CHECK, "Game not found" OFFERS IT TOO

	let playerData;
	let friendName = null; // A FRIEND GAME'S OPPONENT, FOR THE MENU'S TITLE ONCE THE GAME IS UP
	let chatGame = null; // A FRIEND GAME WITH CHAT ON: { gameId, playerColor, opponentName }
	if (sessionUser) {
		const playerId = sessionUser.userId.split("auth0|")[1];
		const response = watching ? await getWatchGame(CHESS_URL, gameId) // CAN IT BE WATCHED? (THE SERVER SENDS ITS PLAYERS TO /play)
			: await validate(CHESS_URL, gameId, playerId, false, false, false); // IS IT THEIR GAME?
		if (response?.status != 200) { return gameNotFound(sessionUser, watching ? t("This game can't be watched") : undefined); }
		if (watching) { opponentDisplay.innerText = watchTitle(response.white_name, response.black_name); opponentDisplay.hidden = false; } // innerText, THE NAMES ARE NEVER READ AS HTML
		else if (!response.ai && response.opponent_name) { opponentDisplay.innerText = `vs ${response.opponent_name}`; opponentDisplay.hidden = false; friendName = response.opponent_name; } // innerText, THE NAME IS NEVER READ AS HTML
		if (watching) { showPlayers({ white: response.white_name, black: response.black_name }); }
		else if (!response.ai) { showPlayers({ opponent: response.opponent_name }); } // NO NAME YET: THE ROW SAYS ITS COLOUR
		if (!response.ai && !watching) { showRatings(gameId); } // NOT AWAITED, THE GAME DOESN'T WAIT FOR IT
		// ONLY THE SERVER'S chat: true (A FRIEND CHESS GAME, CHAT SWITCHED ON). NEVER A SPECTATOR OR A REPLAY
		if (chatStarts(response, watching, replay)) { chatGame = { gameId, playerColor: response.player_color, opponentName: response.opponent_name }; }
		playerData = { GAME_URL: CHESS_URL, GAME_ID: gameId, PLAYER_ID: playerId }
		if (response.mode === "cards" && !replay) { Object.assign(playerData, { CARD_GAME: { startColor: response.start_params?.color }, VIEW: VIEWS.THREE_D }); } // CHESS CARDS: 3D ONLY, cards/flow.js PLAYS IT. GUESTS CAN'T START ONE (NO BOX ON THEIR PAGE), THEIR SAVED ID IS ALWAYS A CHESS GAME'S
		if (playerData.CARD_GAME) { // THE STATUS DISPLAY IS SEEDED BEFORE THE BOARD DRAWS ANY STATUS. NO ANSWER: "effects"
			const userData = await getUserGameData(CHESS_URL, playerId); // GET /api/chess/user/:userId: settings.status_display
			statusPref.init({ signedIn: true, saved: userData?.settings?.status_display });
			showStatusDisplay();
		}
	} else {
		const guestId = await newGuestGame(guestGameId()); // A GUEST'S PLAYER ID IS THEIR GAME ID
		if (!guestId) { return gameNotFound(sessionUser); } // NO SAVED ID & THE SERVER COULDN'T MAKE A GAME
		playerData = { GAME_URL: CHESS_URL, GAME_ID: guestId, PLAYER_ID: guestId }
	}
	playerData.REMOTE_ONLY_CONDITIONAL = REMOTE_ONLY; // REMOTE-ONLY MODE CONDITIONAL
	playerData.USERNAME = sessionUser?.username || null; // THE 3D MONITOR'S TERMINAL NAMES THE PLAYER, GUEST WITHOUT ONE
	playerData.SIGNED_IN = !!sessionUser; // EXIT: LOGOUT OR LOGIN, A NEW GAME ID GOES IN THE URL
	playerData.READ_ONLY = replay || watching; // THE BOARD ONLY SHOWS THE GAME: NO MOVES, AI OR SOCKET (A SPECTATOR'S IS startWatch's)
	playerData.WATCH = watching;
	if (replay && new URLSearchParams(window.location.search).get("review")) { playerData.VIEW = VIEWS.TWO_D; } // THE REVIEW IS 2D ONLY, FOR THIS PAGE: THE SAVED VIEW STAYS (ONLY handleView SAVES ONE)

	optExitBtn.textContent = sessionUser ? t("Logout") : t("Login/Signup"); // HOME IS FOR EVERYONE, GUESTS HAVE A HOMEPAGE TOO

	const loaded = await renderCanvas(playerData);
	if (loaded && friendName) { setGameTitle(friendName); } // THE MENU'S TITLE: "You vs Bob" WHILE THE GAME IS GOING (A FINISHED ONE KEEPS ITS RESULT)
	if (replay && loaded) { startReplay(loaded); }
	if (watching && loaded) { startWatch(loaded); }
	if (chatGame && loaded) { startChat(chatGame); }
}, false);


/* ---------------------------------------------------------------- */
// Ratings
/* ---------------------------------------------------------------- */
/**
 * @description Friend games: both players' ratings under the menu's title, "You 1520? // Bob 1480?" (? while provisional), and the
 * change once the game is over, "You 1532 (+12) // ...", & the same by the clocks. Filled when the page loads (a Rematch keeps the line until the next load)
 * @param  {[string]} gameId [the friend game]
 */
async function showRatings(gameId) {
	const ratings = await getRatings(CHESS_URL, gameId);
	if (ratings?.status != 200 || !ratings.rated) { return; } // AI GAMES AREN'T RATED
	const text = (rating) => `${rating.rating}${rating.provisional ? "?" : ""}`; // 1520, OR 1520? WHILE PROVISIONAL
	const change = ratings.rating_change ? ratings.rating_change.after - ratings.rating_change.before : null;
	const changeText = change == null ? "" : ` (${change >= 0 ? "+" : "-"}${Math.abs(change)})`;
	const name = ratings.opponent_name || t("Opponent");
	ratingDisplay.innerText = t("You {you} // {name} {them}", { you: text(ratings.player_rating) + changeText, name, them: text(ratings.opponent_rating) }); // THE NAME ONLY AS A VAR, NEVER LOOKED UP
	ratingDisplay.hidden = false;
	setClockNames({ top: `${name} ${text(ratings.opponent_rating)}`, bottom: `${t("You")} ${text(ratings.player_rating)}${changeText}` }); // HIDDEN WITH THE CLOCKS IN AN UNTIMED GAME
}

/* ---------------------------------------------------------------- */
// Guest Game
/* ---------------------------------------------------------------- */
/**
 * @description Each guest gets their own game vs the AI, its id is saved in localStorage so a reload opens it again
 * (the guest page's Play AI saves it). None saved -> newGuestGame asks the server for a new game, which makes the id
 * @return {[string]} gameId [also the guest's player id, null when none is saved]
 */
function guestGameId() {
	try { return localStorage.getItem("GUEST_GAME_ID"); } catch { return null; } // STORAGE BLOCKED (PRIVATE MODE)
}


/**
 * @description No game for the guest's id yet (a bare /play, or their game expired): a new game vs the AI with the Alternate color (the first one is random)
 * at the default level, made before the game starts. Otherwise setInitialData (gameplay/moves/index.js) makes it & the guest is always white.
 * The server only lets the browser with the game's guest_game cookie play it, another guest's id (or one from before the cookie) gets a new id
 * @param  {[string]} gameId [the guest's saved game id, also their player id (null = none, the server makes one)]
 * @return {[string]} gameId [the id their game has, saved for the next load (null when there's none & the create failed)]
 */
async function newGuestGame(gameId) {
	if (gameId) {
		const response = await validate(CHESS_URL, gameId, gameId, false, false, false); // GET THE GAME
		if (response?.game_board) { return gameId; } // THEIR GAME IS THERE (OPEN OR OVER)
	}
	const created = await newAiGame(CHESS_URL, gameId || undefined, "alternate"); // IF THIS FAILS setInitialData STILL MAKES ONE (WHITE)
	if (!created?.game_id) { return gameId; }
	try { localStorage.setItem("GUEST_GAME_ID", created.game_id); } catch { } // NOT SAVED (PRIVATE MODE) -> A NEW GAME EACH LOAD
	return created.game_id;
}


/* ---------------------------------------------------------------- */
// Game Not Found
/* ---------------------------------------------------------------- */
/**
 * @description The game in the url doesn't exist (expired or a bad link) or isn't the player's: the menu with Home & Logout.
 * The game never starts, so startNav() runs the menu button
 * @param  {[object]} sessionUser [the signed in player, null for a guest]
 * @param  {[string]} title [the menu's title, "Game not found" when left out]
 */
function gameNotFound(sessionUser, title = t("Game not found")) {
	showPage(); // NO BOARD TO WAIT FOR, SHOW THE MENU
	setUpBar({ signedIn: !!sessionUser, username: sessionUser?.username, narrow: window.matchMedia("(max-width: 799px)").matches }, document, t); // NO GAME: PLAIN LINKS, NOTHING TO LEAVE
	optSettingsBtn.parentElement.hidden = !sessionUser; // "Game not found" OFFERS IT TOO, OVER THE GO TO RULE
	showTable();
	resultDisplay.innerText = title;
	optResumeBtn.parentElement.hidden = true;
	optSoundBtn.parentElement.hidden = true;
	optFlipBtn.parentElement.hidden = true;
	document.getElementById("optView").parentElement.hidden = true;
	optTypeMoveBtn.parentElement.hidden = true; // NO GAME: THEIR LISTENERS ARE ADDED WHEN IT STARTS
	optPgnBtn.parentElement.hidden = true;
	optRestartBtn.parentElement.hidden = true;
	optExitBtn.textContent = t("Logout");
	optExitBtn.classList.add("logoutBtn");
	startLogoutButtons(auth); // THE SAME SECOND PRESS AS HOME & SETTINGS
	const toggleNav = startNav();
	toggleNav(true); // OPEN, THE TITLE SAYS WHAT HAPPENED
	resultDisplay.tabIndex = -1; // A SCREEN READER READS IT FIRST, THE TAB KEY STILL SKIPS IT
	resultDisplay.focus();
}
