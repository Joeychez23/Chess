/*
 *  index.js  --  chess frontend
 *	Live Games Page (/live, signed in)
 *	One box, Live games: the 50 friend games moved in most recently that can be watched, newest first, each a link to its board (/watch/:gameId).
 *	Everything from the server is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
import "../../../css/profile.css"; // PLAIN ROWS, AS THE LEADERBOARD'S
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { t, startLanguage } = require("../../i18n/index.js");
const { getLiveGames } = require("../../gameplay/validate/index.js");
const { startBoxNav, startLogoutButtons, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav, fillSiteNav } = require("../utils/siteNav.js");

const CHESS_URL = "/api/chess"; // CHESS ROUTES (server/routes/api/chessRoutes.js): THE LIVE GAMES

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const noGames = document.getElementById("noGames"); // "LOADING...", THE EMPTY TEXT OR THE NO-ANSWER TEXT
const gameList = document.getElementById("liveList");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

renderSiteNav({ signedIn: true, current: "watch" }); // ONCE, BEFORE startLanguage & THE LOGOUT WIRING: THEY ATTACH TO ITS BUTTONS
startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startBoxNav();
startLogoutButtons(auth); // LOGOUT IN THE MENU IS A POST (#332)

startLive();

/* ---------------------------------------------------------------- */
// Start Live
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then the live games, & shows the page once it's drawn (showPageWhenDrawn)
 */
async function startLive() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/live"); } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	fillSiteNav(sessionUser); // NOT AWAITED
	if (sessionUser.email) { signedInAs.innerText = t("Signed in // {email}", { email: sessionUser.email }); }
	showPageWhenDrawn([loadLiveGames()]);
}

/**
 * @description GETs the live games & lists them, each row a link to its board
 */
async function loadLiveGames() {
	const response = await getLiveGames(CHESS_URL);
	if (response?.status != 200) {
		noGames.innerText = t("Couldn't load the live games. Try again.");
		return;
	}
	const games = response.games || [];
	const rows = games.map(function (game) {
		const row = liveRow(game);
		const listElement = document.createElement("li");
		const link = document.createElement("a");
		link.href = row.href;
		link.innerText = row.text;
		listElement.append(link);
		return listElement;
	});
	gameList.replaceChildren(...rows);
	noGames.hidden = games.length > 0;
	if (!games.length) { noGames.innerText = t("No games are being played right now."); }
}

/**
 * @description One live game's row: who's playing & where to watch it
 * @param  {[object]} game [{ game_id, white_name, black_name }, a missing name is null]
 * @return {[object]} row [{ text: "Alice vs Bob" (a missing name is "Player"), href: "/watch/<game id>" }]
 */
export function liveRow(game) {
	return { text: t("{white} vs {black}", { white: game.white_name || t("Player"), black: game.black_name || t("Player") }), href: `/watch/${encodeURIComponent(game.game_id)}` };
}
