/*
 *  chatLimits.js  --  chess server
 *	Chat Flood Limits
 *  Per player & in memory (one chess server): a second between messages, 8 in 20 seconds, & not the same text as your last within 30 seconds.
 *  Only a message that passes is recorded, so a refused one doesn't count against the player
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const GAP_MS = 1000;
const WINDOW = { count: 8, ms: 20000 };
const REPEAT_MS = 30000;
const MAX_PLAYERS = 1000; // PAST THIS, PLAYERS SILENT FOR REPEAT_MS ARE DROPPED (EVERY LIMIT HAS RUN OUT FOR THEM)

/* ---------------------------------------------------------------- */
// Create Chat Limits
/* ---------------------------------------------------------------- */
/**
 * @description Makes the limits. check() answers null & records the message, or the 429 to send back
 * @param  {[function]} now [the clock in epoch ms, a test passes its own]
 * @return {[object]} limits [{ check(playerId, text) -> null | { status: 429, message }, players: the Map, for tests }]
 */
function createChatLimits(now = Date.now) {
	const players = new Map(); // PLAYER ID -> { times: [epoch ms in the window], text: last text, at: its time }

	function check(playerId, text) {
		const at = now();
		const entry = players.get(playerId) || { times: [], text: null, at: 0 };
		const times = entry.times.filter((time) => at - time < WINDOW.ms);
		if (times.length && at - times[times.length - 1] < GAP_MS) { return { status: 429, message: "Slow down" }; }
		if (times.length >= WINDOW.count) { return { status: 429, message: "Slow down" }; }
		if (entry.text === text && at - entry.at < REPEAT_MS) { return { status: 429, message: "You already said that" }; }
		players.set(playerId, { times: [...times, at], text, at });
		if (players.size > MAX_PLAYERS) {
			for (const [id, { at: last }] of players) { if (at - last >= REPEAT_MS) { players.delete(id); } }
		}
		return null;
	}

	return { check, players };
}

module.exports = { createChatLimits, GAP_MS, WINDOW, REPEAT_MS }; // THE CLIENT HOLDS SEND BY THE SAME LIMITS (client gameplay/chat/rules.js sendWait, ITS TESTS CHECK THEY MATCH)
