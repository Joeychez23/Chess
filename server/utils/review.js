/*
 *  review.js  --  chess server
 *	Game Review
 *  Turns the engine's analysis of every position of a game into move labels & each side's accuracy, the way Lichess does (Advice.scala, AccuracyPercent.scala)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Chess } = require("chess.js");

const MAX_REVIEW_PLIES = 400;
const REVIEW_VERSION = 1;
// LICHESS'S .3 / .2 / .1 ON ITS -1..1 SCALE, ON OUR 0-100 SCALE
const LABEL_THRESHOLDS = [[15, "blunder"], [10, "mistake"], [5, "inaccuracy"]];

/* ---------------------------------------------------------------- */
// Positions
/* ---------------------------------------------------------------- */
/**
 * @description Replays a game's moves: every position's FEN & each move's side and squares
 * @param  {[string[]]} sans [the moves in SAN]
 * @param  {[string]} startFen [the starting position, blank for the standard one]
 * @return {[object]} { fens [sans.length + 1], played [{ color, from, to, promotion }] } [throws on a move that can't be played]
 */
function gamePositions(sans, startFen) {
	const chess = new Chess(startFen || undefined);
	const fens = [chess.fen()];
	const played = sans.map((san) => {
		const { color, from, to, promotion } = chess.move(san);
		fens.push(chess.fen());
		return { color, from, to, promotion };
	});
	return { fens, played };
}

/* ---------------------------------------------------------------- */
// Labels & Accuracy
/* ---------------------------------------------------------------- */
/**
 * @description A move's label from the win chance its mover lost
 * @param  {[number]} lost [win chance points lost, 0-100]
 * @return {[string]} label ["blunder", "mistake", "inaccuracy" or ""]
 */
function moveLabel(lost) {
	const found = LABEL_THRESHOLDS.find(([points]) => lost >= points);
	return found ? found[1] : "";
}

/**
 * @description A move's accuracy from the win chance its mover lost (Lichess's curve, with its 1 point bonus)
 * @param  {[number]} lost [win chance points lost, 0-100]
 * @return {[number]} accuracy [0-100]
 */
function moveAccuracy(lost) {
	const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * lost) - 3.166924740191411 + 1;
	return Math.min(100, Math.max(0, raw));
}

/**
 * @description Whether a move is the engine's best. A saved review from before promotions were kept has a four letter best ("e7e8"),
 * that one is matched on its squares (a safeguard: saved reviews keep their labels and are never labelled again)
 * @param  {[string]} best [like "e2e4" or "e7e8q", null when there is none]
 * @param  {[object]} move [{ from, to, promotion }]
 * @return {[boolean]}
 */
function isBestMove(best, move) {
	if (!best) { return false; }
	return best === move.from + move.to + (best.length > 4 ? move.promotion || "" : "");
}

/* ---------------------------------------------------------------- */
// Review
/* ---------------------------------------------------------------- */
/**
 * @description The saved review of a game
 * @param  {[object[]]} analyses [the engine's { from, to, promotion, eval, mate, winChance } for every position, from/to null where the game is over]
 * @param  {[object[]]} played [each move's { color, from, to, promotion }]
 * @return {[object]} review { version, positions, labels, white, black }
 */
function buildReview(analyses, played) {
	const positions = analyses.map(({ from, to, promotion, eval: score, mate, winChance }) => ({
		eval: score, mate, winChance, best: from && to ? from + to + (promotion || "") : null,
	}));
	const sides = { w: { scores: [], inaccuracy: 0, mistake: 0, blunder: 0 }, b: { scores: [], inaccuracy: 0, mistake: 0, blunder: 0 } };
	const labels = played.map((move, i) => {
		// WIN CHANCE IS FROM WHITE'S SIDE, BLACK'S IS THE REST
		const mine = (chance) => (move.color === "w" ? chance : 100 - chance);
		const lost = Math.max(0, mine(analyses[i].winChance) - mine(analyses[i + 1].winChance));
		const side = sides[move.color];
		side.scores.push(moveAccuracy(lost));
		const label = moveLabel(lost);
		if (label) {
			side[label]++;
			return label;
		}
		return isBestMove(positions[i].best, move) ? "best" : "";
	});
	const summary = ({ scores, inaccuracy, mistake, blunder }) => ({
		accuracy: scores.length ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null,
		inaccuracy, mistake, blunder,
	});
	return { version: REVIEW_VERSION, positions, labels, white: summary(sides.w), black: summary(sides.b) };
}

module.exports = { MAX_REVIEW_PLIES, gamePositions, moveLabel, moveAccuracy, isBestMove, buildReview };
