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
const { InternalAuth } = require("../../auth/index.js");
const { getLiveGames } = require("../../gameplay/validate/index.js");
const { startBoxNav, startLogoutButtons, showPageWhenDrawn } = require("../utils/index.js");

const CHESS_URL = "/api/chess"; // CHESS ROUTES (server/routes/api/chessRoutes.js): THE LIVE GAMES

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const noGames = document.getElementById("noGames"); // "LOADING...", THE EMPTY TEXT OR THE NO-ANSWER TEXT
const gameList = document.getElementById("liveList");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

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
	if (sessionUser.email) { signedInAs.innerText = `Signed in // ${sessionUser.email}`; }
	showPageWhenDrawn([loadLiveGames()]);
}

/**
 * @description GETs the live games & lists them, each row a link to its board
 */
async function loadLiveGames() {
	const response = await getLiveGames(CHESS_URL);
	if (response?.status != 200) {
		noGames.innerText = "Couldn't load the live games. Try again.";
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
	if (!games.length) { noGames.innerText = "No games are being played right now."; }
}

/**
 * @description One live game's row: who's playing & where to watch it
 * @param  {[object]} game [{ game_id, white_name, black_name }, a missing name is null]
 * @return {[object]} row [{ text: "Alice vs Bob" (a missing name is "Player"), href: "/watch/<game id>" }]
 */
export function liveRow(game) {
	return { text: `${game.white_name || "Player"} vs ${game.black_name || "Player"}`, href: `/watch/${encodeURIComponent(game.game_id)}` };
}
