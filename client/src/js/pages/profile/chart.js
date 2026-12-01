/*
 *  chart.js  --  chess frontend
 *	Profile Rating Chart
 *	The profile page's rating history (/u/:username) as one SVG polyline, & the label that says what it shows (the svg's aria-label,
 *	or the text shown instead when there's no line). No page state, the client tests run it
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
	const ratings = history.map((point) => point.rating);
	const low = Math.min(...ratings);
	const high = Math.max(...ratings);
	const step = (width - 2 * pad) / (history.length - 1);
	return ratings.map(function (rating, i) {
		const y = high == low ? height / 2 : pad + ((high - rating) / (high - low)) * (height - 2 * pad);
		return `${Math.round(pad + i * step)},${Math.round(y)}`;
	}).join(" ");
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

module.exports = { chartPoints, chartLabel };
