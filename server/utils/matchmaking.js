/*
 *  matchmaking.js  --  chess server
 *	Matchmaking Queue (#86)
 *  In-memory seekers, one entry per player. pairs() matches seekers on the same clock whose ratings are within a window
 *  that widens the longer they wait. No sockets, no I/O, no timers: the caller ticks it and injects now in tests
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const WINDOW_START = 100; // RATING POINTS
const WINDOW_STEP = 50; // RATING POINTS ADDED EVERY WINDOW_STEP_MS
const WINDOW_STEP_MS = 5000;
const REPEAT_WAIT_MS = 20000; // ms BOTH LAST OPPONENTS WAIT BEFORE THEY CAN MEET AGAIN
const MEMORY_MS = 3600000; // ms A LAST OPPONENT OR AN UNPAIRABLE PAIR IS KEPT, THEN pairs() DROPS IT (issue 583). A BLOCK STILL IN FORCE IS LEARNED AGAIN FROM THE NEXT REFUSED MATCH

/**
 * @description The rating difference a seeker accepts after waiting waitedMs
 * @param  {[number]} waitedMs [ms in the queue]
 * @return {[number]} [rating points]
 */
function ratingWindow(waitedMs) {
	return WINDOW_START + WINDOW_STEP * Math.floor(waitedMs / WINDOW_STEP_MS);
}

/* ---------------------------------------------------------------- */
// Queue
/* ---------------------------------------------------------------- */

const pairKey = (idA, idB) => JSON.stringify([idA, idB].sort());

/**
 * @description A new empty queue
 * @param  {[function]} now [ms clock, a fake in tests]
 * @return {[object]} [{ add, remove, removeSocket, has, size, pairs, played, unpairable, remembered }]
 */
function createQueue({ now = Date.now } = {}) {
	const entries = new Map(); // playerId -> { playerId, socketId, rating, timeControl, since }
	const lastOpponent = new Map(); // playerId -> { playerId, at }
	const blocked = new Map(); // pairKey -> at

	function add({ playerId, socketId, rating, timeControl, since = now() }) {
		const replaced = entries.get(playerId) ?? null;
		entries.delete(playerId); // A RE-SEEK GOES TO THE BACK OF THE MAP
		entries.set(playerId, { playerId, socketId, rating, timeControl, since });
		return replaced;
	}

	function remove(playerId) {
		const entry = entries.get(playerId) ?? null;
		entries.delete(playerId);
		return entry;
	}

	function removeSocket(socketId) {
		for (const entry of entries.values()) {
			if (entry.socketId === socketId) { return remove(entry.playerId); }
		}
		return null;
	}

	function canPair(a, b, t) {
		if (blocked.has(pairKey(a.playerId, b.playerId))) { return false; }
		const repeat = lastOpponent.get(a.playerId)?.playerId === b.playerId || lastOpponent.get(b.playerId)?.playerId === a.playerId;
		if (repeat && (t - a.since < REPEAT_WAIT_MS || t - b.since < REPEAT_WAIT_MS)) { return false; }
		return Math.abs(a.rating - b.rating) <= Math.max(ratingWindow(t - a.since), ratingWindow(t - b.since));
	}

	/**
	 * @description Drops last opponents & unpairable pairs older than MEMORY_MS, so the maps don't grow until a restart
	 */
	function forget(t) {
		for (const [playerId, last] of lastOpponent) { if (t - last.at >= MEMORY_MS) { lastOpponent.delete(playerId); } }
		for (const [key, at] of blocked) { if (t - at >= MEMORY_MS) { blocked.delete(key); } }
	}

	function pairs() {
		const t = now();
		forget(t); // EACH TICK
		const byClock = new Map(); // "initial+increment" -> [entry]
		for (const entry of entries.values()) {
			const key = `${entry.timeControl.initial}+${entry.timeControl.increment}`;
			if (!byClock.has(key)) { byClock.set(key, []); }
			byClock.get(key).push(entry);
		}
		const found = [];
		for (const seekers of byClock.values()) {
			seekers.sort((x, y) => x.since - y.since); // OLDEST FIRST
			const taken = new Set();
			for (const a of seekers) {
				if (taken.has(a)) { continue; }
				let best = null;
				for (const b of seekers) {
					if (b === a || taken.has(b) || !canPair(a, b, t)) { continue; }
					const gap = Math.abs(a.rating - b.rating);
					const bestGap = best && Math.abs(a.rating - best.rating);
					if (!best || gap < bestGap || (gap === bestGap && b.since < best.since)) { best = b; }
				}
				if (!best) { continue; }
				taken.add(a).add(best);
				entries.delete(a.playerId);
				entries.delete(best.playerId);
				found.push([a, best]);
			}
		}
		return found;
	}

	return {
		add,
		remove,
		removeSocket,
		has: (playerId) => entries.has(playerId),
		size: () => entries.size,
		pairs,
		played(idA, idB) { const at = now(); lastOpponent.set(idA, { playerId: idB, at }); lastOpponent.set(idB, { playerId: idA, at }); },
		unpairable(idA, idB) { blocked.set(pairKey(idA, idB), now()); },
		remembered: () => lastOpponent.size + blocked.size, // TESTS
	};
}

module.exports = { WINDOW_START, WINDOW_STEP, WINDOW_STEP_MS, REPEAT_WAIT_MS, MEMORY_MS, ratingWindow, createQueue };
