/*
 *  view.js  --  chess frontend
 *	Review View
 *	What the game review screen draws from a review: the win chance graph & the position a click on it picks, each move's label,
 *	the summary table, the best move arrow, the graph's marks, the line under it & the peek sheet's line. Pure, no page state. Names come back in English for the caller's t()
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { pvSan } = require("../engine/uci.js"); // A UCI MOVE IN SAN, FROM ITS POSITION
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

/**
 * @description The position a key moves the graph to, as a slider (#591): Left & Down one back, Right & Up one on, Page Up & Page Down ten,
 * Home & End the start & the last move
 * @param  {[string]} key [the keydown's key]
 * @param  {[number]} ply [the position shown]
 * @param  {[number]} count [positions on the graph]
 * @return {[number|null]} ply [0..count - 1, null: not the graph's key]
 */
function graphKeyPly(key, ply, count) {
	const steps = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
	if (key === "Home") { return 0; }
	if (key === "End") { return Math.max(0, count - 1); }
	if (!(key in steps)) { return null; }
	return Math.min(Math.max(0, count - 1), Math.max(0, ply + steps[key]));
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

/* ---------------------------------------------------------------- */
// The graph's marks & the line under it
/* ---------------------------------------------------------------- */
/**
 * @description A dot on the graph for each inaccuracy, mistake & blunder, at the position the move made
 * @param  {[object]} review [{ positions, labels }]
 * @return {[array]} marks [{ ply, winChance, label }]
 */
function graphMarks(review) {
	return review.labels.flatMap((label, i) => (MARKS[label] && review.positions[i + 1]
		? [{ ply: i + 1, winChance: review.positions[i + 1].winChance, label }] : []));
}

/**
 * @description The engine's score of a position from White's side, in pawns
 * @param  {[object]} position [{ eval, mate }: mate 0 is a finished game]
 * @return {[string]} text ["+0.20", "-1.50", "#3", "" for none]
 */
function evalText(position) {
	if (!position) { return ""; }
	if (position.mate) { return `#${position.mate}`; }
	if (position.mate === 0 || position.eval == null) { return ""; }
	if (!position.eval) { return "0.00"; } // NEVER -0.00
	return `${position.eval > 0 ? "+" : "-"}${Math.abs(position.eval).toFixed(2)}`;
}

/**
 * @description The line under the graph for the position shown: the move that made it, its label, the move that was best instead
 * (only for an inaccuracy, mistake or blunder) & the score
 * @param  {[object]} review [{ positions, labels }]
 * @param  {[number]} ply [the position shown, 0 = the start]
 * @param  {[object]} played [{ san, fenBefore }: the move that made it & the position it was played from, null at the start]
 * @return {[object]} note [{ san, label, best (SAN or null), score }]
 */
function moveNote(review, ply, played) {
	const label = ply > 0 ? review.labels[ply - 1] || "" : "";
	const uci = MARKS[label] ? review.positions[ply - 1]?.best : null;
	const best = uci && played?.fenBefore ? pvSan(played.fenBefore, [uci], 1).sans[0] || null : null;
	return { san: played?.san || "", label, best, score: evalText(review.positions[ply]) };
}

/* ---------------------------------------------------------------- */
// The peek sheet's line
/* ---------------------------------------------------------------- */
/**
 * @description The peek sheet's one line on a replay (gameplay/movelist/peekSheet.js setText): before a review, while it's made, when it
 * failed & on each step of the review shown. The texts arrive translated, the label names, "Start" & "Best was {move}" go through t here
 * @param  {[object]} state [{ kind: "idle", result, move } | { kind: "running", text } | { kind: "failed", text } | { kind: "shown", note }: note is moveNote()]
 * @param  {[function]} t [i18n]
 * @return {[object]} peek [{ title, detail }]
 */
function reviewPeek(state, t) {
	if (state.kind === "idle") { return { title: state.result || t("Moves"), detail: state.move }; }
	if (state.kind !== "shown") { return { title: state.text, detail: "" }; } // running & failed: THE LINE THE PANEL SHOWS
	const { san, label, best, score } = state.note;
	const name = label && label !== "best" ? ` ${t(labelName(label))}` : ""; // A BEST MOVE IS JUST THE MOVE
	return {
		title: san ? san + labelMark(label) + name : t("Start", {}, "replay"), // THE START HAS NO MOVE
		detail: [best ? t("Best was {move}", { move: best }) : "", score].filter(Boolean).join(" · "),
	};
}

module.exports = { graphPoints, plyAtX, graphKeyPly, labelMark, labelName, summaryRows, arrowFor, graphMarks, evalText, moveNote, reviewPeek };
