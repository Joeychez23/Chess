/*
 *  chart.js  --  chess frontend
 *	Profile Rating Chart
 *	The profile page's rating history (/u/:username) as one SVG polyline & the wash under it, the scale beside it (ticks at the high, the low & the
 *	start), the dot on the latest rating, the hover tip, & the label that says what it shows (the chart's aria-label, or the text shown instead
 *	when there's no line). No page state, the client tests run it
 *
 */

const { t, tn } = require("../../i18n/index.js");

/* ---------------------------------------------------------------- */
// Chart
/* ---------------------------------------------------------------- */
/**
 * @description The polyline's points: evenly spread across the width, the highest rating at the top, a rating that never changed through the middle
 * @param  {[array]} history [rating_history: [{ at, rating }], oldest first]
 * @param  {[number]} width [the viewBox's width]
 * @param  {[number]} height [the viewBox's height]
 * @param  {[number]} pad [space kept clear on every edge, so the line's stroke isn't cut off]
 * @return {[string]} points ["x,y x,y ...", whole numbers, "" for fewer than 2 points]
 */
function chartPoints(history, width, height, pad = 4) {
	if (!history || history.length < 2) { return ""; }
	const y = heightOf(history, height, pad);
	const step = (width - 2 * pad) / (history.length - 1);
	return history.map((point, i) => `${Math.round(pad + i * step)},${Math.round(y(point.rating))}`).join(" ");
}

/**
 * @description The rule every part of the chart places a rating by, so the line, the ticks & the dot agree
 * @param  {[array]} history [rating_history, at least 2 points]
 * @param  {[number]} height [the viewBox's height]
 * @param  {[number]} pad [space kept clear top & bottom]
 * @return {[function]} y [rating => y in viewBox units: the highest at the top, a rating that never changed through the middle]
 */
function heightOf(history, height, pad) {
	const ratings = history.map((point) => point.rating);
	const low = Math.min(...ratings);
	const high = Math.max(...ratings);
	return (rating) => (high == low ? height / 2 : pad + ((high - rating) / (high - low)) * (height - 2 * pad));
}

const TICK_GAP = 10; // % OF THE BOX: AT 180px, 18px BETWEEN TWO TICKS' LABELS
const percent = (part, whole) => Math.round((part / whole) * 1000) / 10; // ONE DECIMAL

/**
 * @description Where one point of the line sits in the chart's box, for the dot on the latest rating & the hover tip
 * @param  {[array]} history [rating_history, oldest first]
 * @param  {[number]} i [the point's index]
 * @param  {[number]} width [the viewBox's width]
 * @param  {[number]} height [the viewBox's height]
 * @param  {[number]} pad [as chartPoints]
 * @return {[object]} at [{ left, top } in % of the box, null for fewer than 2 points or no point i]
 */
function chartAt(history, i, width, height, pad = 4) {
	if (!history || history.length < 2 || i < 0 || i >= history.length) { return null; }
	const step = (width - 2 * pad) / (history.length - 1);
	return { left: percent(pad + i * step, width), top: percent(heightOf(history, height, pad)(history[i].rating), height) };
}

/**
 * @description The scale beside the chart: the highest, the lowest & the first rating (where it started), each once
 * @param  {[array]} history [rating_history, oldest first]
 * @param  {[number]} height [the viewBox's height]
 * @param  {[number]} pad [as chartPoints]
 * @return {[array]} ticks [[{ rating, top (% of the box) }], highest first, [] for fewer than 2 points. The start is left out when its label would touch another]
 */
function chartTicks(history, height, pad = 4) {
	if (!history || history.length < 2) { return []; }
	const ratings = history.map((point) => point.rating);
	const y = heightOf(history, height, pad);
	const ticks = [Math.max(...ratings), Math.min(...ratings), ratings[0]].map((rating) => ({ rating, top: percent(y(rating), height) }));
	const kept = ticks.filter((tick, i) => i < 2 || ticks.slice(0, 2).every((other) => Math.abs(other.top - tick.top) >= TICK_GAP)); // THE START ONLY WHEN ITS LABEL CLEARS THE HIGH'S & THE LOW'S
	return kept.filter((tick, i) => kept.findIndex((other) => other.rating == tick.rating) == i).sort((a, b) => b.rating - a.rating);
}

/**
 * @description The shape under the line, closed along the bottom of the box
 * @param  {[string]} points [chartPoints' "x,y x,y ..."]
 * @param  {[number]} width [the viewBox's width]
 * @param  {[number]} height [the viewBox's height]
 * @return {[string]} points [the polygon's points, "" when there's no line]
 */
function chartWash(points, width, height) {
	if (!points) { return ""; }
	const xs = points.split(" ").map((point) => point.split(",")[0]);
	return `${xs[0]},${height} ${points} ${xs[xs.length - 1]},${height}`;
}

/**
 * @description The point nearest a pointer
 * @param  {[number]} fraction [the pointer's x across the box, 0 to 1 (past either edge allowed)]
 * @param  {[number]} length [how many points]
 * @return {[number]} i [0 to length - 1]
 */
function chartIndex(fraction, length) {
	return Math.min(length - 1, Math.max(0, Math.round(fraction * (length - 1))));
}

/**
 * @description The hover tip for one point
 * @param  {[array]} history [rating_history, oldest first]
 * @param  {[number]} i [the point's index: 0 is the rating before the history's first game]
 * @param  {[number]} offset [rated games before the history starts (chartOffset), 0 when it starts at the first]
 * @return {[string]} tip ["Start · 1500", "Game 3 · 1480", "Game 143 · 1480" after an offset of 140]
 */
function chartTip(history, i, offset = 0) {
	return i == 0 && offset == 0 ? t("Start · {rating}", { rating: history[0].rating }) : t("Game {count} · {rating}", { count: offset + i, rating: history[i].rating });
}

/**
 * @description How many rated games came before the history: it holds only the newest closed games (data-service HISTORY_GAMES), so a long career starts part way
 * @param  {[array]} history [rating_history, oldest first]
 * @param  {[number]} ratedGames [the rating's rated_games]
 * @return {[number]} offset [0 when the history holds every rated game]
 */
function chartOffset(history, ratedGames) {
	return Math.max(0, (ratedGames || 0) - Math.max(0, (history?.length || 0) - 1));
}

/**
 * @description The chart's lowest & highest rating, beside its heading
 * @param  {[array]} history [rating_history]
 * @return {[string]} range ["1438 – 1512", "" for fewer than 2 points]
 */
function chartRange(history) {
	if (!history || history.length < 2) { return ""; }
	const ratings = history.map((point) => point.rating);
	return `${Math.min(...ratings)} – ${Math.max(...ratings)}`;
}

/**
 * @description What the chart shows, in words. The first point is the rating before the first game, so the games are one fewer than the points
 * @param  {[array]} history [rating_history: [{ at, rating }], oldest first]
 * @return {[string]} label ["Rating over 2 rated games: from 1500 to 1480, lowest 1480, highest 1520", "No rated games yet"]
 */
function chartLabel(history) {
	if (!history || history.length < 2) { return t("No rated games yet"); }
	const ratings = history.map((point) => point.rating);
	const games = history.length - 1;
	return tn("Rating over {count} rated game: from {from} to {to}, lowest {low}, highest {high}", "Rating over {count} rated games: from {from} to {to}, lowest {low}, highest {high}", games,
		{ from: ratings[0], to: ratings[ratings.length - 1], low: Math.min(...ratings), high: Math.max(...ratings) });
}

module.exports = { chartPoints, chartLabel, chartAt, chartTicks, chartWash, chartIndex, chartTip, chartRange, chartOffset };
