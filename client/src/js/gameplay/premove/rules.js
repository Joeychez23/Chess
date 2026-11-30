/*
 *  rules.js  --  chess frontend
 *	Premove Rules (#82)
 *	A premove is one move queued on the opponent's turn. When one can be queued, where a piece can be premoved (its shape on an
 *	empty board: the commonest premove is a recapture onto a square the player's own piece stands on now, which no legal move list
 *	has) & whether the queued move plays in the position that arrived. No page state, the client tests run it
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { Chess } = require("chess.js");

const KNIGHT_JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const LINES = { b: DIAGONAL, r: STRAIGHT, q: [...STRAIGHT, ...DIAGONAL] };

/* ---------------------------------------------------------------- */
// Premove Open
/* ---------------------------------------------------------------- */
/**
 * @description Whether the player may queue a premove: the game is going on a board they play on, it's the opponent's turn on the
 * drawn board & nothing of theirs is still moving. The moment their own move is being saved counts (the drawn board already has it)
 * @param  {[object]} state [{ turn: the drawn board's side to move, playerColor, over: the game ended, readOnly: a replay or a
 * spectator's board, cards: a Chess Cards game, loading: a new board is loading (restart & rematch), playerSliding: one of the
 * player's pieces is sliding }]
 * @return {[boolean]} open
 */
function premoveOpen({ turn, playerColor, over, readOnly, cards, loading, playerSliding }) {
	if (over || readOnly || cards || loading || playerSliding) { return false; }
	return Boolean(playerColor) && Boolean(turn) && turn !== playerColor;
}

/* ---------------------------------------------------------------- */
// Premove Targets
/* ---------------------------------------------------------------- */
/**
 * @description The squares a piece may be premoved to: where its shape reaches on an empty board. Knights jump, bishops, rooks &
 * queens run their whole lines (the pieces in the way may be gone by then), a king steps one square or, from its home square, two
 * sideways (castling), a pawn goes one forward, two from its start rank, or one diagonally forward. premoveNow() is the real check
 * @param  {[object]} piece [{ type: "p" | "n" | "b" | "r" | "q" | "k", color: "w" | "b" }]
 * @param  {[string]} square [where it stands, "e2"]
 * @return {[array]} squares [never its own square, never off the board]
 */
function premoveTargets({ type, color }, square) {
	const file = square.charCodeAt(0) - 97; // THE a FILE IS 0
	const rank = Number(square[1]) - 1; // RANK 1 IS 0
	const steps = [];
	if (type == "n") { steps.push(...KNIGHT_JUMPS); }
	if (LINES[type]) {
		for (const [x, y] of LINES[type]) {
			for (let n = 1; n < 8; n++) { steps.push([x * n, y * n]); }
		}
	}
	if (type == "k") {
		steps.push(...STRAIGHT, ...DIAGONAL);
		if (square == (color == "w" ? "e1" : "e8")) { steps.push([2, 0], [-2, 0]); } // CASTLING
	}
	if (type == "p") {
		const up = color == "w" ? 1 : -1;
		steps.push([0, up], [1, up], [-1, up]);
		if (rank == (color == "w" ? 1 : 6)) { steps.push([0, up * 2]); }
	}
	return steps.map(([x, y]) => [file + x, rank + y])
		.filter(([x, y]) => x >= 0 && x < 8 && y >= 0 && y < 8)
		.map(([x, y]) => String.fromCharCode(97 + x) + (y + 1));
}

/* ---------------------------------------------------------------- */
// Premove Now
/* ---------------------------------------------------------------- */
/**
 * @description The queued move when it can be played in the position that arrived, checked with chess.js like any move.
 * A pawn reaching the last rank needs the piece that was picked when it was queued
 * @param  {[string]} fen [the board after the opponent's move, the player to move]
 * @param  {[object]} premove [{ from, to, promotion (only for a pawn reaching the last rank) }]
 * @return {[object]} move [{ from, to, promotion (when it promoted) }, null when it can't be played]
 */
function premoveNow(fen, premove) {
	if (!premove) { return null; }
	try {
		const played = new Chess(fen).move({ from: premove.from, to: premove.to, promotion: premove.promotion }); // THROWS IF IT'S NOT LEGAL
		if (played.promotion && !premove.promotion) { return null; } // chess.js PICKS A PIECE ITSELF WHEN NONE IS GIVEN
		return played.promotion ? { from: played.from, to: played.to, promotion: played.promotion } : { from: played.from, to: played.to };
	} catch { return null; }
}


module.exports = { premoveOpen, premoveTargets, premoveNow };
