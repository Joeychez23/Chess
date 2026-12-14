/*
 *  socketController.js  --  chess server
 *	Socket Routes
 *  What a player's socket can ask for, over the hub in socket.js: "join-game" (a player into their game's room), "watch-game" (a spectator into
 *  the watch room), "chat" & "seek" / "cancel-seek" (Play online, #86: utils/seeks.js over utils/matchmaking.js).
 *  Chat (#107): a player's "chat" is cleaned (utils/chatFilter.js), flood limited (utils/chatLimits.js), saved through the data service & sent as "chat"
 *  to the game's room only, the sender's tabs included. Never to the watch room: spectators don't see chat
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../config");
const { retrieveWatchGame, sendChat, withRequest, matchGame, ifSaved } = require("../dataClient.js");
const { isDown, isSessionExpired } = require("../errors.js");
const { cleanChat } = require("../utils/chatFilter.js");
const { createChatLimits } = require("../utils/chatLimits.js");
const { armClock } = require("../utils/clockTimers.js");
const { createQueue } = require("../utils/matchmaking.js");
const { abortStrikes } = require("../utils/abortStrikes.js");
const { createSeeks } = require("../utils/seeks.js");
const { readRating, gameOpen } = require("../utils/plainItems.js");
const { refusal } = require("./answers.js");
const { retrieveGame, myGames } = require("./chess/chess.guards.js");
const { forfeitOpenGame } = require("./chess/chess.offers.js");
const { openGame } = require("./chess/chess.shapers.js");
const {
	createIo, leaveGames, countWatchers, tellWatchers, startLag, stopLag,
	emitToPlayer, emitToRoom, tellHomes, isInGameRoom, socketById,
} = require("../socket.js");

const JOIN_LIMIT = { burst: 5, refillMs: 2000 }; // join-game & watch-game READ THE GAME FROM THE DATA SERVICE: 5 AT ONCE, THEN 1 EVERY 2 SECONDS PER SOCKET
const SEEK_TICK = 1000; // THE MATCHMAKING QUEUE IS PAIRED THIS OFTEN (ms)

let chatLimits = createChatLimits(); // PER PLAYER, ACROSS THEIR TABS (ONE SERVER PROCESS)

/* ---------------------------------------------------------------- */
// Init Socket
/* ---------------------------------------------------------------- */
/**
 * @description Starts Socket.IO on the same http server as express (socket.js), with the seek queue & every socket's handlers
 * @param  {[object]} server [http server]
 * @return {[object]} io [Socket.IO server]
 */
function initSocket(server) {
	const seeks = createSeeks({ // PLAY ONLINE (#86): utils/seeks.js OVER utils/matchmaking.js
		queue: createQueue(),
		myGames: seekerGames,
		forfeitFriend,
		matchGame: (players, timeControl, entries) => ifSaved(() => matchGame(players, timeControl), () => savedMatch(entries)), // A MATCH WITH NO ANSWER IS READ BACK (#576)
		seekWait: abortStrikes.waitMs,
		emitToPlayer,
		emitToSocket: emitToRoom,
		onMatched: (gameData) => { // THE ABORT GETS ITS TIMER, BOTH HOMES REDRAW
			armClock(gameData);
			tellHomes(gameData);
		},
	});
	setInterval(() => void seeks.tick(), SEEK_TICK).unref();

	return createIo(server, (socket) => {
		socket.on("disconnect", () => seeks.drop(socket));
		socket.data.joins = { tokens: JOIN_LIMIT.burst, at: Date.now() };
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
}

/**
 * @description What a seek needs of its player: their rating & the friend game they have open (as the socket's player, like joinGame)
 * @param  {[object]} socket
 * @return {[object]} mine [{ rating, friendGameId (null when none), friendGame (its item, for forfeitFriend) }]
 * @throws when their row can't be read
 */
async function seekerGames(socket) {
	const response = await withRequest(socket.request, readMine);
	return { rating: readRating(response.user_data).rating, friendGameId: response.user_data?.friend_game_id || null, friendGame: openGame(response, false) };
}

/**
 * @description The requester's row & game lists (run inside withRequest). Its timed_out_games are told by the data client
 * @return {[object]} response [the data service's { status: 200, user_data }]
 * @throws when the row can't be read
 */
async function readMine() {
	const response = await myGames();
	if (response?.status != 200) { throw new Error(response?.message || "No answer"); }
	return response;
}

/**
 * @description A match request that got no answer may have made the game (#576), ifSaved's check: read the pair's game back as a seeker
 * still connected. Their open friend game is the match when it's an online game between exactly these two. A read that fails still
 * redraws both Homes, so a game there shows
 * @param  {[array]} entries [the pair's queue entries, { playerId, socketId }]
 * @return {[object]} response [{ status: 200, game_data } the open matched game, null when it wasn't made]
 * @throws when no seeker's socket is left to read with, or the read fails
 */
async function savedMatch(entries) {
	try {
		const socket = entries.map((entry) => socketById(entry.socketId)).find(Boolean);
		if (!socket) { throw new Error("No seeker socket to read with"); }
		const ids = entries.map((entry) => entry.playerId);
		return await withRequest(socket.request, async () => {
			const gameId = (await readMine()).user_data?.friend_game_id;
			if (!gameId) { return null; }
			const gameData = (await retrieveGame(gameId, true)).game_data;
			const theirs = gameData?.online && gameOpen(gameData) && ids.includes(gameData.white_player_id) && ids.includes(gameData.black_player_id);
			return theirs ? { status: 200, game_data: gameData } : null;
		});
	} catch (err) {
		for (const { playerId } of entries) { emitToPlayer(playerId, "games", {}); } // A GAME THERE STILL SHOWS
		throw err;
	}
}

/**
 * @description A confirmed seek forfeits the player's open friend game, as a new invite does: the friend wins & their board shows it
 * @param  {[object]} socket
 * @param  {[object]} gameData [the open friend game, seekerGames' friendGame]
 * @return {[boolean]} closed
 */
async function forfeitFriend(socket, gameData) {
	if (!gameData) { return false; }
	const closed = await withRequest(socket.request, () => forfeitOpenGame(gameData, socket.data.playerId));
	return closed?.status == 200;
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

/**
 * @description The opening join-game & watch-game share: a game id, a join from the socket's bucket & a handshake token that still reads games
 * @param  {[object]} socket [player's socket]
 * @param  {[string]} gameId [game id]
 * @param  {[function]} ack [answered when the join can't go ahead]
 * @return {[boolean]} go [false once it has answered, or with no ack to answer]
 */
function checkJoin(socket, gameId, ack) {
	if (typeof ack != "function") { return false; }
	if (typeof gameId != "string" || !gameId) { ack({ status: 400, message: "Invalid game id" }); return false; }
	const retryMs = takeJoin(socket);
	if (retryMs) { ack({ status: 429, message: `Too many joins. Try again in ${Math.ceil(retryMs / 1000)} seconds` }); return false; }
	if (Date.now() >= socket.data.expiresAt) { ack({ status: 401, message: "SESSION EXPIRED" }); return false; } // THE HANDSHAKE'S COOKIES CAN'T READ THE GAME ANY MORE
	return true;
}

/**
 * @description Answers a socket handler that threw: 401 for a token that ran out mid-request, 503 for a data service that's down (logged), else 500 (logged)
 * @param  {[function]} ack
 * @param  {[object]} err [what it threw]
 * @param  {[string]} failMessage [the 500's message, e.g. "Join failed"]
 */
function answerSocketError(ack, err, failMessage) {
	if (isSessionExpired(err)) { return ack({ status: 401, message: "SESSION EXPIRED" }); }
	if (isDown(err)) { console.error(err.message); return ack({ status: 503, message: "Try again in a moment" }); }
	console.log(err);
	return ack({ status: 500, message: failMessage });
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
	if (!checkJoin(socket, gameId, ack)) { return; }

	try {
		const response = await withRequest(socket.request, () => retrieveGame(gameId)); // AS THE SOCKET'S PLAYER (ITS HANDSHAKE HAS THEIR COOKIES). A TIMED GAME'S FLAG GETS ITS TIMER, A DEPLOY LOST THE OLD ONE (chess.guards.js)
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
		return answerSocketError(ack, err, "Join failed");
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
	if (!checkJoin(socket, gameId, ack)) { return; }

	try {
		const response = await withRequest(socket.request, () => retrieveWatchGame(gameId)); // A READ THAT CLOSED IT ON TIME IS TOLD BY THE DATA CLIENT
		if (response.game_data) { armClock(response.game_data); } // A TIMED GAME'S FLAG GETS ITS TIMER (utils/clockTimers.js), A DEPLOY LOST THE OLD ONE
		if (!response.game_data) { return ack(refusal(response)); } // 403 "This game can't be watched", 404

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
		return answerSocketError(ack, err, "Watch failed");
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
		if (cleaned.status) { return ack(refusal(cleaned)); }
		const limited = chatLimits.check(socket.data.playerId, cleaned.text);
		if (limited) { return ack(limited); }

		const response = await withRequest(socket.request, () => sendChat(gameId, cleaned.text));
		if (response.status != 200) { return ack(refusal(response)); }
		const { color, at, text: saved } = response.chat;
		emitToRoom(`game:${gameId}`, "chat", { game_id: gameId, color, at, text: saved }); // NOT emitToGame: THAT ALSO REACHES THE WATCH ROOM
		return ack({ status: 200, message: "Sent" });
	} catch (err) {
		return answerSocketError(ack, err, "Chat failed");
	}
}

/**
 * @description Forgets every player's chat flood limits (between tests)
 */
function resetChatLimits() {
	chatLimits = createChatLimits();
}


module.exports = { initSocket, resetChatLimits };
