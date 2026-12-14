/*
 *  dataClient.call.js  --  chess server
 *	Data Service Client: the call itself (part of dataClient.js, which every other file requires)
 *  Every read and write of the games and players goes through the data service (data-service/, the only code with
 *  DynamoDB access). Each call is signed (utils/signature.js) and says who it is for: the signed in player's access
 *  token, or a guest's guest_game cookie, taken from the request being answered (playerContext). The data service checks
 *  all of it again and refuses what that player can't do.
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { AsyncLocalStorage } = require("node:async_hooks");
const config = require("./config");
const { signedHeaders } = require("./utils/signature.js");
const { readSessionUser, readGuestCookie, accessToken, guestToken, accessRequest } = require("./middleware/auth.js");
const { serviceDown, sessionExpired, isDown, isSessionExpired } = require("./errors.js");

// How long each method waits for an answer, in milliseconds. A data service that takes longer is treated as down
// (503 "Try again in a moment"). Writes wait longer: a closing move, an accept or a rematch is many DynamoDB calls, and
// throttling backoff can slow them down. Exported as an object the tests shorten while they run.
const timeouts = { GET: 3000, POST: 10000, PUT: 10000 };
const DELETE_ACCOUNT_WAIT = 30000; // ms: DELETE MY ACCOUNT SCANS chess_db, user_db & report_db & ERASES EACH GAME, SO IT WAITS LONGER THAN OTHER WRITES

// The 401s from data-service/middleware/signature.js. These mean the two services are set up wrong;
// any other 401 is an answer about the player or their session.
const SIGNATURE_REFUSALS = ["Unsigned request", "Bad signature headers", "Bad signature", "Request too old", "Replayed request"];

// The 401s from data-service/middleware/player.js. For a request that came in signed in, they mean its access token
// ran out or its session was ended.
const PLAYER_REFUSALS = ["No player", "Bad player token", "Session ended"];

// { headers, signedIn }: who the calls are made for. Decided once per request (or socket handshake).
const context = new AsyncLocalStorage();

/* ---------------------------------------------------------------- */
// Player Context
/* ---------------------------------------------------------------- */
/**
 * @description Express middleware: the rest of the request runs inside its own context, so every call below knows
 * whose request it is
 */
function playerContext(req, res, next) {
	context.run(requestContext(req), next);
}

/**
 * @description Runs fn for a request that didn't come through express (a socket's handshake has the same cookies)
 * @param  {[object]} req [socket.request]
 * @param  {[function]} fn [async () => ...]
 */
function withRequest(req, fn) {
	return context.run(requestContext(req), fn);
}

/**
 * @description Runs fn as the player this access token is for, from a request that came signed out (a signup claims its username before the cookies are set)
 * @param  {[string]} token [the new session's access token]
 * @param  {[function]} fn [async () => ...]
 */
function withAccessToken(token, fn) {
	return withRequest(accessRequest(token), fn);
}

/**
 * @description The request's context: who its calls are for, and whether it came signed in (an access cookie, good or not)
 */
function requestContext(req) {
	return { headers: playerHeaders(req), signedIn: !!accessToken(req) };
}

/**
 * @description Who the request's calls are for: the access token while it is still good (the data service checks it
 * again), otherwise the guest cookie. Decided once when the request starts, so a token that runs out mid-request (while
 * waiting on the engine) isn't swapped for nobody halfway through.
 * @param  {[object]} req [express request or socket.request]
 * @return {[object]} headers [{ "X-Player-Token" } | { "X-Guest-Game" } | {} for nobody]
 */
function playerHeaders(req) {
	if (accessToken(req) && readSessionUser(req)) {
		return { "X-Player-Token": accessToken(req) };
	}
	// Only sent to /api/chess. A guest cookie from before guest cookies were signed fails this check, and that guest
	// gets a new game.
	if (guestToken(req) && readGuestCookie(req)) {
		return { "X-Guest-Game": guestToken(req) };
	}
	return {};
}

/* ---------------------------------------------------------------- */
// Call
/* ---------------------------------------------------------------- */
/**
 * @description One signed call to the data service. Answers keep the shapes of data-service/db/
 * ({ status, game_data | user_data, message }) under the same HTTP status; a refusal is { status: 400 | 401 | 403 | 404 | 409, message },
 * and a 500 it answered itself (a save that lost every try) is an answer too
 * @param  {[string]} method ["GET", "POST" or "PUT"]
 * @param  {[string]} path [e.g. "/games/<id>/move", ids already encoded]
 * @param  {[object]} body [sent as JSON, left out = none]
 * @param  {[number]} wait [ms to wait for the answer, left out = timeouts[method]]
 * @return {[object]} answer [the data service's JSON]
 */
async function call(method, path, body, wait = timeouts[method]) {
	const text = body === undefined ? "" : JSON.stringify(body);
	const store = context.getStore();
	const headers = { ...store?.headers, ...signedHeaders(config.dataServiceSecret, method, path, text) };
	if (text) {
		headers["Content-Type"] = "application/json";
	}

	let res;
	let answer;
	try {
		res = await fetch(`${config.dataServiceUrl}${path}`, {
			method,
			headers,
			body: text || undefined,
			signal: AbortSignal.timeout(wait),
		});
		answer = await res.json();
	} catch (err) {
		const timedOut = err.name == "TimeoutError";
		const failed = down(`${method} ${path}: ${timedOut ? `no answer in ${wait / 1000} seconds` : err.message}`);
		// A write that got no answer may still have saved: ifSaved checks
		failed.unanswered = timedOut && method != "GET";
		throw failed;
	}

	// Down: a 502-504 in front of it, its tables check (503), or its error handler's 500 (crashed)
	if (res.status > 500 || (res.status == 500 && answer?.crashed)) {
		throw down(`${method} ${path}: ${res.status} ${answer?.message}`);
	}
	if (res.status == 401 && SIGNATURE_REFUSALS.includes(answer?.message)) {
		throw down(`${method} ${path}: refused the signature (${answer?.message}), check DATA_SERVICE_SECRET`);
	}
	// The player's token ran out, mid-request or since a socket's handshake. The session routes answer these
	// refusals themselves.
	if (res.status == 401 && store?.signedIn && PLAYER_REFUSALS.includes(answer?.message) && !path.startsWith("/session/")) {
		throw sessionExpired();
	}
	// A read closed a game on time: both players are told here, for every route & every caller (#565)
	for (const gameData of closedOnTime(answer)) { require("./socket.js").tellTimeout(gameData); } // REQUIRED HERE: socket.js IS LOADED AFTER THE DATA CLIENT
	return answer;
}

/**
 * @description The games an answer says its read closed on time: a refused (or non-game) answer's closed_game, an answered read's
 * game_data, a game list's timed_out_games. closed_game comes first, so an answer carrying it & game_data is told once
 * @param  {[object]} answer [the data service's JSON]
 * @return {[array]} games [closed game items, empty when none]
 */
function closedOnTime(answer) {
	if (answer?.closed_game) { return [answer.closed_game]; }
	if (answer?.timed_out && answer.game_data) { return [answer.game_data]; }
	return answer?.user_data?.timed_out_games || [];
}

/**
 * @description The error a call throws when the data service can't answer: dataServiceDown answers it with 503
 * "Try again in a moment". A call whose player's access token ran out mid-request throws sessionExpired (errors.js), which
 * dataServiceDown answers with 401 "SESSION EXPIRED", so the client renews the session and tries again instead of being told
 * they're not in the game.
 */
function down(reason) {
	return serviceDown(`Data service: ${reason}`);
}

/**
 * @description A call that is the server's own, about a player who isn't the requester or for no player at all (a timer, a match, a cache).
 * context.exit drops the requester's token, so it's never sent along & its running out can't fail the call
 * @param  {[string]} method ["GET", "POST" or "PUT"]
 * @param  {[string]} path [ids already encoded]
 * @param  {[object]} body [left out = none]
 * @return {[object]} answer [the data service's JSON]
 */
function serverCall(method, path, body) {
	return context.exit(() => call(method, path, body));
}

/**
 * @description A write whose answer timed out may still have saved. check (a consistent re-read) says what was saved,
 * so the player gets it and the other player is told, instead of a 503 for an action that went through.
 * @param  {[function]} write [async () => the write's answer]
 * @param  {[function]} check [async () => the answer to use when the write saved, null when it didn't]
 * @return {[object]} answer [the write's answer, or check's]
 */
async function ifSaved(write, check) {
	try {
		return await write();
	} catch (err) {
		if (!err.unanswered) {
			throw err;
		}
		const saved = await check();
		// Not saved (yet): the 503 stands and the player tries again
		if (!saved) {
			throw err;
		}
		console.error(`${err.message}, it saved`);
		return saved;
	}
}

/**
 * @description Express error middleware: a call that couldn't reach the data service answers 503, and a session that
 * ran out mid-request answers 401 "SESSION EXPIRED". A write that timed out was re-read first (ifSaved), so a 503 means
 * it wasn't seen saved.
 */
function dataServiceDown(err, req, res, next) {
	if (isSessionExpired(err) && !res.headersSent) {
		return res.status(401).json({ status: 401, message: "SESSION EXPIRED" });
	}
	if (!isDown(err)) {
		return next(err);
	}
	console.error(err.message);
	if (res.headersSent) {
		return next(err);
	}
	return res.status(503).json({ status: 503, message: "Try again in a moment" });
}


module.exports = { timeouts, DELETE_ACCOUNT_WAIT, playerContext, withRequest, withAccessToken, call, serverCall, down, ifSaved, dataServiceDown };
