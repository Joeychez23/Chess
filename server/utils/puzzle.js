/*
 *  puzzle.js  --  chess server
 *	Puzzles
 *  Checks a player's move in a puzzle with chess.js: the listed move or any other checkmate is right, and what the browser is sent
 *  never holds the solution past the opponent's first move
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Chess } = require("chess.js");

const INVALID = { state: "invalid" };
const SQUARE = /^[a-h][1-8]$/;
const PROMOTIONS = ["q", "r", "b", "n"];

/* ---------------------------------------------------------------- */
// Puzzles
/* ---------------------------------------------------------------- */

/**
 * @description A puzzle as the browser gets it: the opponent's first move and how many moves the player must find
 * @param  {[object]} puzzle [{ id, fen, moves: [uci], rating, themes, url }]
 * @return {[object]} puzzle [{ id, fen, first, rating, themes, url, moves }]
 */
function publicPuzzle(puzzle) {
	const { id, fen, moves, rating, themes, url } = puzzle;
	return { id, fen, first: moves[0], rating, themes, url, moves: Math.floor(moves.length / 2) };
}

/**
 * @description Checks the player's answer to moves[ply], in the position after moves[0 .. ply-1]
 * @param  {[object]} puzzle [{ fen, moves: [uci] }]
 * @param  {[number]} ply [an odd index of moves]
 * @param  {[object]} move [{ from, to, promotion? }]
 * @return {[object]} result [{ state: "invalid" } | { state: "wrong", best } | { state: "right", reply, done }]
 */
function checkMove(puzzle, ply, move) {
	const { fen, moves } = puzzle || {};
	if (!Array.isArray(moves) || !Number.isInteger(ply) || ply % 2 !== 1 || ply >= moves.length) return { ...INVALID }; // A DAMAGED PUZZLE IS INVALID TOO
	const chess = new Chess();
	let played;
	try {
		chess.load(fen);
		for (const uci of moves.slice(0, ply)) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
		played = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
	} catch {
		return { ...INVALID }; // chess.js THROWS ON A BAD FEN OR AN ILLEGAL MOVE
	}
	if (played.from + played.to + (played.promotion || "") === moves[ply]) {
		const reply = moves[ply + 1] ?? null;
		try {
			if (reply) chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] }); // A REPLY THAT ISN'T LEGAL IS NEVER SENT
		} catch {
			return { ...INVALID };
		}
		return { state: "right", reply, done: ply + 1 >= moves.length };
	}
	if (chess.isCheckmate()) return { state: "right", reply: null, done: true };
	return { state: "wrong", best: moves[ply] };
}

/**
 * @description A move body a puzzle or a gauntlet box can check: an odd ply above 0, from & to squares,
 * and a promotion piece or none
 * @param  {[object]} body [req.body: { ply, from, to, promotion }]
 * @return {[boolean]} isMove
 */
function isPuzzleMove(body) {
	return !!body && typeof body == "object" && !Array.isArray(body)
		&& Number.isInteger(body.ply) && body.ply > 0 && body.ply % 2 == 1
		&& typeof body.from == "string" && SQUARE.test(body.from) && typeof body.to == "string" && SQUARE.test(body.to)
		&& (body.promotion === undefined || PROMOTIONS.includes(body.promotion));
}

module.exports = { publicPuzzle, checkMove, isPuzzleMove };
