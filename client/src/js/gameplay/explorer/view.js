/*
 *  view.js  --  chess frontend
 *	Explorer View
 *	What the opening explorer panel draws from an answer: the move rows & their percents, the game counts, a row's move on the board,
 *	whether it's the game's own, when to ask about a position & the result bar's label. Pure, no page state
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { Chess } = require("chess.js");

/* ---------------------------------------------------------------- */
// Rows & counts
/* ---------------------------------------------------------------- */
/**
 * @description Whole percents of three counts that always add to 100, by largest remainder
 * @param  {[array]} counts [white, draws, black, total above 0]
 * @return {[array]} percents [white, draws, black]
 */
function percents(counts) {
	const total = counts[0] + counts[1] + counts[2];
	const exact = counts.map((count) => count * 100 / total);
	const whole = exact.map(Math.floor);
	const order = [0, 1, 2].sort((a, b) => (exact[b] - whole[b]) - (exact[a] - whole[a])); // A TIE KEEPS WHITE, DRAWS, BLACK
	const short = 100 - whole[0] - whole[1] - whole[2];
	for (let i = 0; i < short; i++) { whole[order[i]]++; }
	return whole;
}

/**
 * @description The panel's move rows
 * @param  {[object]} answer [{ white, draws, black, moves: [{ san, white, draws, black }] }]
 * @return {[array]} rows [{ san, games, white, draws, black }, the last three whole percents, moves with no games left out]
 */
function explorerRows(answer) {
	return answer.moves.filter((move) => move.white + move.draws + move.black > 0).map((move) => {
		const [white, draws, black] = percents([move.white, move.draws, move.black]);
		return { san: move.san, games: move.white + move.draws + move.black, white, draws, black };
	});
}

const COMPACT = new Intl.NumberFormat("en", { notation: "compact", maximumSignificantDigits: 3 }); // THE SAME IN EVERY LANGUAGE, LIKE THE MOVES

/**
 * @description A game count, shortened
 * @param  {[number]} n [games]
 * @return {[string]} text ["958", "12.4K", "432K", "3M", "6.12B": three digits, rounded]
 */
function gamesText(n) {
	return COMPACT.format(n);
}

/* ---------------------------------------------------------------- */
// Moves & asking
/* ---------------------------------------------------------------- */
/**
 * @description A row's move as squares for the board
 * @param  {[string]} fen [the position]
 * @param  {[string]} san [the move]
 * @return {[object]} move [{ from, to, promotion: lowercase piece letter or undefined, after: the FEN it leads to }, null when the SAN is not legal there or the FEN is broken]
 */
function moveFor(fen, san) {
	try {
		const move = new Chess(fen).move(san);
		return move ? { from: move.from, to: move.to, promotion: move.promotion, after: move.after } : null;
	} catch (e) {
		return null; // CHESS.JS THROWS ON A BROKEN FEN OR AN ILLEGAL MOVE
	}
}

/**
 * @description Is a row's move the one a replay played? A promotion only with the piece it promoted to
 * @param  {[object]} played [a replay position's move (replay/positions.js), null at the start, undefined past the end]
 * @param  {[object]} move [moveFor()'s]
 * @return {[boolean]}
 */
function sameMove(played, move) {
	return Boolean(played) && played.from === move.from && played.to === move.to && (played.promotion || undefined) === move.promotion;
}

/**
 * @description Whether to ask about a position in the line: nothing after the first position with no games can have any
 * @param  {[number]} emptyFrom [index of the first position with no games, or null]
 * @param  {[number]} index [of the position]
 * @return {[boolean]} ask
 */
function shouldAsk(emptyFrom, index) {
	return emptyFrom === null || index <= emptyFrom;
}

/**
 * @description The result bar's aria-label
 * @param  {[object]} row [{ white, draws, black } percents]
 * @param  {[function]} t [i18n t(text, values)]
 * @return {[string]} label ["White 45%, draws 33%, Black 22%"]
 */
function barLabel(row, t) {
	return t("White {white}%, draws {draws}%, Black {black}%", { white: row.white, draws: row.draws, black: row.black });
}

module.exports = { explorerRows, gamesText, moveFor, sameMove, shouldAsk, barLabel };
