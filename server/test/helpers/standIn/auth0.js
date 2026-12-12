/*
 *  auth0.js  --  chess server tests
 *	Stand-in Auth0 Tenant
 *  Answers auth0.test: password logins & Management API tokens, signups, password resets, users by email and user deletes,
 *  from the players the tests made, and records what the server asked
 *
 */

const keys = require("../../../../data-service/test/helpers/keys.js"); // THE TEST RUN'S SESSION KEYS & THE STAND-IN AUTH0 KEY
const { json, noAnswer } = require("./respond.js");

const users = new Map(); // EMAIL -> AUTH0 USER, WHAT getAuth0User FINDS
const passwords = new Map(); // EMAIL -> PASSWORD, ONLY THE PASSWORD GRANT USES THIS
const loginRequests = []; // PASSWORD-REALM REQUESTS (HEADERS + BODY)
const signupRequests = []; // /dbconnections/signup BODIES
const resetRequests = []; // /dbconnections/change_password BODIES
const blocks = []; // QUEUED AUTH0 TOO_MANY_ATTEMPTS ANSWERS
const stalls = []; // AUTH0 CALLS WHOSE NEXT ANSWER NEVER ARRIVES: { path, grant } (auth0WillStall)
const idTokens = []; // QUEUED id_token MAKERS FOR THE NEXT LOGINS (auth0WillSign), A REAL ONE WHEN IT'S EMPTY
let refusesDeletes = false; // A MANAGEMENT TOKEN WITHOUT delete:users

const PASSWORD_GRANT = "http://auth0.com/oauth/grant-type/password-realm";
const WRONG_PASSWORD = { body: { error: "invalid_grant", error_description: "Wrong email or password." }, status: 403 };
const USERS_PATH = "/api/v2/users/";

/**
 * @description Auth0's answers by path: { body, status } for JSON, or a Response
 */
const routes = {
	"/oauth/token": (options) => token(JSON.parse(options.body), options),
	"/dbconnections/signup": (options) => signup(JSON.parse(options.body)),
	"/dbconnections/change_password": (options) => {
		const body = JSON.parse(options.body);
		resetRequests.push(body);
		if (body.email == "refused@test") { return new Response("Too many requests", { status: 429 }); }
		return new Response("We've just sent you an email to reset your password.", { status: 200 }); // PLAIN TEXT, FOR ANY EMAIL, LIKE AUTH0'S
	},
	"/api/v2/users-by-email": (options, searchParams) => {
		const user = users.get(searchParams.get("email"));
		return { body: user ? [user] : [], status: 200 };
	},
};

/**
 * @description Answers an auth0.test request, undefined for any other host
 */
function handle(url, options) {
	const { hostname, pathname, searchParams } = new URL(url);
	if (hostname != "auth0.test") { return undefined; }
	const grant = pathname == "/oauth/token" ? JSON.parse(options.body).grant_type : undefined;
	const stalled = stalls.findIndex((stall) => stall.path == pathname && stall.grant == grant);
	if (stalled != -1) {
		stalls.splice(stalled, 1);
		return noAnswer(options); // NO ANSWER COMES, THE CALLER TIMES OUT
	}
	const route = pathname.startsWith(USERS_PATH) && options.method == "DELETE" ? deleteUser : routes[pathname];
	if (!route) { return undefined; } // NOT ONE OF AUTH0'S PATHS HERE: IT GOES OUT AS NORMAL
	const result = route(options, searchParams, pathname);
	return result instanceof Response ? result : json(result.body, result.status);
}

/**
 * @description Auth0's /oauth/token: a Management API token, or a password login (password-realm) checked against the player's password
 * @param  {[object]} body [{ grant_type, realm, username, password }]
 * @param  {[object]} options [the fetch options, a password login's headers are kept for auth0Logins()]
 * @return {[object]} response [{ body, status }]
 */
function token(body, options) {
	if (body.grant_type == PASSWORD_GRANT) {
		loginRequests.push({ headers: options.headers, body });
		if (body.realm != process.env.AUTH0_CONNECTION) { return WRONG_PASSWORD; }
		if (blocks.shift()) { return { body: { error: "too_many_attempts" }, status: 429 }; }
		if (!users.has(body.username) || passwords.get(body.username) != body.password) { return WRONG_PASSWORD; }
		const user = users.get(body.username);
		return { body: { access_token: "auth0-access-token", id_token: (idTokens.shift() || keys.idToken)({ sub: user.user_id, email: user.email, email_verified: user.email_verified }), expires_in: 86400 }, status: 200 };
	}
	return { body: { access_token: "management-token", expires_in: 86400 }, status: 200 };
}

/**
 * @description Auth0's /dbconnections/signup: makes an unverified user, unless the email is taken or the password is "weak"
 * @param  {[object]} body [{ client_id, connection, email, password, user_metadata }]
 * @return {[object]} response [{ body, status }]
 */
function signup(body) {
	signupRequests.push(body);
	if (users.has(body.email)) { return { body: { code: "invalid_signup", description: "Invalid sign up" }, status: 400 }; }
	if (body.password == "weak") { return { body: { name: "PasswordStrengthError", code: "invalid_password", message: "Password is too weak", description: { rules: [] } }, status: 400 }; }
	const user = { user_id: `auth0|${body.email.split("@")[0]}`, email: body.email, email_verified: false, user_metadata: body.user_metadata, identities: [{ connection: body.connection }] };
	users.set(body.email, user);
	passwords.set(body.email, body.password);
	return { body: { _id: body.email, email: body.email, email_verified: false }, status: 200 };
}

/**
 * @description Auth0's DELETE /api/v2/users/:id
 */
function deleteUser(options, searchParams, pathname) {
	if (refusesDeletes) { return { body: { error: "Forbidden" }, status: 403 }; }
	const userId = decodeURIComponent(pathname.slice(USERS_PATH.length));
	for (const [email, user] of users) { if (user.user_id == userId) { users.delete(email); } }
	return new Response(null, { status: 204 }); // THE SAME FOR A USER THAT'S ALREADY GONE, LIKE AUTH0'S
}

function reset() {
	users.clear();
	passwords.clear();
	loginRequests.length = 0;
	signupRequests.length = 0;
	resetRequests.length = 0;
	blocks.length = 0;
	stalls.length = 0;
	idTokens.length = 0;
	refusesDeletes = false;
}

/**
 * @description Makes the Auth0 account a player() logs in with
 */
function addUser(user, password) {
	users.set(user.email, { ...user, identities: [{ connection: process.env.AUTH0_CONNECTION }] });
	passwords.set(user.email, password);
}

const auth0WillRefuseDeletes = () => { refusesDeletes = true; };
const hasAuth0User = (who) => users.has(who.email);

/**
 * @description The next password login is blocked by Auth0's brute-force protection (too_many_attempts)
 */
const auth0WillBlock = () => { blocks.push(true); };

/**
 * @description Auth0's next answer to this call never arrives, the caller times out (#365)
 * @param  {[string]} path [Auth0 path, "/oauth/token" or "/api/v2/users-by-email"]
 * @param  {[string]} grant [/oauth/token's grant_type]
 */
const auth0WillStall = (path, grant) => { stalls.push({ path, grant }); };

/**
 * @description The next login's id_token is made by this instead (a forged one)
 * @param  {[function]} make [(claims) => id_token]
 */
const auth0WillSign = (make) => { idTokens.push(make); };

/**
 * @description What Auth0 was asked for: password logins [{ headers, body }], signups [body], password resets [body]
 */
const auth0Logins = () => loginRequests;
const auth0Signups = () => signupRequests;
const auth0Resets = () => resetRequests;

module.exports = { handle, reset, addUser, auth0WillRefuseDeletes, hasAuth0User, auth0WillBlock, auth0WillStall, auth0WillSign, auth0Logins, auth0Signups, auth0Resets };
