/*
 *  db.review.js  --  data service
 *	Game Reviews
 *  A finished game's review (the chess server's Stockfish analysis), saved once in its own chess_db item, review#<game_id>, as a JSON string.
 *  The game item only gets reviewed = true, so every other read of the game doesn't pay for the review's ~30 KB (#587). Game ids never hold
 *  a "#" (utils/games.js ID), so the key can't be a game's. Reviews saved on the game item before that move to their own item on their first read
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dbClient = require("./db.client.js");

/**
 * @description The key of a game's review item
 * @param  {[string]} gameId
 * @return {[string]} key [review#<gameId>]
 */
function reviewKey(gameId) {
	return `review#${gameId}`;
}

/**
 * @description The condition that a game's expireAt is still the one read, so the review item copies the game's current one
 * @param  {[object]} expireAt [the game's expireAt as read ({ N }), or undefined]
 * @return {[object]} expiry [{ condition, values (its ExpressionAttributeValues) }]
 */
function sameExpiry(expireAt) {
	return expireAt ? { condition: "expireAt = :expireAt", values: { ":expireAt": expireAt } } : { condition: "attribute_not_exists(expireAt)", values: {} };
}

/**
 * @description Writes a review item & marks its game reviewed, both or neither, only while the game's expireAt is still the one read:
 * one set since (a dropped AI game, db.users.js) isn't missed on the review item
 * @param  {[string]} gameId
 * @param  {[string]} text [the review as JSON]
 * @param  {[object]} expireAt [the game's expireAt ({ N }), copied so TTL takes the review with the game, or undefined]
 * @param  {[object]} gameUpdate [the game item's UpdateExpression, ConditionExpression & their names & values, the expireAt check is added to them]
 * @return {[boolean]} written [false when a condition failed, or both tries met another write]
 */
async function writeReview(gameId, text, expireAt, gameUpdate) {
	const expiry = sameExpiry(expireAt);
	const update = {
		...gameUpdate,
		ConditionExpression: `${gameUpdate.ConditionExpression} AND ${expiry.condition}`,
		ExpressionAttributeValues: { ...gameUpdate.ExpressionAttributeValues, ...expiry.values }
	};
	for (let tries = 2; tries > 0; tries--) { // A try that only met another write at once is tried once more
		try {
			await dbClient.connection.transactWriteItems({ TransactItems: [
				{ Put: {
					TableName: dbClient.CHESS_TABLE,
					Item: { game_id: { S: reviewKey(gameId) }, review: { S: text }, ...(expireAt ? { expireAt } : {}) },
					ConditionExpression: "attribute_not_exists(game_id)"
				} },
				{ Update: { TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: gameId } }, ...update } }
			] });
			return true;
		} catch (err) {
			const codes = dbClient.cancelCodes(err);
			if (codes.includes("ConditionalCheckFailed")) { return false; }
			if (!codes.includes("TransactionConflict")) { throw err; }
		}
	}
	return false;
}

/* ---------------------------------------------------------------- */
// Save review (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a closed game's review, only once: a game that already has one keeps it. The game's expireAt (a signed-in
 * player's finished game has none) is copied to the review item, never changed, so TTL takes both together
 * @param  {[object]} gameData [the closed game item from retrieveGame]
 * @param  {[object]} review [the checked review, stored as JSON]
 * @return {[boolean]} saved [false when the game already has a review, isn't closed, its expireAt changed since the read, or both tries met another write]
 */
async function saveReview(gameData, review) {
	return writeReview(gameData.game_id.S, JSON.stringify(review), gameData.expireAt, {
		UpdateExpression: "SET reviewed = :reviewed",
		// Only a finished game. review: one saved on the game item before #587. No reviewed check: the review item's put keeps one per game,
		// & a game whose review item is gone takes a new one. writeReview adds the expireAt check
		ConditionExpression: "attribute_not_exists(review) AND #state = :closed",
		ExpressionAttributeNames: { "#state": "state" }, // "state" is a DynamoDB reserved word
		ExpressionAttributeValues: { ":reviewed": { BOOL: true }, ":closed": { S: "CLOSED" } }
	});
}

/**
 * @description Saves a closed game's review once & answers the review that stands: the one it already has, this one, or one another save
 * landed since the read. A game that says reviewed but whose review item is gone takes this one
 * @param  {[object]} gameData [the closed game item from retrieveGame]
 * @param  {[object]} review [the checked review]
 * @return {[object]} saved [the review that stands, null when the game's state refused it (no longer closed, its expireAt changed, or two collisions)]
 */
async function saveReviewOnce(gameData, review) {
	const kept = gameData.reviewed && await loadReview(gameData.game_id.S);
	if (kept) { return kept; }
	if (await saveReview(gameData, review)) { return review; }
	return loadReview(gameData.game_id.S); // Another save landed since the read, or null: the condition failed on the state, not on a review
}

/* ---------------------------------------------------------------- */
// Load review (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A game's saved review. One still on the game item (saved before #587) is moved to its own item first, unless another
 * write got there or the game's expireAt changed since the read: then it is answered from the game & the next read moves it
 * @param  {[string]} gameId
 * @return {[object]} review [the saved review, null when the game has none]
 */
async function loadReview(gameId) {
	const saved = (await dbClient.connection.getItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: reviewKey(gameId) } }, ConsistentRead: true })).Item;
	if (saved) { return JSON.parse(saved.review.S); }

	const game = (await dbClient.connection.getItem({
		TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: gameId } }, ConsistentRead: true, ProjectionExpression: "review, expireAt"
	})).Item;
	if (!game?.review) { return null; }
	// Moved or not (another read moved it first, another write held it, or its expireAt changed since the read), the game's copy is the same review: a review is never changed
	await writeReview(gameId, game.review.S, game.expireAt, {
		UpdateExpression: "SET reviewed = :reviewed REMOVE review",
		ConditionExpression: "attribute_exists(review)", // Not moved since the read. writeReview adds the expireAt check
		ExpressionAttributeValues: { ":reviewed": { BOOL: true } }
	});
	return JSON.parse(game.review.S);
}

/* ---------------------------------------------------------------- */
// Expire review
/* ---------------------------------------------------------------- */
/**
 * @description Gives a game's review item the expireAt just set on its game (a dropped AI game, db.users.js), so TTL takes both together.
 * A game with no review item gets none made
 * @param  {[string]} gameId
 * @param  {[object]} expireAt [the game's new expireAt ({ N })]
 */
async function expireReview(gameId, expireAt) {
	await dbClient.conditional("updateItem", {
		TableName: dbClient.CHESS_TABLE,
		Key: { game_id: { S: reviewKey(gameId) } },
		UpdateExpression: "SET expireAt = :expireAt",
		ConditionExpression: "attribute_exists(game_id)",
		ExpressionAttributeValues: { ":expireAt": expireAt }
	});
}

/* ---------------------------------------------------------------- */
// Delete review
/* ---------------------------------------------------------------- */
/**
 * @description Deletes a game's review item, when its game is deleted (db.erase.js). Nothing happens when there is none
 * @param  {[string]} gameId
 */
async function deleteReview(gameId) {
	await dbClient.connection.deleteItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: reviewKey(gameId) } } });
}


module.exports = { saveReview, saveReviewOnce, loadReview, expireReview, deleteReview };
