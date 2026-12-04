/*
 *  uci.js  --  chess frontend
 *	Engine UCI Text
 *	The commands the analysis board sends Stockfish & the info/bestmove lines it reads back, its scores turned to White's side
 *	& written out, & a line's UCI moves in SAN. No DOM & no worker, the tests run it
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { Chess } = require("chess.js");

const DEFAULT_DEPTH = 20; // HOW DEEP EACH POSITION IS SEARCHED UNTIL THE PLAYER PICKS ANOTHER MAX DEPTH (play.html #engineLimit)
const LINES = 3; // HOW MANY BEST LINES THE ENGINE KEEPS (MultiPV)

/* ---------------------------------------------------------------- */
// Commands
/* ---------------------------------------------------------------- */
/**
 * @description The commands that start the engine, once per worker
 * @param  {[number]} threads [the threaded build's threads, 1 for the single-threaded build (no Threads option)]
 * @return {[array]} commands [UCI text lines]
 */
function setupCommands(threads = 1) {
	return ["uci", ...(threads > 1 ? [`setoption name Threads value ${threads}`] : []), `setoption name MultiPV value ${LINES}`, "isready"];
}

/**
 * @description The commands that search one position
 * @param  {[string]} fen [the position]
 * @param  {[number]} depth [the deepest the search goes, null: until stopped]
 * @return {[array]} commands [UCI text lines]
 */
function searchCommands(fen, depth = DEFAULT_DEPTH) {
	return [`position fen ${fen}`, depth ? `go depth ${depth}` : "go infinite"];
}

/* ---------------------------------------------------------------- */
// Reading
/* ---------------------------------------------------------------- */
/**
 * @description Reads one engine info line with a finished score
 * @param  {[string]} text [one line from the engine]
 * @return {[object]} info [{ multipv, depth, cp?, mate?, pv }, null for any other line (info string, currmove, a bound score)]
 */
function parseInfo(text) {
	const words = String(text).trim().split(/\s+/);
	if (words[0] !== "info") { return null; }
	const depth = words.indexOf("depth");
	const score = words.indexOf("score");
	const pv = words.indexOf("pv");
	if (depth < 0 || score < 0 || pv < 0) { return null; }
	const kind = words[score + 1];
	const value = Number(words[score + 2]);
	if ((kind !== "cp" && kind !== "mate") || !Number.isFinite(value)) { return null; }
	if (words[score + 3] === "lowerbound" || words[score + 3] === "upperbound") { return null; } // NOT THE LINE'S REAL SCORE YET
	const multipv = words.indexOf("multipv");
	return { multipv: multipv < 0 ? 1 : Number(words[multipv + 1]), depth: Number(words[depth + 1]), [kind]: value, pv: words.slice(pv + 1) };
}

/**
 * @description Reads the engine's bestmove line, which ends a search
 * @param  {[string]} text [one line from the engine]
 * @return {[string]} move [the UCI move, null for bestmove (none), undefined when the line isn't a bestmove]
 */
function parseBestMove(text) {
	const words = String(text).trim().split(/\s+/);
	if (words[0] !== "bestmove") { return undefined; }
	return words[1] && words[1] !== "(none)" ? words[1] : null;
}

/* ---------------------------------------------------------------- */
// Scores
/* ---------------------------------------------------------------- */
/**
 * @description Turns a score from the side to move's view to White's
 * @param  {[object]} info [{ cp? | mate? }]
 * @param  {[string]} turn ["w" | "b", the side to move]
 * @return {[object]} score [{ cp } or { mate }, White's]
 */
function whiteScore(info, turn) {
	const sign = turn === "b" ? -1 : 1;
	return info.mate !== undefined ? { mate: sign * info.mate } : { cp: sign * info.cp };
}

/**
 * @description White's chance to win from a score, for the evaluation bar
 * @param  {[object]} score [{ cp } or { mate }, White's]
 * @return {[number]} chance [0-100, rounded]
 */
function winChance(score) {
	if (score.mate !== undefined) { return score.mate > 0 ? 100 : 0; }
	return Math.round(50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1));
}

/**
 * @description Writes a score like a chess score
 * @param  {[object]} score [{ cp } or { mate }, White's]
 * @return {[string]} text ["+0.34", "-1.20", "0.00", "#3", "#-2"]
 */
function scoreText(score) {
	if (score.mate !== undefined) { return `#${score.mate}`; }
	if (!score.cp) { return "0.00"; } // NO SIGN, & NEVER -0.00
	return `${score.cp > 0 ? "+" : "-"}${(Math.abs(score.cp) / 100).toFixed(2)}`;
}

/* ---------------------------------------------------------------- */
// Lines
/* ---------------------------------------------------------------- */
/**
 * @description Plays a line's UCI moves from a position & writes them in SAN; stops quietly at the first move that isn't legal
 * (a line the engine found for an older position)
 * @param  {[string]} fen [the position the line starts from]
 * @param  {[array]} pv [the line's UCI moves]
 * @param  {[number]} max [the most moves written]
 * @return {[object]} line [{ sans, first }: first is the first move's { from, to, promotion }, null when it isn't legal]
 */
function pvSan(fen, pv, max = 8) {
	const chess = new Chess(fen);
	const sans = [];
	let first = null;
	for (const uci of pv.slice(0, max)) {
		const move = { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined };
		try { sans.push(chess.move(move).san); } catch { break; } // CHESS.JS THROWS ON AN ILLEGAL MOVE
		if (!first) { first = move; }
	}
	return { sans, first };
}

module.exports = { DEFAULT_DEPTH, LINES, setupCommands, searchCommands, parseInfo, parseBestMove, whiteScore, winChance, scoreText, pvSan };
