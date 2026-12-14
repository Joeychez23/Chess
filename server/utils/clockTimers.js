/*
 *  clockTimers.js  --  chess server
 *	Clock Timers (#126)
 *  One timer per timed game, set to fire LAG_CAP_MS past the moment the side to move runs out, or when an online game's first move is overdue (its abort). It asks the data service to
 *  flag the game, which closes it on time unless a move landed first (the data client tells both players). Timers are re-armed on every read, not by a startup scan
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { flagAt, abortAt } = require("./plainItems.js");
const { LAG_CAP_MS } = require("./games.js");
const dataClient = require("../dataClient.js");

const timers = new Map(); // game_id -> { timer, turnStartedAt }: THE ARMED TIMEOUT & THE TURN IT WAS ARMED FOR

// LOOKED UP ON EACH CALL, SO A TEST'S SWAP OF flagGame IS SEEN
const realDeps = {
	flagGame: (...args) => dataClient.flagGame(...args),
};

/* ---------------------------------------------------------------- */
// Arm
/* ---------------------------------------------------------------- */
const REARM_WAIT = 1000; // ms A RE-ARM FROM fire() WAITS AT LEAST

/**
 * @description Replaces the game's timer with one for its flag, unless the item's turn started before the armed one's. Arms nothing when the game can't flag. The timer is unref'd
 * @param  {[object]} gameData [plain item from the data service, with clock_now]
 * @param  {[object]} deps [{ flagGame }, fakes in tests]
 * @param  {[number]} minDelay [ms the timer waits at least, a re-arm from fire() never spins on a game that came back past its flag]
 */
function armClock(gameData, deps = realDeps, minDelay = 0) {
	const gameId = gameData?.game_id;
	if (!gameId || !gameData.game_board) { return; } // NOT A GAME (A FAILED READ)
	// A STALE READ (#561): AN ITEM FROM BEFORE THE ARMED TURN NEVER REPLACES ITS TIMER. ONE WITHOUT turn_started_at STILL REPLACES IT
	const armed = timers.get(gameId);
	if (armed && gameData.turn_started_at !== undefined && gameData.turn_started_at < armed.turnStartedAt) { return; }
	clearTimeout(armed?.timer);
	timers.delete(gameId);
	const flag = flagAt(gameData);
	const abort = abortAt(gameData); // AN ONLINE GAME'S FIRST MOVES (#132), NO LAG WINDOW
	if ((flag === null && abort === null) || !gameData.clock_now) { return; }
	// RELATIVE TO THE DATA SERVICE'S CLOCK, SO THE TWO MACHINES' CLOCKS NEED NOT AGREE. +50 SO THE READ IS PAST THE WINDOW
	const due = Math.min(flag === null ? Infinity : flag + LAG_CAP_MS, abort === null ? Infinity : abort);
	const delay = Math.max(due - gameData.clock_now + 50, minDelay);
	if (!Number.isFinite(delay)) { return; } // A CLOCK THAT ISN'T A NUMBER
	const timer = setTimeout(() => void fire(gameId, deps), delay);
	timer.unref?.();
	timers.set(gameId, { timer, turnStartedAt: gameData.turn_started_at });
}

/**
 * @description Flags the game (a close on time is told by the data client), or re-arms from the game a move left. Never throws
 * @param  {[string]} gameId
 * @param  {[object]} deps [as armClock]
 */
async function fire(gameId, deps) {
	timers.delete(gameId);
	try {
		const response = await deps.flagGame(gameId);
		if (!response?.timed_out && response?.game_data) { armClock(response.game_data, deps, REARM_WAIT); }
	} catch (err) {
		console.log(`Clock timer for ${gameId} failed: ${err?.message}`); // THE NEXT READ ARMS IT AGAIN
	}
}


module.exports = { armClock, timers };
