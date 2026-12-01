/*
 *  timeLeft.js  --  chess frontend
 *	Time Left
 *	How long a player has for their move in a game with a time limit, on Home's game rows & the play page
 *
 */

const { t } = require("../../i18n/index.js"); // In Node (the tests) it's English

/**
 * @description How long until a move is due, in its two largest units
 * @param  {[number]} deadline [epoch seconds]
 * @param  {[number]} now [epoch ms, left out = now]
 * @return {[string]} text ["2d 3h left", "5h 10m left", "12m left", "Under a minute left" or "Out of time"]
 */
function timeLeftText(deadline, now = Date.now()) {
	const seconds = deadline - now / 1000;
	if (seconds <= 0) { return t("Out of time"); }
	const minutes = Math.floor(seconds / 60);
	if (minutes < 1) { return t("Under a minute left"); }
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor(minutes / 60) % 24;
	if (days) { return t("{days}d {hours}h left", { days, hours }); }
	return hours ? t("{hours}h {minutes}m left", { hours, minutes: minutes % 60 }) : t("{minutes}m left", { minutes });
}

module.exports = { timeLeftText };
