/*
 *  guestGame.js  --  chess frontend
 *	Guest Game
 *	A guest has one AI game, its id is saved in localStorage (also their player id): the guest page's Play AI & the play page read & save it
 *
 */

const KEY = "GUEST_GAME_ID";

/**
 * @description The guest's saved game id
 * @return {[string]} gameId [null when there's none or storage is blocked]
 */
export function savedGuestGameId() {
	try { return localStorage.getItem(KEY); } catch { return null; } // STORAGE BLOCKED (PRIVATE MODE)
}

/**
 * @description Saves the guest's game id for the next load. Not saved (private mode): the play page makes a new game each load
 * @param  {[string]} gameId [the server's id for their game]
 */
export function saveGuestGameId(gameId) {
	try { localStorage.setItem(KEY, gameId); } catch { } // STORAGE BLOCKED (PRIVATE MODE)
}
