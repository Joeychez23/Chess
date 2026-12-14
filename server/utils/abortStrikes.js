/*
 *  abortStrikes.js  --  chess server
 *	Abort Strikes (#578)
 *  A matched online game with no first move aborts at no cost, so a player could seek & never move over and over. Each abort
 *  where the player was the side to move is a strike: their next seek waits ABORT_WAIT_MS, doubled per strike. Getting a matched
 *  game past both first moves clears them. In memory, like the seek queue: a restart forgets every strike
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { abortAt, turnColor } = require("./plainItems.js");

const ABORT_WAIT_MS = 30000; // THE WAIT AFTER THE FIRST STRIKE, DOUBLED BY EACH ONE AFTER
const ABORT_WAIT_MAX_MS = 15 * 60000;
const ABORT_FORGET_MS = 60 * 60000; // STRIKES ARE DROPPED THIS LONG AFTER THE LAST ONE, SO THE MAP DOESN'T KEEP PLAYERS WHO LEFT

/**
 * @description A new empty strike list
 * @param  {[function]} now [ms clock, a fake in tests]
 * @return {[object]} [{ aborted, pastFirstMoves, waitMs, reset }]
 */
function createAbortStrikes({ now = Date.now } = {}) {
	const strikes = new Map(); // playerId -> { count, at, gameId }

	/**
	 * @description A player's strike while it counts: one ABORT_FORGET_MS old is dropped, so the map doesn't keep players who left
	 * @param  {[string]} playerId
	 * @param  {[number]} t [now()]
	 * @return {[object]} strike [{ count, at, gameId }, undefined when none]
	 */
	function current(playerId, t) {
		const strike = strikes.get(playerId);
		if (strike && t - strike.at >= ABORT_FORGET_MS) {
			strikes.delete(playerId);
			return undefined;
		}
		return strike;
	}

	/**
	 * @description Counts an aborted game against its side to move. The same game told twice (the timer & a read) counts once
	 * @param  {[object]} gameData [the closed game, plain: game_id, game_board, white_player_id, black_player_id]
	 */
	function aborted(gameData) {
		const t = now();
		for (const id of strikes.keys()) { current(id, t); }
		if (!gameData.game_board) { return; } // NO BOARD, NO SIDE TO MOVE (EVERY CLOSED ITEM THE DATA SERVICE SENDS HAS ONE)
		const playerId = gameData[turnColor(gameData) == "b" ? "black_player_id" : "white_player_id"];
		const strike = strikes.get(playerId);
		if (!playerId || strike?.gameId === gameData.game_id) { return; }
		strikes.set(playerId, { count: (strike?.count || 0) + 1, at: t, gameId: gameData.game_id });
	}

	/**
	 * @description Clears both players' strikes once their matched game is past both first moves (it can no longer abort)
	 * @param  {[object]} gameData [the game after a saved move, plain]
	 */
	function pastFirstMoves(gameData) {
		if (!gameData?.online || abortAt(gameData) !== null) { return; }
		strikes.delete(gameData.white_player_id);
		strikes.delete(gameData.black_player_id);
	}

	/**
	 * @description How long a player's next seek still has to wait
	 * @param  {[string]} playerId
	 * @return {[number]} ms [0 when they can seek]
	 */
	function waitMs(playerId) {
		const t = now();
		const strike = current(playerId, t);
		if (!strike) { return 0; }
		return Math.max(0, strike.at + Math.min(ABORT_WAIT_MS * 2 ** (strike.count - 1), ABORT_WAIT_MAX_MS) - t);
	}

	/**
	 * @description Forgets every strike (the tests' reset)
	 */
	function reset() {
		strikes.clear();
	}

	return { aborted, pastFirstMoves, waitMs, reset };
}

module.exports = { ABORT_WAIT_MS, ABORT_WAIT_MAX_MS, ABORT_FORGET_MS, createAbortStrikes, abortStrikes: createAbortStrikes() };
