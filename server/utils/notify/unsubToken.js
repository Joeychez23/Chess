/*
 *  unsubToken.js  --  chess server
 *	Unsubscribe Tokens
 *  base64url(playerId) + "." + base64url(HMAC-SHA256(NOTIFY_SECRET, playerId)). It doesn't expire; it only turns email off.
 *  The secret is read at each call, so with NOTIFY_SECRET unset no token is made and none reads back.
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const crypto = require("crypto");
const config = require("../../config");

const sign = (playerId) => crypto.createHmac("sha256", config.notifySecret).update(playerId).digest("base64url");

/* ---------------------------------------------------------------- */
// Make & Read
/* ---------------------------------------------------------------- */
/**
 * @description The unsubscribe token for a player
 * @param  {[string]} playerId [player id, without "auth0|"]
 * @return {[string]} token [or null with no secret or no player id]
 */
function makeUnsubToken(playerId) {
	if (!config.notifySecret || typeof playerId !== "string" || !playerId) { return null; }
	return `${Buffer.from(playerId).toString("base64url")}.${sign(playerId)}`;
}

/**
 * @description The player a token was made for
 * @param  {[string]} token [from the link or the one-click POST, untrusted]
 * @return {[string]} playerId [or null for anything the server's secret didn't sign]
 */
function readUnsubToken(token) {
	if (!config.notifySecret || typeof token !== "string") { return null; }
	const parts = token.split(".");
	if (parts.length !== 2 || !parts[0] || !parts[1]) { return null; }

	const playerId = Buffer.from(parts[0], "base64url").toString();
	if (!playerId || Buffer.from(playerId).toString("base64url") !== parts[0]) { return null; } // ONE SPELLING PER ID: NO LOOSE BASE64

	const given = Buffer.from(parts[1]);
	const expected = Buffer.from(sign(playerId));
	if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) { return null; }
	return playerId;
}


module.exports = { makeUnsubToken, readUnsubToken };
