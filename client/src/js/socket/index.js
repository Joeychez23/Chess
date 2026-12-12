/*
 *  socket/index.js  --  chess frontend
 *	Friend Game Socket
 *  The server pushes "move" when a friend game's board changes, "game-over" when the opponent forfeits or accepts a draw,
 *  "draw-offer" when a draw is offered or declined, "takeback" when a takeback is asked for, declined or accepted,
 *  "rematch" when both players asked for one & "player-left" / "player-back" when the opponent leaves or returns to the
 *  game page (server/socket.js), "watchers" when a spectator joins or leaves the room & "chat" when either player sends a chat message
 *  (only to the players' room, never a spectator's). sendChat sends one.
 *  A spectator's board (/watch/:gameId, #104) joins the same room with "watch-game" (watchGame): it hears the same events & can't send any.
 *  The socket is only open while a friend game is on screen. Guests & AI games never open one.
 *  Home opens its own (watchGames) & gets "games" when an invite or friend game changes, "friends" when a friend request or friend does.
 *  Play online seeks an opponent on Home's socket (startSeek / cancelSeek) & hears "matched" or "seek-ended" back.
 *
 */

import { io } from "socket.io-client";
const { othersEvent, catchesUpOnJoin } = require("../gameplay/watch/rules.js"); // A player skips their own room events, a spectator hears them all & catches up on joining

let socket = null;
let homeSocket = null; // Home's socket (watchGames)
let seek = null; // Play online's search while it's on: { timeControl, handlers } (startSeek)
let cancelled = null; // The search Cancel just ended: { handlers, at } (cancelSeek)
const CHAT_ACK_TIME = 10000; // HOW LONG A CHAT MESSAGE WAITS FOR THE SERVER'S ANSWER (ms)
const SEEK_ACK_TIME = 5000; // HOW LONG A SEEK WAITS FOR THE SERVER'S ANSWER (ms)
const CANCEL_MATCH_TIME = 3000; // HOW LONG AFTER CANCEL A "matched" STILL OPENS THE GAME: THE SERVER HAD PAIRED THEM ALREADY (ms)

// A friend game's room events: [event, othersOnly (a player skips their own, othersEvent), what it calls (handlers, data, playerId)]
const ROOM_EVENTS = [
	["move", true, (handlers) => handlers.move()],
	["game-over", true, (handlers, data) => handlers.gameOver(data)],
	["draw-offer", false, (handlers, data, playerId) => handlers.drawOffer({ state: data.state, mine: data.player_id == playerId })], // Another of this player's tabs stays in step
	["takeback", false, (handlers, data, playerId) => handlers.takeback({ state: data.state, mine: data.player_id == playerId, board: data.game_board })], // Another of this player's tabs stays in step
	["rematch", false, (handlers, data) => handlers.rematch(data.new_game_id)],
	["chat", false, (handlers, data) => handlers.chat?.({ color: data.color, at: data.at, text: data.text }, data.game_id)], // Both players' tabs, the sender's too: it's drawn from here, not when it's sent
	["watchers", false, (handlers, data) => handlers.watchers?.(data.count)],
	["player-left", true, (handlers) => handlers.opponentLeft()],
	["player-back", true, (handlers) => handlers.opponentBack()],
];

/**
 * @description Re-ups the session (a socket's access token ran out), for both sockets
 * @return {[boolean]} ok [false when the session ended or the server didn't answer]
 */
async function refreshSession() {
	const res = await fetch("/api/auth/refresh", { method: "POST" }).catch(() => null);
	return !!res?.ok;
}

/* ---------------------------------------------------------------- */
// Join Game
/* ---------------------------------------------------------------- */
/**
 * @description Opens the socket & joins a friend game's room. After a reconnect it joins again & catches up on anything missed; a spectator
 * also catches up on its first join (a move between its page's fetch & the join reached no one)
 * @param  {[string]} gameId [game id]
 * @param  {[string]} playerId [this player, their own moves & forfeits already came back from the request so they're skipped]
 * @param  {[object]} handlers [{ move() opponent moved, gameOver(result) opponent forfeited or accepted a draw,
 * drawOffer({ state, mine }) a draw was offered or declined, takeback({ state, mine, board }) a takeback was asked for, declined
 * or accepted, rematch(newGameId) both asked for a rematch, opponentLeft() the opponent left the game page, opponentBack() they
 * returned, connectionLost() trying to reconnect, reconnected() back in the room, connectionFailed() it won't come back without a reload,
 * watchers(count) how many players are watching, from the join's answer & the "watchers" event (optional), chat({ color, at, text }, gameId) a chat
 * message, the sender's own too (optional, chat/index.js sets it), chatRejoined() back in the room after a drop, messages may be missed (optional) }]
 * @param  {[string]} event [the join's socket event: "join-game" (a player) or "watch-game" (a spectator, watchGame)]
 */
export function joinGame(gameId, playerId, handlers, event = "join-game") {
	leaveGame();
	const gameSocket = io({ withCredentials: true }); // Same origin, the session cookie signs in the socket
	let joined = false;
	let refreshed = false;
	let lost = false; // The player was told the connection is lost
	socket = gameSocket;

	function connectionLost() {
		lost = true;
		handlers.connectionLost();
	}

	gameSocket.on("connect", function () {
		gameSocket.emit(event, `${gameId}`, function (response) { // The game id goes as a string
			if (response?.status == 401 && !refreshed) { return refreshAndReconnect(); } // The handshake's access token ran out
			if (response?.status != 200) { // Still not in the room, no moves will arrive
				console.log(`[SOCKET] ${response?.message}`);
				return handlers.connectionFailed();
			}
			refreshed = false;
			handlers.watchers?.(response.watchers);
			if (lost) {
				lost = false;
				handlers.reconnected();
			}
			if (catchesUpOnJoin(event, joined)) { handlers.move(); } // Fetches the game again
			if (joined) { // Reconnected: the opponent may have moved or forfeited while this page was offline
				handlers.chatRejoined?.(); // And chatted
				// The ends that come without a move
				const endedWithoutMove = response.reason == "forfeit" || response.reason == "agreement" || response.reason == "timeout" || response.reason == "abort";
				if (response.state == "CLOSED" && endedWithoutMove) { handlers.gameOver(response); }
			}
			joined = true;
		});
	});

	gameSocket.on("rtt", (ack) => { if (typeof ack == "function") { ack(); } }); // The server measures the round trip of a timed game's moves (#128)

	for (const [roomEvent, othersOnly, handle] of ROOM_EVENTS) {
		gameSocket.on(roomEvent, function (data) {
			if (data?.game_id == `${gameId}` && (!othersOnly || othersEvent(data, playerId))) { handle(handlers, data, playerId); }
		});
	}

	/**
	 * @description Re-ups the session once & opens a new handshake with the new cookie
	 */
	async function refreshAndReconnect() {
		refreshed = true;
		const ok = await refreshSession();
		if (socket != gameSocket) { return; }
		if (!ok) { return handlers.connectionFailed(); } // The session ended
		if (gameSocket.connected) { gameSocket.disconnect(); }
		gameSocket.connect();
	}

	gameSocket.on("connect_error", function () {
		connectionLost();
		if (gameSocket.active) { return; } // Socket.IO retries network errors by itself
		if (refreshed) { return handlers.connectionFailed(); } // Turned away again with the new cookie
		refreshAndReconnect(); // The server turned the socket away, its access token ran out: re-up once & try again
	});

	// The server closed it: its access token ran out, or the session ended (then the re-up fails & it stays closed)
	gameSocket.on("disconnect", function (reason) {
		if (reason == "io client disconnect") { return; } // This page closed it (leaveGame, refreshAndReconnect)
		connectionLost();
		if (reason != "io server disconnect" || socket != gameSocket) { return; } // Socket.IO reconnects by itself
		if (refreshed) { return handlers.connectionFailed(); } // Closed again with the new cookie
		refreshAndReconnect();
	});
}

/* ---------------------------------------------------------------- */
// Send Chat
/* ---------------------------------------------------------------- */
/**
 * @description Sends a chat message on the game's socket (server/socket.js "chat"). It comes back to both players as a "chat" event.
 * Offline it isn't sent at all (Socket.IO would buffer it & send it late) & answers 0 at once; no answer in time answers 0 too. The text
 * stays in the box to send again
 * @param  {[string]} gameId [game id]
 * @param  {[string]} text [the message]
 * @return {[Promise<object>]} ack [{ status, message }: 200, or a refusal (400 bad text, 403 chat off or blocked, 429 too fast)]
 */
export function sendChat(gameId, text) {
	return new Promise(function (resolve) {
		if (!socket?.connected) { return resolve({ status: 0, message: "Not sent. Check your connection" }); }
		socket.timeout(CHAT_ACK_TIME).emit("chat", `${gameId}`, text, function (err, response) {
			resolve(err ? { status: 0, message: "Not sent. Check your connection" } : response || { status: 0, message: "Not sent" });
		});
	});
}

/* ---------------------------------------------------------------- */
// Watch Game
/* ---------------------------------------------------------------- */
/**
 * @description A spectator's socket (#104): joins a friend game's room without playing it. Every move, forfeit & takeback arrives as a player's
 * would (no player id, so none is skipped)
 * @param  {[string]} gameId [game id]
 * @param  {[object]} handlers [the same as joinGame's]
 */
export function watchGame(gameId, handlers) {
	joinGame(gameId, null, handlers, "watch-game");
}

/* ---------------------------------------------------------------- */
// Leave Game
/* ---------------------------------------------------------------- */
/**
 * @description Closes the socket (going Home or opening another game)
 */
export function leaveGame() {
	if (socket) {
		socket.disconnect();
		socket = null;
	}
}

/* ---------------------------------------------------------------- */
// Watch Games
/* ---------------------------------------------------------------- */
/**
 * @description Home's socket: the server sends "games" to every tab the player has open when an invite is sent, accepted, declined
 * or cancelled & when a friend game moves or ends, & "friends" when a friend request or friend changes (server/socket.js emitToPlayer).
 * After a reconnect Home redraws too, it may have missed one
 * @param  {[function]} handler [redraws Home]
 */
export function watchGames(handler) {
	if (homeSocket) { homeSocket.disconnect(); }
	const gamesSocket = io({ withCredentials: true }); // Same origin, the session cookie signs in the socket
	let connected = false;
	let refreshed = false;
	let redraw = null;
	homeSocket = gamesSocket;

	function redrawSoon() { // One redraw for a burst (a forfeit, then the invite)
		clearTimeout(redraw);
		redraw = setTimeout(handler, 200);
	}

	gamesSocket.on("connect", function () {
		refreshed = false;
		if (connected) { redrawSoon(); } // Reconnected, something may have changed while offline
		connected = true;
		if (seek) { sendSeek(); } // The server drops a search when its socket goes
	});

	gamesSocket.on("games", redrawSoon);
	gamesSocket.on("friends", redrawSoon);

	gamesSocket.on("matched", function (data) { // A tab that isn't searching ignores it, unless it cancelled just now
		const searching = seek || (cancelled && Date.now() - cancelled.at <= CANCEL_MATCH_TIME ? cancelled : null);
		seek = null;
		cancelled = null;
		searching?.handlers.onMatched(data);
	});

	gamesSocket.on("seek-ended", function (data) {
		const searching = seek;
		seek = null;
		searching?.handlers.onEnded(data?.reason);
	});

	async function refreshAndReconnect() { // Re-up once & try again
		refreshed = true;
		if (await refreshSession() && homeSocket == gamesSocket) { gamesSocket.connect(); }
	}

	gamesSocket.on("connect_error", function () {
		if (gamesSocket.active || refreshed) { return; } // Socket.IO retries network errors by itself
		refreshAndReconnect(); // The server turned the socket away: its access token ran out
	});

	// The server closed it: its access token ran out, or the session ended (then the re-up fails & it stays closed)
	gamesSocket.on("disconnect", function (reason) {
		if (reason == "io server disconnect" && !refreshed && homeSocket == gamesSocket) { refreshAndReconnect(); }
	});
}

/* ---------------------------------------------------------------- */
// Seek
/* ---------------------------------------------------------------- */
/**
 * @description Play online: asks the server for an opponent on Home's socket (opened here if watchGames hasn't yet). While the search is on,
 * a reconnect sends it again. It ends on "matched", "seek-ended", a refused answer or cancelSeek()
 * @param  {[object]} timeControl [{ initial, increment }, one of the friend form's clocks]
 * @param  {[object]} handlers [{ onAck(response) the server's answer: { status: 200 } queued, 409 a friend game is open, 400 | 401 | 503,
 * { status: 0 } no answer in 5 s, onMatched({ game_id }) an opponent was found, onEnded(reason) "busy" | "replaced" | "error" }]
 * @param  {[boolean]} replace [true forfeits the player's open friend game first (503 when it can't be), left out = 409 while one is open]
 */
export function startSeek(timeControl, handlers, replace = false) {
	seek = { timeControl, handlers, replace };
	cancelled = null;
	if (!homeSocket) { watchGames(() => {}); }
	if (homeSocket.connected) { sendSeek(); } // Offline it goes on "connect", a buffered emit would go twice
}

/**
 * @description Sends the search on Home's socket; an answer for a search that has since ended is dropped
 */
function sendSeek() {
	const sent = seek;
	const sentOn = homeSocket;
	// ONLY UNTIL IT'S QUEUED: SENT AGAIN AFTER A RECONNECT, A REPLACE WOULD FORFEIT THE GAME IT WAS MATCHED INTO
	homeSocket.timeout(SEEK_ACK_TIME).emit("seek", sent.timeControl, { replace: sent.replace && !sent.queued }, function (err, response) {
		if (seek != sent) { return; }
		if (err && !sentOn.connected) { return; } // The socket dropped: the server dropped the search with it & "connect" sends it again
		if (err) { sentOn.emit("cancel-seek", () => {}); } // No answer: the server may still hold it
		const answer = err ? { status: 0 } : response || { status: 0 };
		if (answer.status != 200) { seek = null; }
		if (answer.status == 409 && sent.queued && answer.game_id) { return sent.handlers.onMatched({ game_id: answer.game_id }); } // SENT AGAIN AFTER A RECONNECT: "matched" WAS MISSED WHILE THE SOCKET WAS DOWN
		sent.queued = answer.status == 200;
		sent.handlers.onAck(answer);
	});
}

/**
 * @description Ends the search (Play online's Cancel). Offline there's nothing to cancel, the server dropped it with the socket
 */
export function cancelSeek() {
	if (!seek) { return; }
	cancelled = { handlers: seek.handlers, at: Date.now() };
	seek = null;
	if (homeSocket?.connected) { homeSocket.emit("cancel-seek", () => {}); }
}
