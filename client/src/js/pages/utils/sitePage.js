/*
 *  sitePage.js  --  chess frontend
 *	Signed-In Page Session
 *	The session part of every signed-in page's start: ask who is signed in as the page loads, then, once that's known, send a session
 *	that ended since the server sent the page to sign in, or fill the bar's Profile link. Each page keeps its own language, menu & listeners
 *
 */

const { InternalAuth } = require("../../auth/index.js");
const { fillSiteBar } = require("./siteBarSession.js"); // THE BAR'S PROFILE LINK, ONCE THE SESSION IS KNOWN

/**
 * @description Starts checking the session now instead of after the page loads
 * @return {[object]} session [{ auth (the page's InternalAuth), sessionCheck (its getUser() promise) }]
 */
function startSession() {
	const auth = new InternalAuth;
	return { auth, sessionCheck: auth.getUser() };
}

/**
 * @description Once the session is known: without a player (the server only sends these pages to signed in players, so the session
 * ended since) the browser goes to sign in & comes back to returnTo; with one, the bar's Profile link goes to their profile
 * @param  {[object]} sessionUser [what sessionCheck resolved to, null for a guest]
 * @param  {[object]} auth [the page's InternalAuth]
 * @param  {[string]} returnTo [the page's path to come back to, undefined for Home]
 * @return {[boolean]} signedIn [false when it's gone to sign in: the page stops there]
 */
function signedIn(sessionUser, auth, returnTo) {
	if (!sessionUser) { auth.login(returnTo); return false; }
	fillSiteBar(sessionUser);
	return true;
}

/**
 * @description The player's id as the chess routes take it
 * @param  {[object]} sessionUser [a signed in player]
 * @return {[string]} playerId [their auth0 user id without "auth0|"]
 */
function playerIdOf(sessionUser) {
	return sessionUser.userId.split("auth0|")[1];
}

module.exports = { startSession, signedIn, playerIdOf };
