/*
 *  text.js  --  chess frontend
 *	Profile Text
 *	How the profile page (/u/:username) words a record & a finished game's result, from the profile owner's side. No page state, the client tests run it
 *
 */

const { t } = require("../../i18n/index.js");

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

module.exports = { recordLine, resultWord };
