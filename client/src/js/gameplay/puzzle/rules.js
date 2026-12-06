/*
 *  rules.js  --  chess frontend
 *	Puzzle Rules
 *	The puzzle page's rules with no DOM (/puzzles, #135): UCI moves & the player's side. The board (puzzle/board.js) & the page
 *	use them, the tests run them on stubs
 *
 */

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

module.exports = { fromUci, playerColor };
