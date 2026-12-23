/*
 *  line.js  --  chess frontend
 *	Analysis Line
 *	The moves on the analysis board (/analysis): every position from a start, the one shown (index) & what a played move, a FEN or a
 *	PGN does to them, & the main line as a PGN. The line is one way through a tree that keeps the side lines (freeboard/tree.js). Positions
 *	come from the replay's buildPositions, so they face like a played game. No page state, lines are never changed in place
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { Chess, DEFAULT_POSITION } = require("chess.js"); // SAME VERSION AS THE SERVER
const { legalStartFen } = require("../../../../../server/utils/validate.js"); // THE SERVER'S START POSITION RULES
const { writePgn, pgnDate } = require("../../../../../server/utils/pgn.js"); // THE GAME DOWNLOAD'S PGN WRITER
const { buildPositions } = require("../replay/positions.js");
const { chain, mainLine, lineAt, grow, withoutComments, addSideLines } = require("./tree.js");

const MAX_INPUT = 20000; // CHARACTERS OF A PASTED FEN OR PGN

/* ---------------------------------------------------------------- */
// Lines
/* ---------------------------------------------------------------- */
/**
 * @description A legal start position as its full FEN, by the server's legalStartFen: the legality checks of checkStartFen, but a
 * finished position (checkmate or a draw) is kept: the board shows it & isOver reports it
 * @param  {[string]} fen [left out or blank = the standard position]
 * @return {[string]} fen [throws Error("Invalid position") when it isn't a legal position]
 */
function playableFen(fen) {
	if (typeof fen != "string" || !fen.trim()) { return DEFAULT_POSITION; }
	const legal = legalStartFen(fen); // UNREADABLE, KINGS, PAWNS ON RANK 1 OR 8, THE OTHER SIDE IN CHECK
	if (legal.message) { throw new Error("Invalid position"); }
	return legal.fen;
}

/**
 * @description A line with no moves yet
 * @param  {[string]} startFen [left out = the standard position]
 * @return {[object]} line [{ positions, index: 0 }], throws Error("Invalid position") when startFen can't be played from
 */
function newLine(startFen) {
	return { positions: chain(buildPositions([], playableFen(startFen))), index: 0 };
}

/**
 * @description A line from a game's moves
 * @param  {[array]} sans [SAN moves]
 * @param  {[string]} startFen [left out = the standard position]
 * @param  {[number]} ply [the position shown, truncated & clamped to the line, left out or NaN = the last one]
 * @return {[object]} line [{ positions, index }], throws when a move can't be played
 */
function lineFromMoves(sans, startFen, ply) {
	const positions = chain(buildPositions(sans, playableFen(startFen)));
	const last = positions.length - 1;
	const whole = Math.trunc(ply); // NaN WHEN LEFT OUT OR NOT A NUMBER
	const index = Number.isNaN(whole) ? last : Math.max(0, Math.min(last, whole));
	return { positions, index };
}

/**
 * @description Plays a move at the position shown. A move already played there only steps into it, a new one is the main line's next or starts a side line
 * @param  {[object]} line [{ positions, index }]
 * @param  {[object]} move [{ from, to, promotion? }]
 * @return {[object]} line [a new line, null when the move isn't legal there]
 */
function playMove(line, { from, to, promotion }) {
	const here = line.positions[line.index];
	const chess = new Chess(here.fen);
	let played;
	try { played = chess.move({ from, to, promotion }); } catch { return null; } // chess.js THROWS ON AN ILLEGAL MOVE
	const path = line.positions.slice(0, line.index + 1);
	const known = here.children.find((child) => child.move.san === played.san);
	return known ? lineAt([...path, known]) : grow(path, buildPositions([played.san], here.fen, here.facing)[1]);
}

/**
 * @description Reads pasted text: one line of 4-6 fields with a "/" in the first is a FEN, anything else a PGN, its side lines too
 * @param  {[string]} text
 * @return {[object]} { line } [at its last position], or { error: "empty" | "tooLong" | "invalid" }
 */
function readInput(text) {
	const trimmed = String(text ?? "").trim();
	if (!trimmed) { return { error: "empty" }; }
	if (trimmed.length > MAX_INPUT) { return { error: "tooLong" }; }
	const fields = trimmed.split(/\s+/);
	try {
		if (!/\n/.test(trimmed) && fields.length >= 4 && fields.length <= 6 && fields[0].includes("/")) { return { line: newLine(trimmed) }; }
		const chess = new Chess();
		const pgn = withoutComments(trimmed);
		chess.loadPgn(pgn); // THROWS ON A BAD PGN OR AN ILLEGAL MOVE
		const headers = chess.getHeaders();
		const start = headers.SetUp === "1" && headers.FEN ? headers.FEN : undefined;
		const line = lineFromMoves(chess.history(), start);
		addSideLines(line.positions[0], pgn);
		return { line };
	} catch {
		return { error: "invalid" };
	}
}

/* ---------------------------------------------------------------- */
// Reads
/* ---------------------------------------------------------------- */
/**
 * @description The line's SAN moves, all of them (not only up to the position shown), a side line's when it's in one
 * @param  {[object]} line
 * @return {[array]} sans
 */
function sans(line) {
	return line.positions.slice(1).map((position) => position.move.san);
}

/**
 * @description The line's start position
 * @param  {[object]} line
 * @return {[string]} fen
 */
function startFen(line) {
	return line.positions[0].fen;
}

/**
 * @description Is the position shown over: checkmate, stalemate or not enough pieces to mate? The fifty-move rule & a repetition are only claims, the board goes on
 * @param  {[object]} line
 * @return {[boolean]}
 */
function isOver(line) {
	const chess = new Chess(line.positions[line.index].fen);
	return chess.isCheckmate() || chess.isStalemate() || chess.isInsufficientMaterial();
}

/**
 * @description The PGN Result of a position: who mated, a draw, or "*" while the game could go on
 * @param  {[string]} fen
 * @return {[string]} result ["1-0", "0-1", "1/2-1/2" or "*"]
 */
function resultAt(fen) {
	const chess = new Chess(fen);
	if (chess.isCheckmate()) { return chess.turn() == "b" ? "1-0" : "0-1"; }
	return chess.isStalemate() || chess.isInsufficientMaterial() ? "1/2-1/2" : "*"; // AS isOver
}

/**
 * @description The whole main line as a PGN, whichever position is shown, without the side lines. Nobody played it, so White & Black stay "?"
 * @param  {[object]} line
 * @param  {[string]} site [the live url]
 * @return {[string]} pgn
 */
function linePgn(line, site) {
	const positions = mainLine(line.positions[0]);
	return writePgn(sans({ positions }), startFen(line), { Event: "Analysis", Site: site, Date: pgnDate(Date.now()), Result: resultAt(positions.at(-1).fen) });
}

module.exports = { newLine, lineFromMoves, playMove, readInput, sans, startFen, isOver, linePgn };
