/*
 *  csrf.js  --  chess server
 *	CSRF Check
 *	The session cookies are SameSite=Lax, which stops another site's form but not a same-site subdomain's. So every write to the api
 *	has to come from our own page: a POST, PUT, PATCH or DELETE from anywhere else gets 403 before its body is read or its session used.
 *	No token: our pages & the api share one origin, & every browser sends Origin on these methods
 *
 */

const config = require("../config");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const NO_ORIGIN_CHECK = new Set(["/notify/unsubscribe"]); // A MAIL PROVIDER'S ONE-CLICK POST HAS NO ORIGIN: ITS SIGNED TOKEN IS THE PROOF, & IT ONLY TURNS EMAIL OFF (#123)

/**
 * @description A request our own page sent: its Origin is the game's, & Sec-Fetch-Site (when the browser sends it) is same-origin.
 * Another site's link, redirect or form gets false (#297). A socket's handshake (socket.js) may leave Origin out: a same-origin polling
 * GET has none, its Sec-Fetch-Site (when sent) says same-origin
 * @param  {[string]} origin [the Origin header, undefined when not sent]
 * @param  {[string]} site [the Sec-Fetch-Site header, undefined when not sent]
 * @param  {[object]} options [{ originRequired (false = a missing Origin passes on Sec-Fetch-Site alone) }]
 * @return {[boolean]} ours
 */
function fromOurPage(origin, site, { originRequired = true } = {}) {
	if (origin ? origin !== new URL(config.clientUrl).origin : originRequired) { return false; }
	return !site || site === "same-origin";
}

/**
 * @description Refuses a write that didn't come from our own page (403). Reads pass: they change nothing & another site can't see the answer
 */
function requireOurPage(req, res, next) {
	if (SAFE_METHODS.has(req.method) || NO_ORIGIN_CHECK.has(req.path) || fromOurPage(req.get("Origin"), req.get("Sec-Fetch-Site"))) { return next(); }
	return res.status(403).json({ status: 403, message: "Forbidden" });
}

module.exports = { requireOurPage, fromOurPage };
