/*
 *  pageController.js  --  chess server
 *	Page Routes
 *  Sends the page (.html from client/dist) for the url. Signed in is the same access token cookie the api reads,
 *  so the client never has to work out which page it should be on
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const path = require("path");
const { readSessionUser } = require("../middleware/auth.js");
const { retrieveChallenge, retrieveUser } = require("../dataClient.js");
// The guards' read: one that closes a game on time tells both players
const { retrieveGame } = require("./chess/chess.guards.js");
const { returnPath } = require("./authController.js");
const { ISOLATED } = require("../middleware/securityHeaders.js");
const config = require("../config");

const BUILD_DIR = path.join(__dirname, "../../client/dist"); // SAME FOLDER server/index.js SERVES THE BUNDLES FROM
const NOT_CACHED = { cacheControl: false, lastModified: false, headers: { "Cache-Control": "no-store" } }; // sendPage. NO etag: EXPRESS 5 OVERWRITES IT WITH THE APP'S SETTING

/* ---------------------------------------------------------------- */
// Home Page
/* ---------------------------------------------------------------- */
/**
 * @description / -> home.html for signed in players, guest.html for guests. A signed in player without a username goes to /settings
 * to pick one first (friends see it on invites & games), the settings page comes back here once it's saved.
 * No access token can also mean it expired (the cookie lives as long as the token), so guest.html re-ups the session & reloads when it can
 */
async function homePage(req, res) {
	const sessionUser = readSessionUser(req);
	if (!sessionUser) { return sendPage(res, "guest.html"); }
	const response = await retrieveUser(true).catch(() => null); // THEIR ROW, CONSISTENT: THE SETTINGS PAGE COMES HERE RIGHT AFTER THE SAVE
	if (response && !response.user_data?.username) { return res.redirect("/settings"); } // A FAILED CHECK STILL SENDS HOME
	return sendPage(res, "home.html");
}

/* ---------------------------------------------------------------- */
// Play Page
/* ---------------------------------------------------------------- */
/**
 * @description /play -> the guest's game. Signed in players pick their game on Home
 */
function playPage(req, res) {
	if (readSessionUser(req)) { return res.redirect("/"); }
	return sendPage(res, "play.html");
}

/* ---------------------------------------------------------------- */
// Game Page
/* ---------------------------------------------------------------- */
/**
 * @description /play/:gameId -> a signed in player's game. Signed out (or the access token expired) -> /api/auth/resume,
 * which re-ups the session with the refresh token (only sent to /api/auth) or logs in, then comes back here.
 * Whose game it is gets checked by the chess routes, the page only needs a signed in player.
 * A PENDING friend invite goes to /friends, it's accepted or declined there & the board only opens once it's accepted (so does the creator of a challenge link).
 * A challenge link opened by anyone not in its game -> the join screen, which joins it or says it's taken
 */
async function gamePage(req, res) {
	if (!readSessionUser(req)) { return toSignIn(res, req.originalUrl); }
	const response = await retrieveGame(req.params.gameId).catch(() => null); // A FAILED CHECK STILL SENDS THE PAGE
	if (response?.game_data?.state == "PENDING") { return res.redirect("/friends"); }
	if (response && !response.game_data) {
		const challenge = await retrieveChallenge(req.params.gameId).catch(() => null);
		if (challenge?.status == 200) { return sendPage(res, "join.html"); }
	}
	return sendPage(res, "play.html");
}

/* ---------------------------------------------------------------- */
// Replay Page
/* ---------------------------------------------------------------- */
/**
 * @description /replay/:gameId -> a signed in player's finished game, step by step on a read-only board (play.html opens it read-only).
 * Signed out (or the access token expired) -> /api/auth/resume, then back here. A game that's still going opens its live board
 * (/play/:gameId) & an invite goes to /friends. Whose game it is gets checked by the chess routes, a failed lookup still sends the page
 */
function replayPage(req, res) { return finishedGamePage(req, res, "play.html"); }

/**
 * @description The checks /replay/:gameId & /analysis/:gameId share: signed out -> /api/auth/resume, then back; an invite -> /friends;
 * a game still going -> its live board; otherwise the page
 */
async function finishedGamePage(req, res, page) {
	if (!readSessionUser(req)) { return toSignIn(res, req.originalUrl); }
	const response = await retrieveGame(req.params.gameId).catch(() => null);
	const gameData = response?.game_data;
	if (gameData?.state == "PENDING") { return res.redirect("/friends"); }
	if (gameData && (gameData.state || "OPEN") == "OPEN") { return res.redirect(`/play/${encodeURIComponent(req.params.gameId)}`); } // GAMES FROM BEFORE state ARE OPEN
	return sendPage(res, page);
}

/* ---------------------------------------------------------------- */
// Analysis Page
/* ---------------------------------------------------------------- */
/**
 * @description /analysis -> the free-move analysis board, for anyone (the engine runs in the visitor's browser).
 * /analysis/:gameId -> a signed in player's finished game on it, with the same checks as /replay/:gameId.
 * With ANALYSIS_ISOLATED it is the only page with COEP: cross-origin isolated, it runs the threaded engine (#146)
 */
function analysisPage(req, res) {
	if (config.analysisIsolated) { res.set(ISOLATED); }
	if (!req.params.gameId) { return sendPage(res, "analysis.html"); }
	return finishedGamePage(req, res, "analysis.html");
}

/* ---------------------------------------------------------------- */
// Puzzles Page
/* ---------------------------------------------------------------- */
/**
 * @description /puzzles -> puzzles.html, for anyone: unlimited puzzles for all, gauntlets for a signed in player
 */
function puzzlesPage(req, res) { return sendPage(res, "puzzles.html"); }

/* ---------------------------------------------------------------- */
// Watch Page
/* ---------------------------------------------------------------- */
/**
 * @description /watch/:gameId -> a friend game on a read-only board for any signed in player (play.html opens it watching).
 * Signed out (or the access token expired) -> /api/auth/resume, then back here. A player of the game goes to their own board (/play/:gameId).
 * Whether it can be watched gets checked by the chess routes, a failed lookup still sends the page
 */
async function watchPage(req, res) {
	if (!readSessionUser(req)) { return toSignIn(res, req.originalUrl); }
	const response = await retrieveGame(req.params.gameId).catch(() => null); // THE PLAYERS' READ: ONLY A PLAYER OF THE GAME GETS IT, SPECTATORS OFF INCLUDED
	if (response?.game_data) { return res.redirect(`/play/${encodeURIComponent(req.params.gameId)}`); }
	return sendPage(res, "play.html");
}

/* ---------------------------------------------------------------- */
// Friends Page
/* ---------------------------------------------------------------- */
/**
 * @description /friends -> friends.html, friends, their requests, game invites & the Challenge form. Signed out players sign in first
 */
const friendsPage = signedInPage("friends.html"); // ?challenge=<name> COMES BACK WITH THEM

/* ---------------------------------------------------------------- */
// Live Page
/* ---------------------------------------------------------------- */
/**
 * @description /live -> live.html, the friend games being played. Signed out players sign in first
 */
const livePage = signedInPage("live.html", "/live");

/**
 * @description /experimental -> experimental.html, the modes still being built (Chess Cards). Signed out players sign in first
 */
const experimentalPage = signedInPage("experimental.html", "/experimental");

/* ---------------------------------------------------------------- */
// Settings Page
/* ---------------------------------------------------------------- */
/**
 * @description /settings -> a signed in player's account settings. Signed out (or the access token expired) -> /api/auth/resume,
 * which re-ups the session or logs in, then comes back here
 */
const settingsPage = signedInPage("settings.html", "/settings");

/* ---------------------------------------------------------------- */
// Login Page
/* ---------------------------------------------------------------- */
/**
 * @description /login -> the email & password page. A player who is already signed in goes to ?returnTo= (only paths on this site) or Home
 */
function loginPage(req, res) {
	if (readSessionUser(req)) { return res.redirect(returnPath(req.query.returnTo) || "/"); }
	return sendPage(res, "login.html");
}

/**
 * @description /signup -> the same page as /login, which opens on Create account from the path. A player who is already signed in goes to ?returnTo= (only paths on this site) or Home
 */
function signupPage(req, res) {
	if (readSessionUser(req)) { return res.redirect(returnPath(req.query.returnTo) || "/"); }
	return sendPage(res, "login.html"); // ONE PAGE HOLDS SIGN IN & CREATE ACCOUNT
}

/* ---------------------------------------------------------------- */
// Privacy, Terms & Licenses Pages
/* ---------------------------------------------------------------- */
/**
 * @description /privacy, /terms & /licenses -> the policies & the open source licenses, for anyone: the App Store & players read them signed out.
 * A signed in player gets the -signed-in.html copy, whose site bar & menu are the signed in ones
 */
function privacyPage(req, res) { return sendPage(res, legalPage(req, "privacy")); }
function termsPage(req, res) { return sendPage(res, legalPage(req, "terms")); }
function licensesPage(req, res) { return sendPage(res, legalPage(req, "licenses")); } // STOCKFISH'S GPL v3 & THE LIBRARIES' LICENSES
const legalPage = (req, name) => (readSessionUser(req) ? `${name}-signed-in.html` : `${name}.html`); // THE COPY BUILT WITH THE SIGNED IN SITE BAR (webpack.config.js)
function unsubscribePage(req, res) { return sendPage(res, "unsubscribe.html"); } // SIGNED OUT TOO: AN EMAIL'S LINK, ITS TOKEN IS IN ?t= (#123)

/**
 * @description Sends a signed out player to sign in (/api/auth/resume re-ups the session or logs in), then back to returnTo
 * @param  {[object]} res
 * @param  {[string]} returnTo [a path on this site]
 */
function toSignIn(res, returnTo) {
	return res.redirect(`/api/auth/resume?returnTo=${encodeURIComponent(returnTo)}`);
}

/**
 * @description A page only for a signed in player: signed out players sign in first (toSignIn) & come back to returnTo
 * @param  {[string]} page [the .html file in client/dist]
 * @param  {[string]} returnTo [a fixed path, left out = the URL they asked for (req.originalUrl, its query included)]
 * @return {[function]} handler [(req, res)]
 */
function signedInPage(page, returnTo) {
	return function (req, res) {
		if (!readSessionUser(req)) { return toSignIn(res, returnTo ?? req.originalUrl); }
		return sendPage(res, page);
	};
}

/**
 * @description Sends a page from client/dist (max-age 0, so a new build shows up on the next load). The analysis page is never
 * stored or revalidated: a 304 would keep a cached copy's COEP after ANALYSIS_ISOLATED is turned off
 */
function sendPage(res, page) {
	if (page != "analysis.html") { return res.sendFile(path.join(BUILD_DIR, page)); }
	for (const header of ["if-match", "if-unmodified-since", "if-none-match", "if-modified-since"]) { delete res.req.headers[header]; } // NEVER A 304 OR 412
	return res.sendFile(path.join(BUILD_DIR, page), NOT_CACHED);
}


module.exports = { homePage, playPage, gamePage, replayPage, analysisPage, puzzlesPage, watchPage, livePage, friendsPage, experimentalPage, settingsPage, loginPage, signupPage, privacyPage, termsPage, licensesPage, unsubscribePage, sendPage, toSignIn, signedInPage };
