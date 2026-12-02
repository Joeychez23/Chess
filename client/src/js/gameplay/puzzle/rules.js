/*
 *  rules.js  --  chess frontend
 *	Puzzle Rules
 *	The puzzle page's rules with no DOM (/puzzles, #135): UCI moves, the player's side & a guest's progress in localStorage. The
 *	board (puzzle/board.js) & the page use them, the tests run them on stubs
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const PROGRESS_KEY = "PUZZLE_PROGRESS";
const MAX_DONE = 200; // PUZZLE IDS A GUEST KEEPS, THE NEWEST

/* ---------------------------------------------------------------- */
// Moves
/* ---------------------------------------------------------------- */
/**
 * @description A UCI move as the board's move
 * @param  {[string]} uci ["e7e8q"]
 * @return {[object]} { from, to, promotion? } [promotion only when the move has one]
 */
function fromUci(uci) {
	const move = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
	if (uci[4]) { move.promotion = uci[4]; }
	return move;
}

/**
 * @description The player's side: the one not to move in the puzzle's FEN, the opponent moves first
 * @param  {[string]} fen
 * @return {[string]} "w" | "b"
 */
function playerColor(fen) {
	return fen.split(" ")[1] == "w" ? "b" : "w";
}

/* ---------------------------------------------------------------- */
// Guest progress
/* ---------------------------------------------------------------- */
/**
 * @description A guest's puzzle results
 * @param  {[object]} storage [localStorage]
 * @return {[object]} { solved, failed, done: [ids] } [none when missing, unreadable or blocked]
 */
function readProgress(storage) {
	try {
		const saved = JSON.parse(storage.getItem(PROGRESS_KEY));
		const count = (n) => Number.isSafeInteger(n) && n >= 0;
		if (count(saved?.solved) && count(saved.failed) && Array.isArray(saved.done)) {
			return { solved: saved.solved, failed: saved.failed, done: saved.done.filter((id) => typeof id == "string").slice(-MAX_DONE) };
		}
	} catch { } // UNREADABLE OR BLOCKED STORAGE READS AS NONE
	return { solved: 0, failed: 0, done: [] };
}

/**
 * @description Counts a guest's result for a puzzle, once per puzzle
 * @param  {[object]} storage [localStorage]
 * @param  {[string]} id [the puzzle's id]
 * @param  {[boolean]} solved
 * @return {[object]} progress [{ solved, failed, done }, returned even when it can't be saved]
 */
function addProgress(storage, id, solved) {
	const progress = readProgress(storage);
	if (progress.done.includes(id)) { return progress; }
	progress[solved ? "solved" : "failed"]++;
	progress.done = progress.done.concat(id).slice(-MAX_DONE);
	try { storage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { } // A FULL OR BLOCKED STORAGE ONLY LOSES THE COUNT
	return progress;
}

module.exports = { PROGRESS_KEY, MAX_DONE, fromUci, playerColor, readProgress, addProgress };
