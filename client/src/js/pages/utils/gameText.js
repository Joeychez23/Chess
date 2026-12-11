/*
 *  gameText.js  --  chess frontend
 *	Finished Game Text
 *	How Home's Recent games & the profile's games word a finished game: its result & the reason after it. No page state, the client tests run it
 *
 */

const { t } = require("../../i18n/index.js");
const { reasonLine } = require("./resultReasons.js"); // A finished game's reason as the result screen says it

/**
 * @description A finished game's result for its player
 * @param  {[object]} game [{ winner: "w" | "b" | "draw", reason, player_color: "w" | "b" }]
 * @return {[string]} word ["Won", "Lost", "Draw" or "Aborted" (winner "draw", reason "abort")]
 */
function resultWord(game) {
	if (game.reason == "abort") { return t("Aborted"); }
	if (game.winner == "draw") { return t("Draw", {}, "result"); }
	return game.winner == game.player_color ? t("Won") : t("Lost");
}

/**
 * @description A finished game's reason after its color: the result screen's line ("by taking the King" -> "By taking the King"),
 * or the raw word when there is no line (a forfeit), in the page's language
 * @param  {[string]} reason [the stored reason or null]
 * @param  {[string]} separator [before it: Home's " // ", the profile's " · "]
 * @return {[string]} text [separator & the reason, "" for none or an abort (the result word already says Aborted)]
 */
function reasonTail(reason, separator) {
	if (reason == "abort") { return ""; }
	const text = reasonLine(reason) || t(reason || "", {}, "reason"); // A raw word too ("forfeit|reason" in home.json)
	return text ? `${separator}${text[0].toUpperCase()}${text.slice(1)}` : "";
}

module.exports = { resultWord, reasonTail };
