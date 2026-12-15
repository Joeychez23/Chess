/*
 *  auth0.js  --  chess server
 *	Auth0 Requests
 *  Everything that talks to Auth0 lives here. getAuth0User() replaces the
 *  user lambda (chess-validation/lambdas/functions/user), so that lambda can be removed.
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../config");
const { serviceDown } = require("../errors.js");

const AUTH0_URL = `https://${config.auth0Domain}`;

const timeouts = { request: 5000 }; // AN AUTH0 THAT TAKES LONGER IS TREATED AS DOWN (#365)

let managementToken = null; // CACHED MANAGEMENT API TOKEN, REUSED UNTIL IT EXPIRES
let managementTokenExpires = 0;

/* ---------------------------------------------------------------- */
// Call
/* ---------------------------------------------------------------- */
/**
 * @description One call to Auth0, with a timeout that also covers reading the answer. Never retried: a password login tried twice counts twice against
 * Auth0's brute-force limits. A timeout is a DataServiceDown like the data service's: 503 "Try again in a moment"
 * @param  {[string]} name [which call, for the log. Not the path: two calls share /oauth/token & the user search's has the email in it]
 * @param  {[string]} path [e.g. "/oauth/token"]
 * @param  {[object]} options [fetch options]
 * @return {[object]} answer [{ ok, status, body: the JSON answer, null when it isn't JSON }]
 */
async function auth0Fetch(name, path, options) {
	try {
		const response = await fetch(`${AUTH0_URL}${path}`, { ...options, signal: AbortSignal.timeout(timeouts.request) });
		const body = await response.json().catch((err) => {
			if (err.name == "TimeoutError") { throw err; }
			return null; // A GATEWAY'S ERROR PAGE: THE CALLER STILL SEES THE STATUS
		});
		return { ok: response.ok, status: response.status, body };
	} catch (err) {
		if (err.name == "TimeoutError") { throw auth0Down(name); }
		throw err;
	}
}

/**
 * @description The error a call throws when Auth0 doesn't answer in time, named like the data service's so it's answered the same way
 * @param  {[string]} name [which call]
 */
function auth0Down(name) {
	return serviceDown(`Auth0: ${name}: no answer in ${timeouts.request / 1000} seconds`);
}

/**
 * @description A JSON POST to Auth0 (login, signup, password reset, management token)
 * @param  {[string]} name [which call, as auth0Fetch]
 * @param  {[string]} path [e.g. "/oauth/token"]
 * @param  {[object]} body [sent as JSON]
 * @param  {[object]} headers [more headers]
 * @return {[object]} answer [as auth0Fetch]
 */
function postJson(name, path, body, headers = {}) {
	return auth0Fetch(name, path, {
		method: "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: JSON.stringify(body)
	});
}

/**
 * @description A Management API call with the cached token, throws "Auth0 <name> failed: <status>" when Auth0 refuses
 * @param  {[string]} name [which call, as auth0Fetch, & the error's text]
 * @param  {[string]} method ["GET", "DELETE"]
 * @param  {[string]} path [under /api/v2]
 * @return {[object]} answer [as auth0Fetch, always ok]
 */
async function managementCall(name, method, path) {
	const clientToken = await getManagementToken();
	const response = await auth0Fetch(name, path, { method, headers: { authorization: `Bearer ${clientToken}` } });
	if (!response.ok) { throw new Error(`Auth0 ${name} failed: ${response.status}`); }
	return response;
}

/* ---------------------------------------------------------------- */
// Password Login
/* ---------------------------------------------------------------- */
/**
 * @description Trades an email & password for Auth0 tokens on our connection (password-realm grant, needs the client secret).
 * auth0-forwarded-for is the player's address, so Auth0's brute-force protection blocks them, not our server
 * @param  {[string]} email [player email]
 * @param  {[string]} password [player password, never logged]
 * @param  {[string]} ip [req.ip, the player's address]
 * @return {[object]} tokens [access_token, id_token, expires_in], throws with err.auth0Error (invalid_grant, too_many_attempts...) when refused
 */
async function passwordLogin(email, password, ip) {
	const tokenResponse = await postJson("password login", "/oauth/token", {
		grant_type: "http://auth0.com/oauth/grant-type/password-realm",
		realm: config.auth0Connection,
		scope: "openid profile email",
		username: email,
		password,
		client_id: config.auth0ClientId,
		client_secret: config.auth0ClientSecret
	}, { "auth0-forwarded-for": ip });

	const tokenData = tokenResponse.body;
	if (!tokenResponse.ok) {
		const err = new Error(`Auth0 password login failed: ${tokenData?.error_description || tokenData?.error || tokenResponse.status}`);
		err.auth0Error = tokenData?.error;
		throw err;
	}
	return tokenData;
}

/* ---------------------------------------------------------------- */
// Signup
/* ---------------------------------------------------------------- */
/**
 * @description Creates a player on our connection. Auth0 sends its verification email itself
 * @param  {[string]} email [player email]
 * @param  {[string]} password [player password, never logged]
 * @param  {[object]} userMetadata [{ screenname, first_name, last_name }, strings under 500 characters]
 * @return {[object]} user [Auth0's new user], throws with err.auth0Error (invalid_signup, invalid_password...) & err.auth0Message when refused
 */
async function signup(email, password, userMetadata) {
	const signupResponse = await postJson("signup", "/dbconnections/signup", { client_id: config.auth0ClientId, connection: config.auth0Connection, email, password, user_metadata: userMetadata });

	const signupData = signupResponse.body;
	if (!signupResponse.ok) {
		const err = new Error(`Auth0 signup failed: ${signupData?.code || signupResponse.status}`);
		err.auth0Error = signupData?.code;
		err.auth0Message = signupData?.message; // description IS AN OBJECT ON A WEAK PASSWORD, message IS ALWAYS THE TEXT
		throw err;
	}
	return signupData;
}

/* ---------------------------------------------------------------- */
// Password Reset
/* ---------------------------------------------------------------- */
/**
 * @description Asks Auth0 to email a reset link to a player on our connection. Auth0 answers the same for an email with no account
 * @param  {[string]} email [player email]
 * @return {[undefined]} throws when Auth0 refuses (its answer is plain text, so only the status is used)
 */
async function requestPasswordReset(email) {
	const resetResponse = await postJson("password reset", "/dbconnections/change_password", { client_id: config.auth0ClientId, email, connection: config.auth0Connection });
	if (!resetResponse.ok) { throw new Error(`Auth0 password reset failed: ${resetResponse.status}`); }
}

/* ---------------------------------------------------------------- */
// Management API Token
/* ---------------------------------------------------------------- */
/**
 * @description Gets a Management API token, only asking Auth0 for a new one when the cached one is about to expire
 * @return {[string]} managementToken [bearer token for /api/v2]
 */
async function getManagementToken() {
	if (managementToken && Date.now() < managementTokenExpires) { return managementToken; } // CACHED TOKEN IS STILL GOOD

	const clientTokenResponse = await postJson("management token", "/oauth/token", {
		grant_type: "client_credentials",
		client_id: config.auth0ClientId,
		client_secret: config.auth0ClientSecret,
		audience: `${AUTH0_URL}/api/v2/`
	});

	const clientTokenData = clientTokenResponse.body;
	if (!clientTokenResponse.ok) { throw new Error(`Auth0 management token failed: ${clientTokenData?.error_description || clientTokenData?.error || clientTokenResponse.status}`); }

	managementToken = clientTokenData.access_token;
	managementTokenExpires = Date.now() + ((clientTokenData.expires_in - 60) * 1000); // RENEW A MINUTE EARLY
	return managementToken;
}

/* ---------------------------------------------------------------- */
// Get Auth0 User (was the user lambda)
/* ---------------------------------------------------------------- */
/**
 * @description Finds the Auth0 user for an email on our connection
 * @param  {[string]} email [user email]
 * @return {[object]} user [full Auth0 user (user_id, email, user_metadata...) or null if not found]
 */
async function getAuth0User(email) {
	if (!email) { return null; }

	const userSearchResponse = await managementCall("user search", "GET", `/api/v2/users-by-email?email=${encodeURIComponent(email)}`); // EXACT EMAIL MATCH

	const userResponse = userSearchResponse.body;
	if (!Array.isArray(userResponse)) { throw new Error("Auth0 user search failed: the answer wasn't a list"); } // A 200 that isn't JSON reads as null
	for (let i = 0; i < userResponse.length; i++) { // SAME EMAIL CAN EXIST ON OTHER CONNECTIONS (GOOGLE ETC), ONLY USE OURS
		if (userResponse[i].identities?.[0]?.connection == config.auth0Connection) { return userResponse[i]; }
	}
	return null;
}

/* ---------------------------------------------------------------- */
// Delete Auth0 User
/* ---------------------------------------------------------------- */
/**
 * @description Deletes a player's Auth0 login (Management API, needs delete:users). Auth0 answers 204 for a user that's already gone, so a retry is safe
 * @param  {[string]} userId [full Auth0 user id, with the "auth0|"]
 * @return {[undefined]} throws when Auth0 refuses
 */
async function deleteAuth0User(userId) {
	await managementCall("user delete", "DELETE", `/api/v2/users/${encodeURIComponent(userId)}`);
}

/* ---------------------------------------------------------------- */
// Get Auth0 Email (notifications)
/* ---------------------------------------------------------------- */
/**
 * @description A player's email, read from Auth0 at send time so the game never stores it. Never throws: a notification can't fail a request
 * @param  {[string]} playerId [player id, without the "auth0|"]
 * @return {[string]} email [the address when Auth0 says it's verified, else null (not found, unverified, refused, timed out)]
 */
async function getAuth0Email(playerId) {
	if (typeof playerId !== "string" || !playerId) { return null; }
	try {
		const response = await managementCall("user email", "GET", `/api/v2/users/${encodeURIComponent(`auth0|${playerId}`)}?fields=email,email_verified&include_fields=true`);
		const { email, email_verified } = response.body || {};
		return (email_verified === true && typeof email === "string" && email) ? email : null;
	} catch (err) {
		console.error(err.message); // NEVER THE ADDRESS: THESE MESSAGES NAME THE CALL & STATUS ONLY
		return null;
	}
}


module.exports = { timeouts, passwordLogin, signup, requestPasswordReset, getAuth0User, deleteAuth0User, getAuth0Email };
