/*
 *  db.chat.js  --  data service
 *	In-Game Chat (#107, #108, #109)
 *  A friend game's chat: one JSON attribute (chat) on its chess_db item, [{ c: "w" | "b", t: epoch ms, m: text }], the newest
 *  CHAT_MAX_MESSAGES. Each save changes only chat & only if it's unchanged since the read, so a move saved meanwhile is safe.
 *  Also the two players' chat settings & blocks, read together for one message
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { CHAT_MAX_MESSAGES } = require("../utils/games.js");
const dbClient = require("./db.client.js");
const dbUsers = require("./db.users.js");
const dbFriends = require("./db.friends.js");

const CHAT_MODES = ["on", "quick", "off"]; // settings.chat, "on" when it's not set

/* ---------------------------------------------------------------- */
// Read
/* ---------------------------------------------------------------- */
/**
 * @description A game's messages as they're answered
 * @param  {[object]} gameData [game item as DynamoDB returns it]
 * @return {[array]} messages [{ color, at, text }, oldest first, [] when there are none]
 */
function readChat(gameData) {
	return storedChat(gameData?.chat?.S).map(({ c, t, m }) => ({ color: c, at: t, text: m }));
}

function storedChat(json) {
	try {
		const chat = JSON.parse(json || "[]");
		return Array.isArray(chat) ? chat : [];
	} catch { return []; }
}

/**
 * @description Both players' chat settings for one game (#108): theirs reads "off" while either has blocked the other (#111)
 * @param  {[string]} userId [the requester]
 * @param  {[string]} otherId [the other player]
 * @return {[object]} modes [{ mine, theirs }, each "on" | "quick" | "off"]
 */
async function chatModes(userId, otherId) {
	const [user, other] = await Promise.all([dbUsers.retrieveUser(userId, true), dbUsers.retrieveUser(otherId, true)]);
	const mode = (userData) => {
		const chat = dbUsers.storedSettings(userData?.settings?.S).chat;
		return CHAT_MODES.includes(chat) ? chat : "on";
	};
	const blocked = dbFriends.readFriendLists(user.user_data).blocked.includes(otherId) || dbFriends.readFriendLists(other.user_data).blocked.includes(userId);
	return { mine: mode(user.user_data), theirs: blocked ? "off" : mode(other.user_data) };
}

/* ---------------------------------------------------------------- */
// Save
/* ---------------------------------------------------------------- */
/**
 * @description Reads the game's chat, changes it & saves it only if nobody saved it since the read, else reads again (like changeFriends)
 * @param  {[string]} gameId [game id]
 * @param  {[function]} change [(stored list) => the new list, or null to save nothing. It can run more than once]
 * @return {[object]} response [{ status: 200, saved (false when change answered null) } | { status: 404 } | { status: 500 } (lost every try)]
 */
async function changeChat(gameId, change) {
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		const item = (await dbClient.connection.getItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: gameId } }, ConsistentRead: true })).Item;
		if (!item) { return { status: 404, message: "Game data not found" }; }
		const old = item.chat?.S;
		const chat = change(storedChat(old));
		if (!chat) { return { status: 200, saved: false }; }
		try {
			await dbClient.connection.updateItem({
				TableName: dbClient.CHESS_TABLE,
				Key: { game_id: { S: gameId } },
				UpdateExpression: "SET chat = :chat",
				ConditionExpression: old ? "chat = :old" : "attribute_exists(game_id) AND attribute_not_exists(chat)",
				ExpressionAttributeValues: { ":chat": { S: JSON.stringify(chat) }, ...(old ? { ":old": { S: old } } : {}) }
			});
			return { status: 200, saved: true };
		} catch (err) {
			if (err.name != "ConditionalCheckFailedException") { throw err; }
		} // Another message (or a delete) saved since the read: read it again
	}
	return { status: 500, message: `Chat save failed after ${dbClient.LIST_SAVE_TRIES} tries: ${gameId}` };
}

/**
 * @description Adds a message, the oldest goes when there are CHAT_MAX_MESSAGES. The caller checked who may send it
 * @param  {[string]} gameId [game id]
 * @param  {[string]} color ["w" | "b", the sender]
 * @param  {[string]} text [checked by the caller]
 * @param  {[number]} at [epoch ms]
 * @return {[object]} response [{ status: 200, chat: { color, at, text } } | changeChat's refusal]
 */
async function appendChat(gameId, color, text, at) {
	const saved = await changeChat(gameId, (chat) => [...chat, { c: color, t: at, m: text }].slice(-CHAT_MAX_MESSAGES));
	return saved.status == 200 ? { status: 200, chat: { color, at, text }, message: "Message saved" } : saved;
}

/**
 * @description Takes one side's messages out of a game (Delete my data). A game with none of theirs isn't written
 * @param  {[string]} gameId [game id]
 * @param  {[string]} color ["w" | "b"]
 * @return {[object]} response [changeChat's]
 */
async function removeChat(gameId, color) {
	return changeChat(gameId, (chat) => (chat.some((message) => message.c == color) ? chat.filter((message) => message.c != color) : null));
}


module.exports = { readChat, chatModes, appendChat, removeChat, CHAT_MODES };
