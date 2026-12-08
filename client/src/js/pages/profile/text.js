/*
 *  text.js  --  chess frontend
 *	Profile Text
 *	How the profile page (/u/:username) words a record, the rating & a finished game's result, from the profile owner's side. No page state, the client tests run it
 *
 */

const { t, tn } = require("../../i18n/index.js");

/* ---------------------------------------------------------------- */
// Text
/* ---------------------------------------------------------------- */
/**
 * @description A record as one line
 * @param  {[object]} totals [{ wins, losses, draws }, left out = all 0]
 * @return {[string]} line ["3 W // 1 L // 2 D"]
 */
function recordLine(totals) {
	const { wins = 0, losses = 0, draws = 0 } = totals || {};
	return t("{wins} W // {losses} L // {draws} D", { wins, losses, draws }); // SPANISH: G // P // T
}

/**
 * @description A finished game's result for the profile owner
 * @param  {[object]} game [{ winner: "w" | "b" | "draw", reason, player_color: "w" | "b" }]
 * @return {[string]} word ["Won", "Lost", "Draw" or "Aborted" (winner "draw", reason "abort")]
 */
function resultWord(game) {
	if (game.reason == "abort") { return t("Aborted"); }
	if (game.winner == "draw") { return t("Draw", {}, "result"); }
	return game.winner == game.player_color ? t("Won") : t("Lost");
}

/**
 * @description A record's score: a win is 1, a draw a half
 * @param  {[object]} totals [{ wins, losses, draws }, left out = all 0]
 * @return {[number]} percent [55, null when there are no games]
 */
function recordScore(totals) {
	const { wins = 0, losses = 0, draws = 0 } = totals || {};
	const games = wins + losses + draws;
	return games ? Math.round(((wins + draws / 2) / games) * 100) : null;
}

/**
 * @description A record's three counts as words, won first
 * @param  {[object]} totals [{ wins, losses, draws }, left out = all 0]
 * @return {[array]} words [["14 won", "3 drawn", "11 lost"]]
 */
function recordCounts(totals) {
	const { wins = 0, losses = 0, draws = 0 } = totals || {};
	return [tn("{count} won", "{count} won", wins), tn("{count} drawn", "{count} drawn", draws), tn("{count} lost", "{count} lost", losses)];
}

/**
 * @description The line under the rating: how many rated games it's from, or how far it is from counting
 * @param  {[object]} rating [{ rating, provisional, rated_games }]
 * @return {[string]} caption ["Rating · 34 rated games", "Provisional · 6 of 10 rated games"]
 */
function ratingCaption(rating) {
	if (rating.provisional) { return t("Provisional · {count} of 10 rated games", { count: rating.rated_games }); }
	return tn("Rating · {count} rated game", "Rating · {count} rated games", rating.rated_games);
}

/**
 * @description How far the rating moved over its last games
 * @param  {[array]} history [rating_history: [{ at, rating }], oldest first; the first point is the rating before the first game]
 * @param  {[number]} n [the most games to look back over]
 * @return {[object]} trend [{ change, games }, null for fewer than 2 points]
 */
function ratingTrend(history, n = 10) {
	if (!history || history.length < 2) { return null; }
	const games = Math.min(n, history.length - 1);
	return { change: history[history.length - 1].rating - history[history.length - 1 - games].rating, games };
}

/**
 * @description The trend under the rating, with the best it has been. The change comes first, before the first space
 * @param  {[array]} history [rating_history, oldest first]
 * @param  {[boolean]} whole [the history holds every rated game; otherwise its highest isn't the best ever, so best is left off]
 * @return {[string]} line ["+16 in the last 10 games · best 1512", "−5 in 1 game · best 1500", "+16 in the last 10 games", "" for fewer than 2 points]
 */
function trendLine(history, whole = true) {
	const trend = ratingTrend(history);
	if (!trend) { return ""; }
	const change = trend.change > 0 ? `+${trend.change}` : trend.change < 0 ? `−${-trend.change}` : "±0";
	const best = Math.max(...history.map((point) => point.rating));
	const line = tn("{change} in {count} game", "{change} in the last {count} games", trend.games, { change });
	return whole ? `${line} · ${t("best {rating}", { rating: best })}` : line;
}

/**
 * @description A finished game's result as one letter, for its row & the form strip. The letter is never the only sign: the row says the result too
 * @param  {[object]} game [{ winner, reason, player_color }]
 * @return {[object]} mark [{ kind: "w" | "l" | "d" | "a" (aborted), letter: "W" | "L" | "D" | "–" }]
 */
function resultMark(game) {
	if (game.reason == "abort") { return { kind: "a", letter: "–" }; }
	if (game.winner == "draw") { return { kind: "d", letter: t("D", {}, "mark") }; }
	return game.winner == game.player_color ? { kind: "w", letter: t("W", {}, "mark") } : { kind: "l", letter: t("L", {}, "mark") };
}

/**
 * @description The form strip read out: how many games & how they went (an aborted game counts in the total only)
 * @param  {[array]} games [recent_games, newest first]
 * @return {[string]} label ["Last 20 games: 9 won, 2 drawn, 9 lost"]
 */
function formLabel(games) {
	const kinds = games.map((game) => resultMark(game).kind);
	const count = (kind) => kinds.filter((each) => each == kind).length;
	return tn("Last {count} game: {won} won, {drawn} drawn, {lost} lost", "Last {count} games: {won} won, {drawn} drawn, {lost} lost", games.length, { won: count("w"), drawn: count("d"), lost: count("l") });
}

module.exports = { recordLine, resultWord, recordScore, recordCounts, ratingCaption, ratingTrend, trendLine, resultMark, formLabel };
