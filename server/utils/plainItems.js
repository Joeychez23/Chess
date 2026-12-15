/*
 *  plainItems.js  --  chess server
 *	Shared Checks On Plain Items
 *  The data service hands the server plain items ({ state: "OPEN" }), but games.js & rating.js are the same file as the
 *  data service's copy, which reads DynamoDB items ({ state: { S: "OPEN" } }). These are the checks the server runs on
 *  items, each given the item back in the shape the shared file reads, so the rules stay in one place
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const games = require("./games.js");
const rating = require("./rating.js");

/* ---------------------------------------------------------------- */
// Item Shape
/* ---------------------------------------------------------------- */
/**
 * @description A plain item in the DynamoDB shape, top level only (the shared files read no nested attribute)
 * @param  {[object]} item [plain item from the data service, or null]
 * @return {[object]} item [numbers as N, booleans as BOOL, null as NULL, everything else (text, the moves arrays) as S]
 */
function toItem(item) {
	if (!item) { return item; }
	const attributes = {};
	for (const [key, value] of Object.entries(item)) {
		if (typeof value == "number") { attributes[key] = { N: String(value) }; }
		else if (typeof value == "boolean") { attributes[key] = { BOOL: value }; }
		else if (value === null) { attributes[key] = { NULL: true }; }
		else { attributes[key] = { S: value }; } // moves & prev_move hold arrays in S, as the data service keeps them. NO ITEM HAS A MAP OR LIST ATTRIBUTE: ONE WOULD NEED ITS OWN CASE HERE
	}
	return attributes;
}

/**
 * @description A shared check that takes an item as its first argument, taking a plain item instead
 * @param  {[function]} check
 * @return {[function]} check [same arguments, the first a plain item]
 */
function onPlain(check) {
	return (item, ...rest) => check(toItem(item), ...rest);
}

/**
 * @description A shared check that takes a player id, then an item, taking a plain item instead
 * @param  {[function]} check
 * @return {[function]} check [(playerId, plain item)]
 */
function onPlainSeat(check) {
	return (playerId, item) => check(playerId, toItem(item));
}

/* ---------------------------------------------------------------- */
// Ratings
/* ---------------------------------------------------------------- */
/**
 * @description One player's summary out of the data service's ratings, the starting rating for a player it sent none for. Here, not in
 * rating.js: only the server reads that answer, & rating.js is the same file as the data service's copy
 * @param  {[object]} ratings [{ player id: { rating, rated_games } }, missing = none]
 * @param  {[string]} playerId [the player]
 * @return {[object]} summary [rating.js ratingSummary's { rating, provisional, rated_games }]
 */
function playerRating(ratings, playerId) {
	return rating.ratingSummary(ratings?.[playerId] || rating.readRating(null));
}

module.exports = {
	gameOpen: onPlain(games.gameOpen),
	gamePending: onPlain(games.gamePending),
	isAiGame: onPlain(games.isAiGame),
	aiColor: onPlain(games.aiColor),
	playerColor: onPlainSeat(games.playerColor),
	opponentId: onPlainSeat(games.opponentId),
	playerName: onPlain(games.playerName),
	inviterId: onPlain(games.inviterId),
	startParams: onPlain(games.startParams),
	takebacksLeft: onPlain(games.takebacksLeft),
	watchable: onPlain(games.watchable),
	chatAllowed: onPlain(games.chatAllowed),
	flagAt: onPlain(games.flagAt),
	abortAt: onPlain(games.abortAt),
	turnColor: onPlain(games.turnColor),
	readRating: onPlain(rating.readRating),
	playerRating,
	toItem
};
