/*
 *  view.js  --  chess frontend
 *	Review View
 *	What the game review screen draws from a review: the win chance graph & the position a click on it picks, each move's label,
 *	the summary table & the best move arrow. Pure, no page state. Names come back in English for the caller's t()
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const MARKS = { blunder: "??", mistake: "?", inaccuracy: "?!" };
const NAMES = { blunder: "Blunder", mistake: "Mistake", inaccuracy: "Inaccuracy", best: "Best move" };

/* ---------------------------------------------------------------- */
// Graph
/* ---------------------------------------------------------------- */
/**
 * @description The win chance graph as SVG polyline points, White winning at the top
 * @param  {[array]} positions [the review's positions, each with winChance 0-100 from White's side]
 * @param  {[number]} width [of the graph]
 * @param  {[number]} height [of the graph]
 * @return {[string]} points ["x,y x,y", one per position, "" for none]
 */
function graphPoints(positions, width, height) {
	const step = positions.length > 1 ? width / (positions.length - 1) : 0; // ONE POSITION SITS AT 0
	const round = (n) => Math.round(n * 10) / 10;
	return positions.map((position, ply) => `${round(ply * step)},${round(height * (1 - position.winChance / 100))}`).join(" ");
}

/**
 * @description The position nearest a click on the graph
 * @param  {[number]} x [of the click, from the graph's left edge]
 * @param  {[number]} width [of the graph]
 * @param  {[number]} count [positions on the graph]
 * @return {[number]} ply [0..count - 1, 0 for an empty graph or one with no width]
 */
function plyAtX(x, width, count) {
	if (count < 2 || width <= 0) { return 0; }
	return Math.min(count - 1, Math.max(0, Math.round(x / (width / (count - 1)))));
}

/* ---------------------------------------------------------------- */
// Labels & summary
/* ---------------------------------------------------------------- */
/**
 * @description The mark shown by a move
 * @param  {[string]} label ["best", "inaccuracy", "mistake", "blunder" or ""]
 * @return {[string]} mark ["??", "?", "?!" or "" for best & none]
 */
function labelMark(label) {
	return MARKS[label] || "";
}

/**
 * @description A label's name in English, for t()
 * @param  {[string]} label ["best", "inaccuracy", "mistake", "blunder" or ""]
 * @return {[string]} name ["" for none]
 */
function labelName(label) {
	return NAMES[label] || "";
}

/**
 * @description The summary table's rows, names in English for t()
 * @param  {[object]} review [{ white, black }, each { accuracy (null = no moves), inaccuracy, mistake, blunder }]
 * @return {[array]} rows [{ name, white, black }: Accuracy, Inaccuracies, Mistakes, Blunders]
 */
function summaryRows(review) {
	const accuracy = (side) => side.accuracy == null ? "–" : `${side.accuracy}%`;
	return [
		{ name: "Accuracy", white: accuracy(review.white), black: accuracy(review.black) },
		{ name: "Inaccuracies", white: review.white.inaccuracy, black: review.black.inaccuracy },
		{ name: "Mistakes", white: review.white.mistake, black: review.black.mistake },
		{ name: "Blunders", white: review.white.blunder, black: review.black.blunder },
	];
}

/* ---------------------------------------------------------------- */
// Arrow
/* ---------------------------------------------------------------- */
/**
 * @description The best move arrow's squares
 * @param  {[object]} position [a review position, best like "e2e4" or "e7e8q", or null]
 * @return {[array]} squares [[from, to], null when there is no best move]
 */
function arrowFor(position) {
	if (!position.best) { return null; }
	return [position.best.slice(0, 2), position.best.slice(2, 4)]; // A PROMOTION LETTER IS LEFT OFF
}

module.exports = { graphPoints, plyAtX, labelMark, labelName, summaryRows, arrowFor };
