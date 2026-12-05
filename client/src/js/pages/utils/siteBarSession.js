/*
 *  siteBarSession.js  --  chess frontend
 *	Site Bar Session
 *	Once a signed-in page knows its player, the bar's Profile link goes to their public profile (/u/:username), marked current there.
 *	Without a username it stays on /settings, where one is picked
 *
 */

export function fillSiteBar(sessionUser, doc = document, path = location.pathname) {
	const link = doc.getElementById("menuProfile");
	const username = sessionUser?.username;
	if (!link || !username) { return; }
	link.href = `/u/${encodeURIComponent(username)}`;
	let decoded = path;
	try { decoded = decodeURIComponent(path); } catch { /* A MALFORMED PATH IS NOBODY'S PROFILE */ }
	if (decoded.replace(/\/+$/, "").toLowerCase() === `/u/${username}`.toLowerCase()) { link.setAttribute("aria-current", "page"); } // USERNAMES ARE CASE-INSENSITIVE ON THE SERVER
}
