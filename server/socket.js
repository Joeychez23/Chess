/*
 *  socket.js  --  chess server
 *	Socket.IO hub
 *  Friend games get the opponent's move pushed to them instead of asking the server every 2 seconds.
 *  Each game is a room ("game:<game_id>"). moveGame() emits "move" to the room after a move is saved,
 *  then the client loads the new board with GET /api/chess/game/:gameId.
 *  forfeitGame(), an accepted draw & a game closed on time (tellTimeout) emit "game-over", drawGame() & declineDrawGame() emit "draw-offer" and rematchGame() emits "rematch" (the new game id) to the same room.
 *  The room also hears "player-left" when a player's last tab leaves the game & "player-back" when they return (a rematch request's "left the game" note)
 *  Spectators (watch-game, any signed in player on a game that can be watched) are in the game's watch room ("watch:<game_id>"): they hear the same events
 *  without the players' ids & never cause "player-left" or "player-back". Both rooms hear "watchers" (how many players are watching) when one comes or goes.
 *  A tab is in one game's room at a time, as a player or a spectator
 *  Every socket is also in its player's room ("player:<player_id>"): Home gets "games" when an invite or friend game changes & "friends" when a friend request or friend changes
 *  The access token is only read in the handshake, so a socket is closed when that token runs out, & every socket of a player
 *  is closed when they log out or delete their data (#298). The client re-ups the session & connects again (client/src/js/socket)
 *  This file is the hub every controller emits through: the one io, its rooms, lag & last seen. What a socket can ask for (join-game, watch-game,
 *  chat, seek) is controllers/socketController.js
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Server } = require("socket.io");
const cookieParser = require("cookie-parser");
const { readSession } = require("./middleware/auth.js");
const { fromOurPage } = require("./middleware/csrf.js");
const { userPlayerId } = require("./controllers/answers.js");
const { abortStrikes } = require("./utils/abortStrikes.js");
const { TURN_EMAIL_DELAY } = require("./utils/notify/delays.js");
const { LAG_CAP_MS, AI_PLAYER_ID } = require("./utils/games.js");

const MAX_TIMER = 2 ** 31 - 1; // setTimeout'S LONGEST WAIT (ms)
const LAG_EVERY = 10000; // A TIMED GAME'S PLAYER SOCKET IS PINGED THIS OFTEN (ms)
const RTT_TIMEOUT = 2000; // A PING NOT ANSWERED IN THIS LONG KEEPS THE LAST ROUND TRIP (ms)

let io = null;
const SEEN_PRUNE = 100; // OLD lastSeen MARKS DROPPED PER SOCKET CHANGE AT MOST
const seenAt = new Map(); // PLAYER ID -> ms OF THEIR LAST SOCKET CONNECT OR DISCONNECT (lastSeen, A WAITING TURN EMAIL), OLDEST FIRST

/* ---------------------------------------------------------------- */
// Create Io
/* ---------------------------------------------------------------- */
/**
 * @description Starts Socket.IO on the same http server as express. Every handshake must come from our own page (csrf.js fromOurPage: a browser
 * sends Origin on the websocket upgrade & on another origin's requests, a same-site subdomain included, which SameSite=Lax lets the cookies through for.
 * A same-origin polling GET has no Origin. Clients with neither still need the session cookie) & be signed in. Each socket is marked seen,
 * closed when its access token runs out, announced as leaving its rooms & put in its player's room, then handed to onConnection
 * @param  {[object]} server [http server]
 * @param  {[function]} onConnection [(socket) => its own handlers (socketController.js)]
 * @return {[object]} io [Socket.IO server]
 */
function createIo(server, onConnection) {
	io = new Server(server, { allowRequest: (req, callback) => callback(null, fromOurPage(req.headers.origin, req.headers["sec-fetch-site"], { originRequired: false })) }); // SAME ORIGIN AS THE GAME, NO CORS NEEDED
	io.engine.use(cookieParser()); // SESSION TOKENS ARE READ FROM COOKIES (socket.request.cookies)

	io.use((socket, next) => { // SIGNED IN USERS ONLY, GUESTS ONLY PLAY THE AI
		const session = readSession(socket.request);
		if (!session) { return next(new Error("NOT SIGNED IN")); }
		socket.data.playerId = userPlayerId(session.user); // PLAYER IDS DROP THE "auth0|", SAME AS THE CLIENT
		socket.data.expiresAt = session.expiresAt;
		next();
	});

	io.on("connection", (socket) => {
		markSeen(socket.data.playerId);
		const expiry = setTimeout(() => socket.disconnect(true), Math.min(Math.max(socket.data.expiresAt - Date.now(), 0), MAX_TIMER)).unref(); // THE ACCESS TOKEN RAN OUT (unref: AN OPEN SOCKET'S TIMER NEVER KEEPS THE PROCESS UP)
		socket.on("disconnect", () => { clearTimeout(expiry); stopLag(socket); markSeen(socket.data.playerId); });
		socket.on("disconnecting", () => { // socket.rooms IS STILL FILLED HERE
			for (const room of socket.rooms) {
				announceLeaving(socket, room);
				if (room.startsWith("watch:")) { tellWatchers(socket, room.slice("watch:".length), socket); }
			}
		});
		socket.join(`player:${socket.data.playerId}`); // HOME'S "games" (emitToPlayer)
		onConnection(socket);
	});

	return io;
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
 * The data service holds each player's lag budget (clockAfterMove), so a client that answers its pings late runs out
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
	if (io && playerId != AI_PLAYER_ID) { io.to(`player:${playerId}`).emit(event, data); }
}

/**
 * @description Sends an event to one room only: a socket's own id (a seek's answer) or a game's players without its watch room (chat)
 * @param  {[string]} room [a socket id, or "game:<game_id>"]
 * @param  {[string]} event [event name, "seek-ended" or "chat"]
 * @param  {[object]} data [event data]
 */
function emitToRoom(room, event, data) {
	io.to(room).emit(event, data);
}

/* ---------------------------------------------------------------- */
// Tell Timeout
/* ---------------------------------------------------------------- */
/**
 * @description A read closed a friend game on time: both boards open the menu & both Homes redraw. Called by the data client
 * (dataClient.call.js) for every answer that says so
 * @param  {[object]} gameData [the closed game item]
 */
function tellTimeout(gameData) {
	const gameId = gameData.game_id;
	if (gameData.reason == "abort") { abortStrikes.aborted(gameData); } // THE SIDE THAT NEVER MOVED WAITS BEFORE ITS NEXT SEEK (#578)
	emitToGame(gameId, "game-over", { game_id: gameId, winner: gameData.winner, reason: gameData.reason });
	tellHomes(gameData);
}

/**
 * @description Tells both players' Homes a friend game or invite changed (socket "games"), Home redraws Play a friend, Invites & Your games
 * @param  {[object]} gameData [game item]
 */
function tellHomes(gameData) {
	emitToPlayer(gameData.white_player_id, "games", { game_id: gameData.game_id });
	emitToPlayer(gameData.black_player_id, "games", { game_id: gameData.game_id });
}

/**
 * @description Tells players their friends, requests or blocked players changed (socket "friends"): Home, Friends & the settings page redraw
 * @param  {[...string]} playerIds [auth0 user ids without "auth0|"]
 */
function tellFriends(...playerIds) {
	for (const playerId of playerIds) { emitToPlayer(playerId, "friends", {}); }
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

/**
 * @description A connected socket by its id (a seeker's, to read as its player)
 * @param  {[string]} socketId
 * @return {[object]} socket [null when it's gone]
 */
function socketById(socketId) {
	return io?.sockets.sockets.get(socketId) || null;
}


module.exports = {
	createIo, leaveGames, countWatchers, tellWatchers, startLag, stopLag,
	emitToGame, emitToPlayer, emitToRoom, tellTimeout, tellHomes, tellFriends, isOnline, isInGameRoom, playerLag, lastSeen, disconnectPlayer, socketById,
};
