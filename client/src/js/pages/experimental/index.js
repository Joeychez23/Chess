/*
 *  index.js  --  chess frontend
 *	Experimental Page (/experimental, signed in)
 *	Modes still being built. One box today, Chess Cards: vs Card Guy at a level & color, 3D only. A card game is the player's one
 *	open AI game: it shows here with its board & Continue current game, & starting one while any AI game is open forfeits it
 *	(after a second press). Home's Play the AI asks the same way before it forfeits a card game
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // Menu, colors & fonts
import "../../../css/home.css"; // The same boxes as Home
require("../utils/reportErrors.js").startErrorReports(); // Before the other modules run, so their errors are reported too
require("../../gameplay/themes/index.js").applySiteTheme(); // This device's theme picks the site's colors, before anything draws
const { InternalAuth } = require("../../auth/index.js");
const { fillSiteBar } = require("../utils/siteBarSession.js"); // The bar's Profile link, once the session is known
const { validate, getUserGameData } = require("../../gameplay/validate/index.js");
const { t, tm, startLanguage } = require("../../i18n/index.js");
const { newCardsGame } = require("../../gameplay/cards/api.js");
const { hasWebGL } = require("../../gameplay/three/load.js"); // Chess Cards is 3D only
const { preloadImages } = require("../../gameplay/images/index.js");
const {
	startBoxNav, startDropdowns, startLogoutButtons, showCurrentGame, loadLevels, startLoading, goToPage, stopLoading, startGameLinks,
	showPageWhenDrawn,
} = require("../utils/index.js");

const CHESS_URL = "/api/chess"; // Chess routes live on the Express server (server/routes/api/chessRoutes.js)

const signedInAs = document.getElementById("signedInAs"); // "Signed in // email"
const cardsBox = document.getElementById("cardsBox"); // Chess Cards, its open game shows here
const optNewCardsBtn = document.getElementById("optNewCards"); // Start, or New game while an AI or card game is open
const cardsLevelSelect = document.getElementById("cardsLevel"); // Card Guy's level, the same levels as the AI's
const cardsColorSelect = document.getElementById("cardsColor"); // Alternate, random, white or black, Restart keeps it
const cardsNote = document.getElementById("cardsNote"); // The forfeit warning, or why it can't start (no 3D)

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // Starts checking the session now instead of after the page loads

let PLAYER_ID;
let CURRENT_GAME_ID = null; // The player's open AI game, a card game or not (one at a time)
let confirmNewCards = false; // Start needs a second press while one is open, it forfeits that one

startLanguage(); // Before any text is set
startBoxNav();
startDropdowns(); // Enter opens a dropdown, a script can't open a native <select> in Safari
startLogoutButtons(auth); // Logout in the menu is a POST
preloadImages(); // The game's images, so a game opens from the browser cache
startGameLinks(); // Continue current game says Loading too
optNewCardsBtn.addEventListener("click", handleNewCardsGame);
// A card game is 3D only
if (cardsBlocked()) { optNewCardsBtn.disabled = true; cardsNote.innerText = t("Chess Cards needs 3D, which this device can't show."); }

startExperimental();

/* ---------------------------------------------------------------- */
// Start Experimental
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then fills Card Guy's levels & the open AI game, & shows the page once it's drawn
 */
async function startExperimental() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/experimental"); } // The server only sends this page to signed in players, this catches a session that ended since
	PLAYER_ID = sessionUser.userId.split("auth0|")[1];
	fillSiteBar(sessionUser);
	if (sessionUser.email) { signedInAs.innerText = t("Signed in // {email}", { email: sessionUser.email }); }
	const levelsLoaded = loadLevels(CHESS_URL, cardsLevelSelect, false); // Card Guy's by Elo only
	const gameData = getUserGameData(CHESS_URL, PLAYER_ID);
	const gameDrawn = gameData.then((data) => loadCurrentGame(data?.ai_game_id));
	const settingsUsed = useSettings(levelsLoaded, gameData);
	showPageWhenDrawn([levelsLoaded, gameDrawn, settingsUsed]);
}

/**
 * @description Starts the dropdowns on the player's Default start settings (Card Guy has none of its own, it uses the AI's)
 * @param  {[object]} levelsLoaded [loadLevels() promise]
 * @param  {[object]} gameData [getUserGameData() promise, it carries the settings]
 */
async function useSettings(levelsLoaded, gameData) {
	const [, data] = await Promise.all([levelsLoaded, gameData]);
	if (!data?.settings) { return; } // No row yet: the dropdowns keep their defaults
	cardsLevelSelect.value = `${data.settings.ai_level}`;
	cardsColorSelect.value = data.settings.ai_color;
}

/**
 * @description The game when it's still open, or null
 * @param  {[string]} gameId [null when there's none]
 * @return {[object]} game [the validate() answer, null when it ended or couldn't be read]
 */
async function openGame(gameId) {
	if (!gameId) { return null; }
	const game = await validate(CHESS_URL, gameId, PLAYER_ID, false, false, false);
	if (game?.status != 200 || game.state != "OPEN") { return null; }
	return game;
}

/* ---------------------------------------------------------------- */
// Current Game
/* ---------------------------------------------------------------- */
/**
 * @description The player's open AI game: Start becomes New game. A card game's board & Continue current game go in the box,
 * a plain AI game stays on Home (Play the AI), Start only warns before it forfeits it
 * @param  {[string]} gameId [ai_game_id from the server]
 */
async function loadCurrentGame(gameId) {
	const game = await openGame(gameId);
	if (!game) { return; } // None, or it ended since: Start stays as it is
	CURRENT_GAME_ID = gameId;
	optNewCardsBtn.innerText = t("New game");
	optNewCardsBtn.classList.replace("btnCream", "btnLine");
	if (game.mode === "cards") { await showCurrentGame(cardsBox, game, `/play/${encodeURIComponent(gameId)}`); }
}

/* ---------------------------------------------------------------- */
// Chess Cards
/* ---------------------------------------------------------------- */
/**
 * @description New Chess Cards game vs Card Guy at the picked level & color, then opens it (Restart keeps both). While an AI or
 * card game is open the first press says it'll be forfeited, the second starts the new game, & one opened since (another tab) is
 * shown instead. Off where 3D isn't available (cardsBlocked). A 503 (the open game couldn't be forfeited) creates nothing & says so
 */
async function handleNewCardsGame(e) {
	e.preventDefault();
	e.stopPropagation();
	if (CURRENT_GAME_ID && !confirmNewCards) { // First press
		confirmNewCards = true;
		optNewCardsBtn.innerText = t("Forfeit & start");
		return cardsNote.innerText = t("This forfeits your current game. Press again to start a new one.");
	}
	startLoading(optNewCardsBtn); // "Loading" & the fill, one game per press
	cardsNote.innerText = "";
	// The server makes the id & picks the sides
	const response = await newCardsGame(CHESS_URL, cardsColorSelect.value, cardsLevelSelect.value, confirmNewCards);
	if (response?.status === 400 || response?.status === 429) { // Too many new games: nothing was forfeited
		stopLoading();
		return cardsNote.innerText = tm(response.message);
	}
	// The forfeit failed: nothing was created, press again. With no replace asked it's the server's own 503 (the data service is down)
	if (response?.status === 503) {
		stopLoading();
		return cardsNote.innerText = confirmNewCards
			? t("Your other game couldn't be closed. Try again.")
			: t("A new game couldn't be started. Try again.");
	}
	if (response?.status === 409 && response.game_id) { // An AI or card game opened since (another tab): show it instead
		stopLoading();
		cardsNote.innerText = t("You already have an AI or Chess Cards game open");
		return loadCurrentGame(response.game_id);
	}
	if (response?.status !== 200) {
		stopLoading();
		return console.log(response);
	}
	goToPage(`/play/${response.game_id}`); // Once the images are in, the play page opens it by its mode
}

/**
 * @description Chess Cards is 3D only: off with no WebGL, & on a touch-first device, where the play page has no 3D (the renderer's
 * can3D() uses the same media query; the renderer stays out of this page's bundle)
 * @return {[boolean]} blocked
 */
function cardsBlocked() {
	return !hasWebGL() || window.matchMedia("(pointer: coarse)").matches;
}
