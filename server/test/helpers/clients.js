/*
 *  clients.js  --  chess server tests
 *	Test Clients
 *  What a browser sends the test server: API calls, raw requests, page loads and Socket.IO tabs, signed in or as a guest
 *
 */

const fakeDynamo = require("../../../data-service/test/helpers/fakeDynamo.js");
const keys = require("../../../data-service/test/helpers/keys.js"); // THE TEST RUN'S SESSION KEYS
const config = require("../../config");
const { io: connect } = require("socket.io-client");
const { realFetch } = require("./standIn/respond.js");

const guestCookies = new Map(); // GUEST BROWSER NAME -> ITS guest_game COOKIE, LIKE A BROWSER KEEPS IT
const sockets = []; // listen()'S CLIENTS, CLOSED BY reset()
let baseUrl;

/**
 * @description Where the clients send their requests, set by start()
 */
const useServer = (url) => { baseUrl = url; };

/**
 * @description Closes every tab & forgets the guests' cookies
 */
function reset() {
	guestCookies.clear();
	sockets.splice(0).forEach((socket) => socket.disconnect());
}

/**
 * @description Our own page's origin, what a browser sends as Origin (middleware/csrf.js)
 */
const ourOrigin = () => new URL(config.clientUrl).origin;

/**
 * @description The access cookie a signed in player's browser sends (signed like the data service signs it, utils/tokens.js)
 */
function sessionCookie(user) {
	fakeDynamo.signIn(user.user_id.split("auth0|")[1]); // SIGNED IN: THEIR ROW HAS THE TOKEN'S SESSION ID
	return `access_token=${keys.sessionToken(user)}`;
}

/**
 * @description Calls the API like the client does
 * @param  {[string]} method ["GET", "POST", "PUT"]
 * @param  {[string]} path [e.g. "/api/chess/levels"]
 * @param  {[object]} options [{ as: a player (left out = guest), guest: which guest browser (left out = "guest", each keeps its own guest_game cookie),
 * body, cookie: a raw Cookie header (no guest cookie), ip: the player's address (X-Forwarded-For, like nginx sends) }]
 * @return {[object]} response [{ http: the HTTP status, retry_after: the Retry-After header, ...the JSON body }]
 */
async function call(method, path, options = {}) {
	const headers = { "Content-Type": "application/json", Origin: ourOrigin() }; // A BROWSER SENDS ITS PAGE'S ORIGIN (middleware/csrf.js)
	const guest = options.as || options.cookie ? null : options.guest || "guest";
	if (options.as) { headers.Cookie = sessionCookie(options.as.user); }
	if (options.cookie) { headers.Cookie = options.cookie; }
	if (guest && guestCookies.has(guest)) { headers.Cookie = guestCookies.get(guest); }
	if (options.ip) { headers["X-Forwarded-For"] = options.ip; }
	const res = await realFetch(`${baseUrl}${path}`, { method, headers, body: options.body ? JSON.stringify(options.body) : undefined });
	const guestCookie = res.headers.getSetCookie().find((cookie) => cookie.startsWith("guest_game="));
	if (guest && guestCookie) { guestCookies.set(guest, guestCookie.split(";")[0]); }
	return { http: res.status, retry_after: res.headers.get("retry-after"), ...(await res.json()) };
}

/**
 * @description call() without the Retry-After header: { http, ...the JSON body }
 */
async function callBody(...args) {
	const { retry_after, ...body } = await call(...args);
	return body;
}

/**
 * @description Sends a request with exactly the cookies given, without following a redirect (the login & session routes)
 * @param  {[string]} method ["GET" or "POST"]
 * @param  {[string]} path [e.g. "/api/auth/refresh"]
 * @param  {[object]} cookies [{ name: value }, sent as the Cookie header]
 * @param  {[object]} options [{ headers: instead of our own page's Origin, body: a raw body string }]
 * @return {[object]} response [{ http, headers, location, retry_after, cookies: { name: value } set by the response ("" = cleared), body: the JSON body or null }]
 */
async function send(method, path, cookies = {}, options = {}) {
	const Cookie = Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join("; ");
	const headers = { ...(Cookie ? { Cookie } : {}), ...(options.headers || { Origin: ourOrigin() }) };
	const res = await realFetch(`${baseUrl}${path}`, { method, headers, body: options.body, redirect: "manual" });
	const set = {};
	for (const cookie of res.headers.getSetCookie()) {
		const [pair] = cookie.split(";");
		set[pair.slice(0, pair.indexOf("="))] = decodeURIComponent(pair.slice(pair.indexOf("=") + 1));
	}
	const text = await res.text();
	return { http: res.status, headers: res.headers, location: res.headers.get("location"), retry_after: res.headers.get("retry-after"), cookies: set, body: text.startsWith("{") ? JSON.parse(text) : null };
}

/**
 * @description Logs a player in with their password like the login page does, the cookies have the refresh_token
 */
const logIn = (who) => send("POST", "/api/auth/login", {}, { headers: { "Content-Type": "application/json", Origin: ourOrigin() }, body: JSON.stringify({ email: who.email, password: who.password }) });

/**
 * @description Opens a page like a browser, without following a redirect
 * @param  {[string]} path [e.g. "/"]
 * @param  {[object]} options [{ as: a player (left out = guest) }]
 * @return {[object]} response [{ http: the HTTP status, location: where a redirect goes (null when it sent the page), headers: the response headers }]
 */
async function page(path, options = {}) {
	const headers = options.as ? { Cookie: sessionCookie(options.as.user) } : {};
	const res = await realFetch(`${baseUrl}${path}`, { headers, redirect: "manual" });
	await res.arrayBuffer(); // THE BODY ISN'T NEEDED
	return { http: res.status, location: res.headers.get("location"), headers: res.headers };
}

/**
 * @description A player's tab: a Socket.IO client signed in as them, recording every event it gets
 * @param  {[object]} who [a player]
 * @param  {[string]} gameId [a game to join (its room's events), left out = only Home's]
 * @param  {[object]} options [{ cookie: a raw Cookie header instead of their access cookie, headers: more handshake headers (Origin) }]
 * @return {[object]} tab [{ events: [{ event, data }], heard(event): resolves with the event's data once it's got,
 * closed: resolves with the disconnect reason, join(gameId): join-game's answer, watch(gameId): watch-game's answer, chat(gameId, text): chat's answer,
 * emit(event, ...args): sends without waiting for an answer }]
 */
async function listen(who, gameId, options = {}) {
	const Cookie = options.cookie || sessionCookie(who.user);
	const socket = connect(baseUrl, { transports: ["websocket"], extraHeaders: { Cookie, ...(options.headers || {}) }, reconnection: false });
	sockets.push(socket);
	const events = [];
	const waiting = [];
	const closed = new Promise((resolve) => socket.once("disconnect", resolve));
	socket.onAny((event, data) => {
		events.push({ event, data });
		waiting.filter((wait) => wait.event == event).forEach((wait) => { waiting.splice(waiting.indexOf(wait), 1); wait.resolve(data); });
	});
	await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("connect_error", reject); });
	const join = (id) => socket.emitWithAck("join-game", id);
	if (gameId) { await join(gameId); }
	const heard = (event) => {
		const got = events.find((seen) => seen.event == event);
		return got ? Promise.resolve(got.data) : new Promise((resolve) => waiting.push({ event, resolve }));
	};
	const watch = (id) => socket.emitWithAck("watch-game", id);
	const chat = (id, text) => socket.timeout(2000).emitWithAck("chat", id, text); // NO ANSWER IN 2 SECONDS REJECTS
	return { events, heard, closed, join, watch, chat, emit: (...args) => socket.emit(...args), disconnect: () => socket.disconnect() };
}

module.exports = { useServer, reset, ourOrigin, call, callBody, send, logIn, page, listen };
