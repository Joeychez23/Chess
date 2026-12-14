/*
 *  seeks.js  --  chess server
 *	Seeks (#86)
 *  The seek & cancel-seek socket handlers, the disconnect drop and the pairing tick over the matchmaking queue. Every
 *  dependency is injected: the controller wires the real ones in socket.js, tests pass fakes
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { readTimeControl } = require("./games.js");

/* ---------------------------------------------------------------- */
// Seeks
/* ---------------------------------------------------------------- */

/**
 * @description The seek handlers & tick bound to one queue
 * @param  {[object]} deps [{ queue, myGames, forfeitFriend, matchGame, emitToPlayer, emitToSocket, onMatched,
 * seekWait: ms a player must still wait before seeking (utils/abortStrikes.js), none when left out,
 * savedMatch: async ([entryA, entryB]) => the open online game a match with no answer made for the pair | null, throws when it can't read (#576) }]
 * @return {[object]} [{ seek, cancel, drop, tick }]
 */
function createSeeks({ queue, myGames, forfeitFriend, matchGame, emitToPlayer, emitToSocket, onMatched, seekWait = () => 0, savedMatch = async () => null }) {
	// A SEEK IS ALIVE WHILE ITS TOKEN IS IN live: FROM seek() UNTIL A CANCEL OR DROP OF ITS SOCKET, A NEWER QUEUED SEEK OF
	// ITS PLAYER, OR ITS MATCH'S ANSWER. A DEAD SEEK IS NEVER QUEUED, RE-QUEUED OR SENT TO matchGame
	const live = new Set(); // { playerId, socketId }
	const queued = new Map(); // playerId -> THE TOKEN OF ITS QUEUED OR IN-FLIGHT SEEK
	let ticking = false;

	function kill(token) {
		if (queued.get(token.playerId) === token) { queued.delete(token.playerId); }
		return live.delete(token);
	}

	/**
	 * @description Queues the socket's player on a clock. Answers 400 bad clock, 401 expired, 409 friend game open (without replace),
	 * 429 with wait_ms while the player waits out the games they let abort (#578),
	 * 503 rating read failed or the open friend game couldn't be forfeited
	 * @param  {[object]} socket
	 * @param  {[object]} timeControl [{ initial, increment } from the client]
	 * @param  {[function]} ack
	 * @param  {[boolean]} replace [true forfeits the player's open friend game first (the client's second press), as an invite's replace_current]
	 */
	async function seek(socket, timeControl, ack, replace = false) {
		if (typeof ack != "function") { return; }
		const control = readTimeControl(timeControl);
		if (!control) { return ack({ status: 400 }); }
		if (Date.now() >= socket.data.expiresAt) { return ack({ status: 401 }); }
		const waitMs = seekWait(socket.data.playerId);
		if (waitMs > 0) { return ack({ status: 429, wait_ms: waitMs }); }
		const token = { playerId: socket.data.playerId, socketId: socket.id };
		live.add(token);
		let mine;
		try {
			mine = await myGames(socket);
		} catch (err) {}
		if (!live.has(token)) { return ack({ status: 200 }); } // CANCELLED OR DROPPED DURING THE READ: NOTHING QUEUED
		if (!mine) { live.delete(token); return ack({ status: 503 }); }
		if (mine.friendGameId && !replace) { live.delete(token); return ack({ status: 409, game_id: mine.friendGameId, open: true }); }
		if (mine.friendGameId) {
			let closed = false;
			try {
				closed = await forfeitFriend(socket, mine.friendGame);
			} catch (err) {}
			if (!closed) { live.delete(token); return ack({ status: 503 }); }
			if (!live.has(token)) { return ack({ status: 200 }); } // CANCELLED OR DROPPED DURING THE FORFEIT: THE GAME IS GONE, NOTHING QUEUED
		}
		const replaced = queue.add({ playerId: token.playerId, socketId: token.socketId, rating: mine.rating, timeControl: control });
		const older = queued.get(token.playerId);
		if (older) { kill(older); }
		if (older && !replaced && older.socketId !== socket.id) { emitToSocket(older.socketId, "seek-ended", { reason: "replaced" }); } // ITS PAIR WAS IN FLIGHT, SO THE QUEUE HAD NOTHING TO REPLACE
		queued.set(token.playerId, token);
		if (replaced && replaced.socketId !== socket.id) { emitToSocket(replaced.socketId, "seek-ended", { reason: "replaced" }); }
		ack({ status: 200 });
	}

	/**
	 * @description Removes this socket's seek, never another tab's
	 * @param  {[object]} socket
	 * @param  {[function]} ack
	 */
	function cancel(socket, ack) {
		drop(socket);
		if (typeof ack == "function") { ack({ status: 200 }); }
	}

	/**
	 * @description Kills the socket's seeks, also one being read or whose match is in flight (the disconnect handler)
	 * @param  {[object]} socket
	 */
	function drop(socket) {
		for (const token of live) {
			if (token.socketId === socket.id) { kill(token); }
		}
		queue.removeSocket(socket.id);
	}

	// PUTS A LIVE SEEK BACK AT ITS OLD since
	function requeue({ entry, token }) {
		if (live.has(token)) { queue.add(entry); }
	}

	// A MATCH WITH NO ANSWER MAY HAVE MADE THE GAME (#576): READ IT BACK AS THE MATCH. A READ THAT FAILS STILL REDRAWS BOTH HOMES, SO A GAME THERE SHOWS
	async function madeAnyway(a, b) {
		try {
			const gameData = await savedMatch([a.entry, b.entry]);
			return gameData ? { status: 200, game_data: gameData } : null;
		} catch (err) {
			console.log(`Match read-back for ${a.entry.playerId} & ${b.entry.playerId} failed: ${err?.message}`);
			for (const { entry } of [a, b]) { emitToPlayer(entry.playerId, "games", {}); }
			return null;
		}
	}

	async function match(a, b) {
		const ended = (seeker, reason) => { if (kill(seeker.token)) { emitToSocket(seeker.entry.socketId, "seek-ended", { reason }); } };
		let response;
		try {
			response = await matchGame([a.entry.playerId, b.entry.playerId], a.entry.timeControl);
		} catch (err) {
			console.log(`Match for ${a.entry.playerId} & ${b.entry.playerId} failed: ${err?.message}`);
			if (err?.unanswered) { response = await madeAnyway(a, b); }
		}
		if (response?.status === 200 && response.game_data) {
			for (const { entry } of [a, b]) {
				if (queued.has(entry.playerId)) { kill(queued.get(entry.playerId)); } // ALSO A NEWER SEEK: THEY ARE IN A GAME NOW
				queue.remove(entry.playerId);
			}
			queue.played(a.entry.playerId, b.entry.playerId);
			onMatched(response.game_data);
			for (const { entry } of [a, b]) { emitToPlayer(entry.playerId, "matched", { game_id: response.game_data.game_id }); }
		} else if (response?.status === 409 && response.busy?.length) {
			for (const seeker of [a, b]) { response.busy.includes(seeker.entry.playerId) ? ended(seeker, "busy") : requeue(seeker); }
		} else if (response?.status === 404 && response.missing?.length) { // A ROW GONE (DELETE MY DATA WHILE QUEUED): THE OTHER KEEPS WAITING
			for (const seeker of [a, b]) { response.missing.includes(seeker.entry.playerId) ? ended(seeker, "error") : requeue(seeker); }
		} else if (response?.status === 403 && response.blocked) {
			queue.unpairable(a.entry.playerId, b.entry.playerId);
			requeue(a);
			requeue(b);
		} else {
			ended(a, "error");
			ended(b, "error");
		}
	}

	/**
	 * @description Asks the data service for a game for each pair the queue finds, one pair at a time. A call while one runs returns at once. Never throws
	 */
	async function tick() {
		if (ticking) { return; }
		ticking = true;
		try {
			// EACH ENTRY KEEPS THE TOKEN IT LEFT THE QUEUE WITH, SO A CANCEL BEFORE ITS PAIR'S TURN COUNTS
			const found = queue.pairs().map((pair) => pair.map((entry) => ({ entry, token: queued.get(entry.playerId) })));
			for (const [a, b] of found) {
				try {
					if (live.has(a.token) && live.has(b.token)) {
						await match(a, b);
					} else {
						requeue(a);
						requeue(b);
					}
				} catch (err) {
					console.log(`Seek tick failed: ${err?.message}`); // AN EMIT OR onMatched THAT THREW
				}
			}
		} catch (err) {
			console.log(`Seek tick failed: ${err?.message}`);
		} finally {
			ticking = false;
		}
	}

	return { seek, cancel, drop, tick };
}

module.exports = { createSeeks };
