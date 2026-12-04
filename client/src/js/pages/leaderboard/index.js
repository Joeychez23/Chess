/*
 *  index.js  --  chess frontend
 *	Leaderboard Page (/leaderboard, signed in)
 *	One box, Top players: the 50 highest rated players (10+ rated games), highest first, each a link to their profile (/u/:username).
 *	Your own row is marked. Everything from the server is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
import "../../../css/profile.css"; // YOUR OWN ROW
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { t, tn, startLanguage } = require("../../i18n/index.js");
const { getLeaderboard } = require("../../gameplay/validate/index.js");
const { startBoxNav, startLogoutButtons, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav, fillSiteNav } = require("../utils/siteNav.js");

const USER_URL = "/api/user"; // USER ROUTES (server/routes/api/userRoutes.js): THE LEADERBOARD

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const noPlayers = document.getElementById("noPlayers"); // "LOADING...", THE EMPTY TEXT OR THE NO-ANSWER TEXT
const playerList = document.getElementById("playerList");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

renderSiteNav({ signedIn: true, current: "leaderboard" }); // BEFORE startLanguage & THE LOGOUT WIRING: IT DRAWS THE MENU THEY FILL IN
startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startBoxNav();
startLogoutButtons(auth); // LOGOUT IN THE MENU IS A POST (#332)

startLeaderboard();

/* ---------------------------------------------------------------- */
// Start Leaderboard
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then the leaderboard, & shows the page once it's drawn (showPageWhenDrawn)
 */
async function startLeaderboard() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/leaderboard"); } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	fillSiteNav(sessionUser); // NOT AWAITED
	if (sessionUser.email) { signedInAs.innerText = t("Signed in // {email}", { email: sessionUser.email }); }
	showPageWhenDrawn([loadLeaderboard(sessionUser.username)]);
}

/**
 * @description GETs the leaderboard & lists it, each row a link to the player's profile
 * @param  {[string]} myName [the signed in player's username, null until they pick one: their row gets aria-current]
 */
async function loadLeaderboard(myName) {
	const response = await getLeaderboard(USER_URL);
	if (response?.status != 200) {
		noPlayers.innerText = t("Couldn't load the leaderboard. Try again.");
		return;
	}
	const players = response.players || [];
	const rows = players.map(function (player) {
		const listElement = document.createElement("li");
		const link = document.createElement("a");
		link.href = `/u/${encodeURIComponent(player.username)}`;
		link.innerText = rowText(player);
		if (myName && String(player.username).toLowerCase() == myName.toLowerCase()) { link.setAttribute("aria-current", "true"); }
		listElement.append(link);
		return listElement;
	});
	playerList.replaceChildren(...rows);
	noPlayers.hidden = players.length > 0;
	if (!players.length) { noPlayers.innerText = t("No ranked players yet. A rating is ranked after 10 rated games."); }
}

/**
 * @description One leaderboard row's text
 * @param  {[object]} player [{ rank, username, rating, rated_games }]
 * @return {[string]} text ["1 // Bob // 1612 // 14 games"]
 */
export function rowText(player) {
	return `${player.rank} // ${player.username} // ${player.rating} // ${tn("{count} game", "{count} games", player.rated_games)}`;
}
