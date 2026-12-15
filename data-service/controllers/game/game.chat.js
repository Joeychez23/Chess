/*
 *  game.chat.js  --  data service
 *	Game Routes: chat, reports & blocks (#107 - #111)
 *  The two players of an open or finished friend game chat on its item (db/db.chat.js). This file owns who may send: the player check,
 *  chatAllowed, the caps, both chat settings & blocks. The chess server cleans the text & applies flood limits before it gets here.
 *  A message's sender is a color, so no answer here carries a player id (except block's, which the chess server keeps)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { readChat, chatModes, appendChat, saveReport, changeFriends } = require("../../db/index.js");
const { playerColor, playerName, chatAllowed, CHAT_MAX_LENGTH, QUICK_MESSAGES, REPORT_REASONS, otherColor } = require("../../utils/games.js");
const { FRIEND_ACTIONS } = require("../../utils/friends.js");
const { refuse } = require("../../utils/refuse.js");
const gameShared = require("./game.shared.js");

const NOTE_LENGTH = 300; // Characters in a report's note
const REPORT_BEFORE = 5; // A message report keeps the 5 messages before it, itself & the 4 after
const REPORT_MESSAGES = 10; // A player report keeps the last 10

/**
 * @description Loads the game for a chat route & checks the requester is one of its players & it has chat. Refuses otherwise
 * @return {[object]} game [{ gameData, playerId, color, otherId } | null when it answered]
 */
async function loadChatGame(req, res) {
	const found = await gameShared.loadGame(req, res);
	if (!found) { return null; }
	const { gameData, playerId } = found;
	if (!chatAllowed(gameData)) {
		refuse(req, res, 403, "This game has no chat");
		return null;
	}
	const color = playerColor(playerId, gameData);
	return { gameData, playerId, color, otherId: color == "w" ? gameData.black_player_id.S : gameData.white_player_id.S };
}

/* ---------------------------------------------------------------- */
// Chat (GET, POST)
/* ---------------------------------------------------------------- */
/**
 * @description A game's messages & both chat settings, for one of its players
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status: 200, messages: [{ color, at, text }], mine, theirs ("on" | "quick" | "off", theirs is "off" while
 * either blocked the other), message } | 403 | 404]
 */
async function getChat(req, res) {
	const game = await loadChatGame(req, res);
	if (!game) { return; }
	const { mine, theirs } = await chatModes(game.playerId, game.otherId);
	return res.json({ status: 200, messages: readChat(game.gameData), mine, theirs, message: "Chat" });
}

/**
 * @description Saves one message as the requester's color. Free text needs both players on "on", a quick message (one of QUICK_MESSAGES
 * exactly) needs neither on "off"
 * @param  {[string]} req.params.gameId [game id]
 * @param  {[object]} req.body [{ text }]
 * @return {[object]} response [{ status: 200, chat: { color, at, text }, message } | 400 | 403 | 404]
 */
async function postChat(req, res) {
	const game = await loadChatGame(req, res);
	if (!game) { return; }
	const text = req.body?.text;
	if (typeof text != "string") { return refuse(req, res, 400, "Invalid message"); }
	if (!text.trim()) { return refuse(req, res, 400, "Empty message"); }
	if ([...text].length > CHAT_MAX_LENGTH) { return refuse(req, res, 400, "Message too long"); }

	const { mine, theirs } = await chatModes(game.playerId, game.otherId);
	const quick = QUICK_MESSAGES.includes(text);
	if (mine == "off") { return refuse(req, res, 403, "Your chat is off"); }
	if (theirs == "off") { return refuse(req, res, 403, "They have chat off"); }
	if (!quick && mine == "quick") { return refuse(req, res, 403, "Your chat is set to quick messages"); }
	if (!quick && theirs == "quick") { return refuse(req, res, 403, "They only take quick messages"); }
	return res.json(await appendChat(req.params.gameId, game.color, text, Date.now()));
}

/* ---------------------------------------------------------------- */
// Report (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Reports the other player's message (at) or the other player (no at), once each. Saves both names, the game id & 10 messages
 * around it (db/db.reports.js). block: true also blocks them, even on a repeat report
 * @param  {[string]} req.params.gameId [game id]
 * @param  {[object]} req.body [{ at (optional, the message's epoch ms), reason (REPORT_REASONS), note (optional, up to 300 characters), block (optional) }]
 * @return {[object]} response [{ status: 200, message } (message "Reported. <why>" when the block was refused) | 400 | 403 | 404 | 409 "Already reported"],
 * with player_id (the blocked player, the chess server tells both players, never the browser) whenever the block saved
 */
async function reportGame(req, res) {
	const { at, reason, note, block } = req.body || {};
	if (!REPORT_REASONS.includes(reason)) { return refuse(req, res, 400, "Invalid reason"); }
	if (note !== undefined && (typeof note != "string" || [...note].length > NOTE_LENGTH)) { return refuse(req, res, 400, "Invalid note"); }
	if (block !== undefined && typeof block != "boolean") { return refuse(req, res, 400, "Invalid block"); }
	if (at !== undefined && !Number.isFinite(at)) { return refuse(req, res, 400, "Invalid message"); }
	const game = await loadChatGame(req, res);
	if (!game) { return; }

	const theirColor = otherColor(game.color);
	const messages = readChat(game.gameData);
	let context = messages.slice(-REPORT_MESSAGES);
	if (at !== undefined) {
		const index = messages.findIndex((message) => message.at === at && message.color == theirColor);
		if (index < 0) { return refuse(req, res, 400, messages.some((message) => message.at === at) ? "That's your own message" : "No such message"); }
		context = messages.slice(Math.max(0, index - REPORT_BEFORE), index + REPORT_MESSAGES - REPORT_BEFORE);
	}
	const saved = await saveReport({
		report_id: `${req.params.gameId}#${game.color}#${at ?? "player"}`,
		game_id: req.params.gameId,
		reporter: playerName(game.gameData, game.color),
		reporter_id: game.playerId,
		reported: playerName(game.gameData, theirColor),
		reported_id: game.otherId,
		reported_color: theirColor,
		reason,
		note: note || "",
		message_at: at ?? null,
		messages: context
	});
	const blocked = block ? await blockPlayer(game.playerId, game.otherId) : { status: 200 }; // A repeat report still blocks, as its form said
	const them = block && blocked.status === 200 ? { player_id: game.otherId } : {}; // A repeat report's block saves too
	if (saved.status != 200) { return refuse(req, res, saved.status, saved.message, them); }
	if (blocked.status != 200) { return res.json({ status: 200, message: `Reported. ${blocked.message}` }); } // The report is in, only the block failed
	return res.json({ ...saved, ...them });
}

/* ---------------------------------------------------------------- */
// Block (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Blocks the other player of a game, from its chat panel. Already blocked counts as done
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [changeFriends' { status, message } plus player_id (the chess server tells both players, never the browser)]
 */
async function blockOpponent(req, res) {
	const game = await loadChatGame(req, res);
	if (!game) { return; }
	return res.json({ ...(await blockPlayer(game.playerId, game.otherId)), player_id: game.otherId });
}

/**
 * @description Saves a block on both rows (it also ends a friendship & any request). Already blocked answers 200
 * @return {[object]} response [changeFriends' { status, message }]
 */
async function blockPlayer(me, them) {
	const response = await changeFriends(me, them, (mine, theirs) => FRIEND_ACTIONS.block(mine, theirs, me, them));
	return response.status == 409 && response.message == "You already blocked them" ? { status: 200, message: "Blocked" } : response;
}


module.exports = { getChat, postChat, reportGame, blockOpponent };
