/*
 *  socket.js  --  chess server
 *	Socket.IO
 *  Friend games get the opponent's move pushed to them instead of asking the server every 2 seconds.
 *  Each game is a room ("game:<game_id>"). moveGame() emits "move" to the room after a move is saved,
 *  then the client loads the new board with GET /api/chess/game/:gameId.
 *  forfeitGame(), an accepted draw & a game closed on time (tellTimeout) emit "game-over", drawGame() & declineDrawGame() emit "draw-offer" and rematchGame() emits "rematch" (the new game id) to the same room.
 *  The room also hears "player-left" when a player's last tab leaves the game & "player-back" when they return (a rematch request's "left the game" note)
 *  Spectators (watch-game, any signed in player on a game that can be watched) are in the game's watch room ("watch:<game_id>"): they hear the same events
 *  without the players' ids & never cause "player-left" or "player-back". Both rooms hear "watchers" (how many players are watching) when one comes or goes.
 *  A tab is in one game's room at a time, as a player or a spectator
 *  Chat (#107): a player's "chat" is cleaned (utils/chatFilter.js), flood limited (utils/chatLimits.js), saved through the data service & sent as "chat"
 *  to the game's room only, the sender's tabs included. Never to the watch room: spectators don't see chat
 *  Every socket is also in its player's room ("player:<player_id>"): Home gets "games" when an invite or friend game changes & "friends" when a friend request or friend changes
 *  The access token is only read in the handshake, so a socket is closed when that token runs out, & every socket of a player
 *  is closed when they log out or delete their data (#298). The client re-ups the session & connects again (client/src/js/socket)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Server } = require("socket.io");
const cookieParser = require("cookie-parser");
const config = require("./config");
const { readSession } = require("./middleware/auth.js");
const { retrieveGame, retrieveWatchGame, sendChat, withRequest, myGames, matchGame } = require("./dataClient.js");
const { cleanChat } = require("./utils/chatFilter.js");
const { createChatLimits } = require("./utils/chatLimits.js");
const { TURN_EMAIL_DELAY } = require("./utils/notify/index.js");
const { LAG_CAP_MS } = require("./utils/games.js");
const { armClock } = require("./utils/clockTimers.js");
const { createQueue } = require("./utils/matchmaking.js");
const { createSeeks } = require("./utils/seeks.js");
const { readRating } = require("./utils/plainItems.js");
const { openGame } = require("./controllers/chess/chess.shapers.js");

const JOIN_LIMIT = { burst: 5, refillMs: 2000 }; // join-game & watch-game READ THE GAME FROM THE DATA SERVICE: 5 AT ONCE, THEN 1 EVERY 2 SECONDS PER SOCKET
const SEEK_TICK = 1000; // THE MATCHMAKING QUEUE IS PAIRED THIS OFTEN (ms)
const MAX_TIMER = 2 ** 31 - 1; // setTimeout'S LONGEST WAIT (ms)
const LAG_EVERY = 10000; // A TIMED GAME'S PLAYER SOCKET IS PINGED THIS OFTEN (ms)
const RTT_TIMEOUT = 2000; // A PING NOT ANSWERED IN THIS LONG KEEPS THE LAST ROUND TRIP (ms)

let io = null;
let chatLimits = createChatLimits(); // PER PLAYER, ACROSS THEIR TABS (ONE SERVER PROCESS)
const SEEN_PRUNE = 100; // OLD lastSeen MARKS DROPPED PER SOCKET CHANGE AT MOST
const seenAt = new Map(); // PLAYER ID -> ms OF THEIR LAST SOCKET CONNECT OR DISCONNECT (lastSeen, A WAITING TURN EMAIL), OLDEST FIRST

/* ---------------------------------------------------------------- */
// Init Socket
/* ---------------------------------------------------------------- */
/**
 * @description Starts Socket.IO on the same http server as express
 * @param  {[object]} server [http server]
 * @return {[object]} io [Socket.IO server]
 */
function initSocket(server) {
	io = new Server(server, { allowRequest: (req, callback) => callback(null, fromOurPage(req)) }); // SAME ORIGIN AS THE GAME, NO CORS NEEDED
	io.engine.use(cookieParser()); // SESSION TOKENS ARE READ FROM COOKIES (socket.request.cookies)

	io.use((socket, next) => { // SIGNED IN USERS ONLY, GUESTS ONLY PLAY THE AI
		const session = readSession(socket.request);
		if (!session) { return next(new Error("NOT SIGNED IN")); }
		socket.data.playerId = session.user.user_id.split("auth0|")[1]; // PLAYER IDS DROP THE "auth0|", SAME AS THE CLIENT
		socket.data.expiresAt = session.expiresAt;
		next();
	});

	const seeks = createSeeks({ // PLAY ONLINE (#86): utils/seeks.js OVER utils/matchmaking.js
		queue: createQueue(),
		myGames: seekerGames,
		forfeitFriend,
		matchGame,
		emitToPlayer,
		emitToSocket: (socketId, event, data) => io.to(socketId).emit(event, data),
		onMatched: (gameData) => { // THE ABORT GETS ITS TIMER, BOTH HOMES REDRAW
			armClock(gameData);
			emitToPlayer(gameData.white_player_id, "games", { game_id: gameData.game_id });
			emitToPlayer(gameData.black_player_id, "games", { game_id: gameData.game_id });
		},
	});
	setInterval(() => void seeks.tick(), SEEK_TICK).unref();

	io.on("connection", (socket) => {
		markSeen(socket.data.playerId);
		const expiry = setTimeout(() => socket.disconnect(true), Math.min(Math.max(socket.data.expiresAt - Date.now(), 0), MAX_TIMER)).unref(); // THE ACCESS TOKEN RAN OUT (unref: AN OPEN SOCKET'S TIMER NEVER KEEPS THE PROCESS UP)
		socket.on("disconnect", () => { clearTimeout(expiry); stopLag(socket); seeks.drop(socket); markSeen(socket.data.playerId); });
		socket.on("disconnecting", () => { // socket.rooms IS STILL FILLED HERE
			for (const room of socket.rooms) {
				announceLeaving(socket, room);
				if (room.startsWith("watch:")) { tellWatchers(socket, room.slice("watch:".length), socket); }
			}
		});
		socket.data.joins = { tokens: JOIN_LIMIT.burst, at: Date.now() };
		socket.join(`player:${socket.data.playerId}`); // HOME'S "games" (emitToPlayer)
		socket.on("join-game", (gameId, ack) => joinGame(socket, gameId, ack));
		socket.on("watch-game", (gameId, ack) => watchGame(socket, gameId, ack));
		socket.on("chat", (gameId, text, ack) => sendChatMessage(socket, gameId, text, ack));
		socket.on("seek", (timeControl, options, ack) => { // READS THE PLAYER'S ROW, SO IT SHARES THE JOIN LIMIT. options: { replace } (LEFT OUT BY AN OLDER CLIENT)
			if (typeof options == "function") { ack = options; options = null; }
			if (takeJoin(socket)) { return typeof ack == "function" && ack({ status: 429 }); }
			seeks.seek(socket, timeControl, ack, options?.replace === true);
		});
		socket.on("cancel-seek", (ack) => seeks.cancel(socket, ack));
	});

	return io;
}

/**
 * @description What a seek needs of its player: their rating & the friend game they have open (as the socket's player, like joinGame)
 * @param  {[object]} socket
 * @return {[object]} mine [{ rating, friendGameId (null when none), friendGame (its item, for forfeitFriend) }]
 * @throws when their row can't be read
 */
async function seekerGames(socket) {
	const response = await withRequest(socket.request, () => myGames());
	if (response?.status != 200) { throw new Error(response?.message || "No answer"); }
	for (const gameData of response.user_data?.timed_out_games || []) { tellTimeout(gameData); }
	return { rating: readRating(response.user_data).rating, friendGameId: response.user_data?.friend_game_id || null, friendGame: openGame(response, false) };
}

/**
 * @description A confirmed seek forfeits the player's open friend game, as a new invite does: the friend wins & their board shows it
 * @param  {[object]} socket
 * @param  {[object]} gameData [the open friend game, seekerGames' friendGame]
 * @return {[boolean]} closed
 */
async function forfeitFriend(socket, gameData) {
	if (!gameData) { return false; }
	const { forfeitOpenGame } = require("./controllers/chess/chess.offers.js"); // REQUIRED HERE: chess.offers.js REQUIRES THIS FILE
	const closed = await withRequest(socket.request, () => forfeitOpenGame(gameData, socket.data.playerId));
	return closed?.status == 200;
}

/**
 * @description Every handshake request (polling & websocket): only our own page can open a socket. A browser sends Origin on the
 * websocket upgrade & on another origin's requests (a same-site subdomain included, which SameSite=Lax lets the cookies through for).
 * A same-origin polling GET has no Origin, its Sec-Fetch-Site (when sent) says same-origin. Clients with neither still need the session cookie
 * @param  {[object]} req [http request]
 * @return {[boolean]} allowed
 */
function fromOurPage(req) {
	const origin = req.headers.origin;
	const site = req.headers["sec-fetch-site"];
	if (origin && origin !== new URL(config.clientUrl).origin) { return false; }
	return !site || site === "same-origin";
}

/**
 * @description Takes one join from the socket's bucket (each join is a data service read)
 * @param  {[object]} socket [player's socket]
 * @return {[number]} retryMs [0 when the join can go ahead]
 */
function takeJoin(socket) {
	const now = Date.now();
	const joins = socket.data.joins;
	joins.tokens = Math.min(JOIN_LIMIT.burst, joins.tokens + (now - joins.at) / JOIN_LIMIT.refillMs);
	joins.at = now;
	if (joins.tokens < 1) { return Math.ceil((1 - joins.tokens) * JOIN_LIMIT.refillMs); }
	joins.tokens -= 1;
	return 0;
}

/* ---------------------------------------------------------------- */
// Join Game
/* ---------------------------------------------------------------- */
/**
 * @description Puts the socket in a game's room, only if the player is in that game
 * @param  {[object]} socket [player's socket]
 * @param  {[string]} gameId [game id]
 * @param  {[function]} ack [answers the client: { status, message, state, winner, reason, watchers }, the result lets a reconnecting client see a forfeit it missed]
 */
async function joinGame(socket, gameId, ack) {
	if (typeof ack != "function") { return; }
	if (typeof gameId != "string" || !gameId) { return ack({ status: 400, message: "Invalid game id" }); }
	const retryMs = takeJoin(socket);
	if (retryMs) { return ack({ status: 429, message: `Too many joins. Try again in ${Math.ceil(retryMs / 1000)} seconds` }); }
	if (Date.now() >= socket.data.expiresAt) { return ack({ status: 401, message: "SESSION EXPIRED" }); } // THE HANDSHAKE'S COOKIES CAN'T READ THE GAME ANY MORE

	try {
		const response = await withRequest(socket.request, () => retrieveGame(gameId)); // AS THE SOCKET'S PLAYER (ITS HANDSHAKE HAS THEIR COOKIES)
		tellReadTimeout(response);
		if (response.game_data) { armClock(response.game_data); } // A TIMED GAME'S FLAG GETS ITS TIMER (utils/clockTimers.js), A DEPLOY LOST THE OLD ONE
		if (response.status == 401 || response.status == 403) { return ack({ status: 403, message: "Player is not in this game" }); }
		if (!response.game_data) { return ack({ status: response.status == 404 ? 500 : response.status, message: response.message }); } // GAME NOT FOUND: THE ACK KEEPS ITS 500, THE CLIENT ONLY CHECKS FOR 200

		const { white_player_id, black_player_id, state, winner, reason } = response.game_data;
		if (socket.data.playerId != white_player_id && socket.data.playerId != black_player_id) {
			return ack({ status: 403, message: "Player is not in this game" });
		}

		const gameRoom = `game:${gameId}`;
		leaveGames(socket, gameRoom);
		if (!isInGameRoom(gameId, socket.data.playerId)) { socket.to(gameRoom).emit("player-back", { game_id: gameId, player_id: socket.data.playerId }); }
		socket.join(gameRoom);
		if (response.game_data.white_ms != null && (state || "OPEN") == "OPEN") { startLag(socket); } // OPEN TIMED GAMES ONLY: THEIR MOVES GET THE ROUND TRIP BACK ON THE CLOCK
		else { stopLag(socket); } // A REJOIN OF A GAME THAT ENDED STOPS ITS PINGS
		return ack({ status: 200, message: `Joined game id: ${gameId}`, state: state || "OPEN", winner: winner || null, reason: reason || null, watchers: countWatchers(gameId) });
	} catch (err) {
		if (err.name == "SessionExpired") { return ack({ status: 401, message: "SESSION EXPIRED" }); }
		if (err.name == "DataServiceDown") { console.error(err.message); return ack({ status: 503, message: "Try again in a moment" }); }
		console.log(err);
		return ack({ status: 500, message: "Join failed" });
	}
}

/* ---------------------------------------------------------------- */
// Watch Game
/* ---------------------------------------------------------------- */
/**
 * @description Puts the socket in a game's watch room, only if the game can be watched (the data service's watchable) & they don't play in it
 * @param  {[object]} socket [player's socket]
 * @param  {[string]} gameId [game id]
 * @param  {[function]} ack [answers the client: { status, message, state, winner, reason, watchers } | 403 can't be watched | 404 | 409 a player of the game]
 */
async function watchGame(socket, gameId, ack) {
	if (typeof ack != "function") { return; }
	if (typeof gameId != "string" || !gameId) { return ack({ status: 400, message: "Invalid game id" }); }
	const retryMs = takeJoin(socket);
	if (retryMs) { return ack({ status: 429, message: `Too many joins. Try again in ${Math.ceil(retryMs / 1000)} seconds` }); }
	if (Date.now() >= socket.data.expiresAt) { return ack({ status: 401, message: "SESSION EXPIRED" }); }

	try {
		const response = await withRequest(socket.request, () => retrieveWatchGame(gameId));
		tellReadTimeout(response);
		if (response.game_data) { armClock(response.game_data); } // A TIMED GAME'S FLAG GETS ITS TIMER (utils/clockTimers.js), A DEPLOY LOST THE OLD ONE
		if (!response.game_data) { return ack({ status: response.status, message: response.message }); } // 403 "This game can't be watched", 404

		const { white_player_id, black_player_id, state, winner, reason } = response.game_data;
		if (socket.data.playerId == white_player_id || socket.data.playerId == black_player_id) {
			return ack({ status: 409, message: "You're playing this game" });
		}

		const watchRoom = `watch:${gameId}`;
		leaveGames(socket, watchRoom);
		socket.join(watchRoom);
		tellWatchers(socket, gameId);
		return ack({ status: 200, message: `Watching game id: ${gameId}`, state: state || "OPEN", winner: winner || null, reason: reason || null, watchers: countWatchers(gameId) });
	} catch (err) {
		if (err.name == "SessionExpired") { return ack({ status: 401, message: "SESSION EXPIRED" }); }
		if (err.name == "DataServiceDown") { console.error(err.message); return ack({ status: 503, message: "Try again in a moment" }); }
		console.log(err);
		return ack({ status: 500, message: "Watch failed" });
	}
}

/* ---------------------------------------------------------------- */
// Chat
/* ---------------------------------------------------------------- */
/**
 * @description Sends a player's chat message to their game. Only a socket in the game's room (a player, join-game checked it) can send.
 * The data service owns who may chat (settings, blocks, chatAllowed); nothing refused is saved or sent
 * @param  {[object]} socket [player's socket]
 * @param  {[string]} gameId [game id]
 * @param  {[string]} text [what they typed]
 * @param  {[function]} ack [answers the client: { status, message }: 200 | 400 empty or too long | 401 | 403 chat off, not in the game | 429 flood]
 */
async function sendChatMessage(socket, gameId, text, ack) {
	if (typeof ack != "function") { return; }
	try { // EVERYTHING HERE IS CLIENT INPUT: NOTHING MAY THROW OUT OF AN ASYNC HANDLER (AN UNHANDLED REJECTION KILLS THE PROCESS)
		if (typeof gameId != "string" || !gameId) { return ack({ status: 400, message: "Invalid game id" }); }
		if (!config.chatEnabled) { return ack({ status: 403, message: "Chat is off" }); }
		if (!socket.rooms.has(`game:${gameId}`)) { return ack({ status: 403, message: "Player is not in this game" }); }
		if (Date.now() >= socket.data.expiresAt) { return ack({ status: 401, message: "SESSION EXPIRED" }); }
		const cleaned = cleanChat(text);
		if (cleaned.status) { return ack({ status: cleaned.status, message: cleaned.message }); }
		const limited = chatLimits.check(socket.data.playerId, cleaned.text);
		if (limited) { return ack(limited); }

		const response = await withRequest(socket.request, () => sendChat(gameId, cleaned.text));
		if (response.status != 200) { return ack({ status: response.status, message: response.message }); }
		const { color, at, text: saved } = response.chat;
		io.to(`game:${gameId}`).emit("chat", { game_id: gameId, color, at, text: saved }); // NOT emitToGame: THAT ALSO REACHES THE WATCH ROOM
		return ack({ status: 200, message: "Sent" });
	} catch (err) {
		if (err.name == "SessionExpired") { return ack({ status: 401, message: "SESSION EXPIRED" }); }
		if (err.name == "DataServiceDown") { console.error(err.message); return ack({ status: 503, message: "Try again in a moment" }); }
		console.log(err);
		return ack({ status: 500, message: "Chat failed" });
	}
}

/**
 * @description Forgets every player's chat flood limits (between tests)
 */
function resetChatLimits() {
	chatLimits = createChatLimits();
}

/**
 * @description One game at a time per tab: leaves every game & watch room but the one it's going to. A player's room hears "player-left", a watch room the new count
 * @param  {[object]} socket [player's socket]
 * @param  {[string]} keep [the room it's joining]
 */
function leaveGames(socket, keep) {
	for (const room of socket.rooms) {
		if (room == keep) { continue; }
		if (room.startsWith("game:")) { announceLeaving(socket, room); socket.leave(room); stopLag(socket); }
		if (room.startsWith("watch:")) { socket.leave(room); tellWatchers(socket, room.slice("watch:".length)); }
	}
}

/**
 * @description How many players are watching a game: distinct players, not tabs
 * @param  {[string]} gameId [game id]
 * @param  {[object]} leaving [a socket that doesn't count, it's on its way out]
 * @return {[number]} count
 */
function countWatchers(gameId, leaving) {
	const players = new Set();
	for (const socketId of io?.sockets.adapter.rooms.get(`watch:${gameId}`) || []) {
		const socket = io.sockets.sockets.get(socketId);
		if (socket && socket != leaving) { players.add(socket.data.playerId); }
	}
	return players.size;
}

/**
 * @description Tells the players & spectators of a game how many are watching ("watchers"), everyone but this socket (it has the count in its ack, or it's leaving)
 * @param  {[object]} socket [the socket that came or went]
 * @param  {[string]} gameId [game id]
 * @param  {[object]} leaving [the same socket while it's still in the room (disconnecting)]
 */
function tellWatchers(socket, gameId, leaving) {
	socket.to(`game:${gameId}`).to(`watch:${gameId}`).emit("watchers", { game_id: gameId, count: countWatchers(gameId, leaving) });
}

/**
 * @description Tells a game's room this socket is leaving, when it's the player's last one in that room (another tab keeps them there)
 * @param  {[object]} socket [player's socket, still in the room]
 * @param  {[string]} room [any of the socket's rooms, only "game:<game_id>" rooms are announced]
 */
function announceLeaving(socket, room) {
	if (!room.startsWith("game:")) { return; }
	const gameId = room.slice("game:".length);
	if (isInGameRoom(gameId, socket.data.playerId, socket)) { return; }
	socket.to(room).emit("player-left", { game_id: gameId, player_id: socket.data.playerId });
}

/* ---------------------------------------------------------------- */
// Lag (#128)
/* ---------------------------------------------------------------- */
/**
 * @description Pings the socket ("rtt", the client answers at once) & keeps the round trip in socket.data.rttMs. A ping that times out keeps the last one
 * @param  {[object]} socket [player's socket]
 */
function measureLag(socket) {
	const sent = Date.now();
	socket.timeout(RTT_TIMEOUT).emit("rtt", (err) => { if (!err) { socket.data.rttMs = Date.now() - sent; } });
}

/**
 * @description Measures the socket's lag now & every LAG_EVERY ms while it's in a timed game's room (a rejoin starts over, never a second interval)
 * @param  {[object]} socket [player's socket]
 */
function startLag(socket) {
	if (socket.disconnected) { return; } // IT CLOSED WHILE join-game READ THE GAME: ITS disconnect (& stopLag) HAS ALREADY RUN
	stopLag(socket);
	measureLag(socket);
	socket.data.lagTimer = setInterval(() => measureLag(socket), LAG_EVERY).unref(); // unref: NEVER KEEPS THE PROCESS UP
}

/**
 * @description Stops pinging the socket (it left the game's room or disconnected)
 * @param  {[object]} socket [player's socket]
 */
function stopLag(socket) {
	clearInterval(socket.data.lagTimer);
	socket.data.lagTimer = null;
}

/**
 * @description A player's lag in a game, given back on their move's clock: the smallest round trip among their sockets in the game's room, capped at LAG_CAP_MS.
 * shortcut: no lag quota, add one if the log shows players at the cap every move
 * @param  {[string]} gameId [game id]
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[number]} lagMs [whole ms, 0 when none has been measured]
 */
function playerLag(gameId, playerId) {
	let best = Infinity;
	for (const socketId of io?.sockets.adapter.rooms.get(`game:${gameId}`) || []) {
		const socket = io.sockets.sockets.get(socketId);
		if (socket && socket.data.playerId == playerId && Number.isFinite(socket.data.rttMs)) { best = Math.min(best, socket.data.rttMs); }
	}
	return best == Infinity ? 0 : Math.round(Math.min(Math.max(best, 0), LAG_CAP_MS)); // A WALL CLOCK STEPPED BACK MID-PING GIVES A NEGATIVE ROUND TRIP
}

/* ---------------------------------------------------------------- */
// Is In Game Room
/* ---------------------------------------------------------------- */
/**
 * @description Whether a player has a tab on a game's page. There's one server process, so its rooms are everyone's
 * @param  {[string]} gameId [game id]
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[object]} leaving [a socket that doesn't count, it's on its way out]
 * @return {[boolean]} here
 */
function isInGameRoom(gameId, playerId, leaving) {
	for (const socketId of io?.sockets.adapter.rooms.get(`game:${gameId}`) || []) {
		const socket = io.sockets.sockets.get(socketId);
		if (socket && socket != leaving && socket.data.playerId == playerId) { return true; }
	}
	return false;
}

/* ---------------------------------------------------------------- */
// Emit To Game
/* ---------------------------------------------------------------- */
/**
 * @description Sends an event to a game's players, & to its spectators without the player's id
 * @param  {[string]} gameId [game id]
 * @param  {[string]} event [event name, "move"]
 * @param  {[object]} data [event data]
 */
function emitToGame(gameId, event, data) {
	if (!io) { return; }
	io.to(`game:${gameId}`).emit(event, data);
	const seen = { ...data };
	delete seen.player_id; // A SPECTATOR NEVER GETS A PLAYER'S ID
	io.to(`watch:${gameId}`).emit(event, seen);
}

/* ---------------------------------------------------------------- */
// Emit To Player
/* ---------------------------------------------------------------- */
/**
 * @description Sends an event to every tab a player has open (Home redraws on "games")
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[string]} event [event name, "games"]
 * @param  {[object]} data [event data]
 */
function emitToPlayer(playerId, event, data) {
	if (io && playerId != "CHESS_AI") { io.to(`player:${playerId}`).emit(event, data); }
}

/* ---------------------------------------------------------------- */
// Tell Timeout
/* ---------------------------------------------------------------- */
/**
 * @description A read closed a game on time: both players are told, whether the read was answered (game_data) or refused (closed_game)
 * @param  {[object]} response [the data service's read]
 */
function tellReadTimeout(response) {
	if (response.timed_out) { tellTimeout(response.game_data || response.closed_game); }
}

/**
 * @description A read closed a friend game on time: both boards open the menu & both Homes redraw
 * @param  {[object]} gameData [the closed game item]
 */
function tellTimeout(gameData) {
	const gameId = gameData.game_id;
	emitToGame(gameId, "game-over", { game_id: gameId, winner: gameData.winner, reason: gameData.reason });
	emitToPlayer(gameData.white_player_id, "games", { game_id: gameId });
	emitToPlayer(gameData.black_player_id, "games", { game_id: gameId });
}

/* ---------------------------------------------------------------- */
// Is Online
/* ---------------------------------------------------------------- */
/**
 * @description Whether a player has a socket open: on Home, Friends or in a friend game. There's one server process, so its rooms are everyone's
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[boolean]} online
 */
function isOnline(playerId) {
	return !!io?.sockets.adapter.rooms.has(`player:${playerId}`);
}

/* ---------------------------------------------------------------- */
// Last Seen
/* ---------------------------------------------------------------- */
/**
 * @description When a player last opened or closed a socket, so a waiting turn email knows they came back since the move
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[number]} at [epoch ms, 0 when they haven't since the server started]
 */
function lastSeen(playerId) {
	return seenAt.get(playerId) || 0;
}

/**
 * @description Marks a player seen now & drops a few marks no waiting turn email can still need (older than its wait, the same as 0 to it)
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 */
function markSeen(playerId) {
	const now = Date.now();
	seenAt.delete(playerId); // RE-ADDED AT THE END, SO THE MAP STAYS OLDEST FIRST
	seenAt.set(playerId, now);
	let dropped = 0;
	for (const [id, at] of seenAt) {
		if (dropped == SEEN_PRUNE || now - at <= TURN_EMAIL_DELAY) { break; }
		seenAt.delete(id);
		dropped++;
	}
}

/* ---------------------------------------------------------------- */
// Disconnect Player
/* ---------------------------------------------------------------- */
/**
 * @description Closes every socket a player has open, on every device (logout & Delete my data end their session, #298)
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 */
function disconnectPlayer(playerId) {
	if (io && playerId) { io.in(`player:${playerId}`).disconnectSockets(true); }
}


module.exports = { initSocket, emitToGame, emitToPlayer, tellTimeout, tellReadTimeout, isOnline, isInGameRoom, playerLag, lastSeen, disconnectPlayer, resetChatLimits };
