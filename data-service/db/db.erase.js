/*
 *  db.erase.js  --  data service
 *	Delete My Account
 *  Erasing a player from every table before their row goes: other players' blocked lists, their games & their reports.
 *  Each step throws before the row is deleted (db.users.js deleteUser), so Delete my account can run again
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { AI_PLAYER_ID, DELETED_PLAYER_ID, DELETED_NAME, OPEN_SEAT } = require("../utils/games.js");
const { scanItems, inGroups } = require("../utils/dynamo.js");
const dbClient = require("./db.client.js");
const dbChat = require("./db.chat.js");
const dbFriends = require("./db.friends.js");
const dbReview = require("./db.review.js");
const { isTheirGame } = require("./db.prune.js");

const SIDES = { w: { name: "white_name", other: "black_player_id" }, b: { name: "black_name", other: "white_player_id" } }; // A color's name field & the other player's id field
const NOBODY_ELSE = new Set([AI_PLAYER_ID, DELETED_PLAYER_ID, OPEN_SEAT]); // Other sides that mean nobody else sees the game
const SEAT_FIELDS = ["white_player_id", "black_player_id", "inviter_id"]; // The chess_db fields that keep a player id once the game is over
// A live offer's id & what goes with it: removed, an offer from DELETED_PLAYER_ID could still be accepted
const OFFER_FIELDS = { draw_offer_player_id: [], takeback_player_id: [], rematch_player_id: ["rematch_expires"] };
const ID_FIELDS = [...SEAT_FIELDS, ...Object.keys(OFFER_FIELDS)]; // Every chess_db field that holds a player id

/* ---------------------------------------------------------------- */
// Erase a player
/* ---------------------------------------------------------------- */
/**
 * @description Erases a player from every other table: off everyone's blocked lists, out of every game, & their reports deleted.
 * Each step throws before the row goes, so Delete my account can run again
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @throws when a table can't be read or saved
 */
async function erasePlayer(userId) {
	await leaveBlockedLists(userId);
	await eraseGamesOf(userId);
	await deleteReportsOf(userId);
}

/* ---------------------------------------------------------------- */
// Blocked lists
/* ---------------------------------------------------------------- */
/**
 * @description Takes a player off every other row's blocked list. Blocks are one way, so only a scan of user_db finds them.
 * Each row is saved only if its lists haven't changed since the read, else read again (db.friends.js dropBlocked)
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @throws when user_db can't be read, or a row's save lost every try, before the row is gone so Delete my account can run again
 */
async function leaveBlockedLists(userId) {
	// shortcut: a Scan of the whole table on every account delete, fine while deletes are rare; keep a blocked_by list on the row when they aren't
	for await (const row of scanItems(dbClient.connection, { TableName: dbClient.USER_TABLE, ProjectionExpression: "user_id, friend_lists" })) {
		if (row.user_id.S == userId || !dbFriends.readFriendLists(row).blocked.includes(userId)) { continue; }
		const saved = await dbFriends.dropBlocked(row.user_id.S, [userId]); // Nothing is saved when they were unblocked since the scan
		// A 404 means the row is gone, nothing to take them off
		if (saved.status == 500) { throw new Error(`Blocked list save failed after ${dbClient.LIST_SAVE_TRIES} tries: ${row.user_id.S}`); }
	}
}

/* ---------------------------------------------------------------- */
// Games
/* ---------------------------------------------------------------- */
/**
 * @description Every chess_db game a player is in, found by a scan & not their row's lists (closed_games keeps only the newest 500).
 * The whole scan is read before any game is changed
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @return {[array]} games [game items: game_id, ID_FIELDS & the names]
 * @throws when a page can't be read, before the row is gone so Delete my account can run again
 */
async function gamesOfPlayer(userId) {
	// shortcut: a Scan of the whole table on every account delete, fine while deletes are rare; add a player index when they aren't
	const games = [];
	for await (const game of scanItems(dbClient.connection, {
		TableName: dbClient.CHESS_TABLE,
		ConsistentRead: true, // The chess server forfeits their open games just before
		ProjectionExpression: ["game_id", "white_name", "black_name", ...ID_FIELDS].join(", ") // No filter: filtered here, a Scan reads (& costs) every item either way
	})) {
		if (isTheirGame(game, userId)) { games.push(game); }
	}
	return games;
}

/**
 * @description Erases a player from every game they're in (eraseFromGame), WRITE_GROUP games at once (utils/dynamo.js inGroups, issue 652),
 * so a long game list finishes inside the chess server's timeout. Each game's own steps stay in order
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @throws when a game can't be read or saved, before the row is gone so Delete my account can run again
 */
async function eraseGamesOf(userId) {
	await inGroups(await gamesOfPlayer(userId), (game) => eraseFromGame(game, userId));
}

/**
 * @description Erases a player from one game: an AI game, or one whose other player was deleted too, is deleted. In a friend game
 * their chat messages go (db.chat.js removeChat), then one update puts DELETED_NAME for their name & DELETED_PLAYER_ID in their seat fields, & removes their offers.
 * The id goes last, so a delete that stops halfway still finds the game when it runs again. Their opponents keep the game, its result & their own messages
 * @param  {[object]} game [a game item from gamesOfPlayer]
 * @param  {[string]} userId [the player]
 * @throws when the game can't be read or saved
 */
async function eraseFromGame(game, userId) {
	const color = game.white_player_id?.S == userId ? "w" : "b";
	const otherId = game[SIDES[color].other]?.S;
	if (!otherId || NOBODY_ELSE.has(otherId)) { // Nobody else sees it (an unjoined challenge link, or an item with no other side, has nobody else)
		await dbReview.deleteReview(game.game_id.S); // Its review item (#587) first: a stop before the game's delete leaves no orphan, the next run deletes the game
		await dbClient.connection.deleteItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: game.game_id } });
		return;
	}
	const removed = await dbChat.removeChat(game.game_id.S, color); // Their messages go with their name (#107)
	if (removed.status == 500) { throw new Error(removed.message); }
	if (removed.status == 404) { return; } // TTL took the game
	await updateIfExists(game, erasureUpdate(game, userId, SIDES[color].name));
}

/**
 * @description The update that puts DELETED_PLAYER_ID in a player's seat fields & DELETED_NAME for their name, & removes their offers
 * @param  {[object]} game [a game item from gamesOfPlayer]
 * @param  {[string]} userId [the player]
 * @param  {[string]} nameField [their side's name field, "white_name" or "black_name"]
 * @return {[object]} update [{ UpdateExpression, ExpressionAttributeValues }]
 */
function erasureUpdate(game, userId, nameField) {
	const set = SEAT_FIELDS.filter((field) => game[field]?.S == userId).map((field) => `${field} = :id`);
	const values = { ":id": { S: DELETED_PLAYER_ID } };
	if (game[nameField]) {
		set.push(`${nameField} = :name`);
		values[":name"] = { S: DELETED_NAME };
	}
	const remove = Object.entries(OFFER_FIELDS).filter(([field]) => game[field]?.S == userId).flatMap(([field, goesWith]) => [field, ...goesWith]);
	return { UpdateExpression: `SET ${set.join(", ")}${remove.length ? ` REMOVE ${remove.join(", ")}` : ""}`, ExpressionAttributeValues: values };
}

/**
 * @description Updates a game only while it's still there: TTL may have deleted it since the read, and an update would make a new item
 * @param  {[object]} game [a game item, its game_id is the key]
 * @param  {[object]} update [{ UpdateExpression, ExpressionAttributeValues }]
 * @throws any error but the item being gone
 */
async function updateIfExists(game, update) {
	await dbClient.conditional("updateItem", {
		TableName: dbClient.CHESS_TABLE,
		Key: { game_id: game.game_id },
		...update,
		ConditionExpression: "attribute_exists(game_id)"
	});
}

/* ---------------------------------------------------------------- */
// Reports
/* ---------------------------------------------------------------- */
/**
 * @description Deletes every report a player made or that is about them, so their id & name leave report_db
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @throws when the table can't be read or a report can't be deleted, before the row is gone so Delete my account can run again
 */
async function deleteReportsOf(userId) {
	for await (const report of scanItems(dbClient.connection, { TableName: dbClient.REPORT_TABLE, ProjectionExpression: "report_id, reporter_id, reported_id" })) {
		if (report.reporter_id?.S != userId && report.reported_id?.S != userId) { continue; }
		await dbClient.connection.deleteItem({ TableName: dbClient.REPORT_TABLE, Key: { report_id: report.report_id } });
	}
}

module.exports = { erasePlayer, leaveBlockedLists, eraseGamesOf, deleteReportsOf };
