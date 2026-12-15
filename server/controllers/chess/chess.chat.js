/*
 *  chess.chat.js  --  chess server
 *	Chess Routes: in-game chat (#107, #110)
 *  A friend game's chat as one of its players reads it, reporting the other player (or one of their messages) & blocking them.
 *  Messages are sent over the socket ("chat" in controllers/socketController.js). The data service checks who may chat, report & block; the answers here never carry a player id
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../../config");
const dataClient = require("../../dataClient.js");
const { emitToPlayer } = require("../../socket.js");
const chessGuards = require("./chess.guards.js");
const { refusal } = require("../answers.js");

/* ---------------------------------------------------------------- */
// Chat (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A friend game's messages & both players' chat settings, for its players
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status: 200, messages: [{ color, at, text }], mine, theirs ("on" | "quick" | "off", theirs is "off" when either blocked the other), message }
 * | { status: 403, message: "Chat is off" } (switched off) | 403 not a player or a game without chat | 404]
 */
async function getChat(req, res) {
	if (!config.chatEnabled) { return chessGuards.reply(res, { status: 403, message: "Chat is off" }); }
	const response = await dataClient.retrieveChat(req.params.gameId);
	if (response.status != 200) { return chessGuards.reply(res, refusal(response)); }
	const { status, messages, mine, theirs, message } = response;
	return res.json({ status, messages, mine, theirs, message });
}

/* ---------------------------------------------------------------- */
// Report (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Reports the other player of a friend game, or one of their messages. limitReports runs first
 * @param  {[object]} req.body [{ at (the message's time, left out for the player), reason ("abuse" | "spam" | "cheating" | "other"), note (up to 300 characters), block (also blocks them) }]
 * @return {[object]} response [{ status, message }: 200 | 400 bad body | 403 | 409 "Already reported"]. When it also blocked, both players' Homes redraw (socket "friends")
 */
async function reportGame(req, res) {
	const { at, reason, note, block } = req.body || {};
	const response = await dataClient.reportGame(req.params.gameId, { at, reason, note, block }); // ONLY THESE FIELDS: THE DATA SERVICE REFUSES ANY OTHER
	if (response.player_id) { // THE BLOCK SAVED, EVEN ON A REPEAT REPORT'S 409
		emitToPlayer(chessGuards.userPlayerId(req.user), "friends", {});
		emitToPlayer(response.player_id, "friends", {});
	}
	return chessGuards.reply(res, refusal(response));
}

/* ---------------------------------------------------------------- */
// Block (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Blocks the other player of a friend game (it ends a friendship & any request), then both players' Homes redraw (socket "friends")
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status, message }, already blocked is 200 too]
 */
async function blockOpponent(req, res) {
	const response = await dataClient.blockOpponent(req.params.gameId);
	if (response.status == 200) {
		emitToPlayer(chessGuards.userPlayerId(req.user), "friends", {});
		emitToPlayer(response.player_id, "friends", {});
	}
	return chessGuards.reply(res, refusal(response));
}


module.exports = { getChat, reportGame, blockOpponent };
