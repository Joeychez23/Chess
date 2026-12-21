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
 * @description Why a cancelled transaction lost, one code per item ("None", "ConditionalCheckFailed", "TransactionConflict" ...)
 * @param  {[object]} err
 * @return {[array]} codes [empty for any other error]
 */
function cancelCodes(err) {
	return err.name == "TransactionCanceledException" ? (err.CancellationReasons || []).map(({ Code }) => Code) : [];
}

/**
 * @description Writes a review item & marks its game reviewed, both or neither
 * @param  {[string]} gameId
 * @param  {[string]} text [the review as JSON]
 * @param  {[object]} expireAt [the game's expireAt ({ N }), copied so TTL takes the review with the game, or undefined]
 * @param  {[object]} gameUpdate [the game item's UpdateExpression, ConditionExpression & their names & values]
 * @param  {[boolean]} retry [true: a try that only met another write at once is tried once more]
 * @return {[boolean]} written [false when a condition failed, or both tries met another write]
 */
async function writeReview(gameId, text, expireAt, gameUpdate, retry = true) {
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [
			{ Put: {
				TableName: dbClient.CHESS_TABLE,
				Item: { game_id: { S: reviewKey(gameId) }, review: { S: text }, ...(expireAt ? { expireAt } : {}) },
				ConditionExpression: "attribute_not_exists(game_id)"
			} },
			{ Update: { TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: gameId } }, ...gameUpdate } }
		] });
		return true;
	} catch (err) {
		const codes = cancelCodes(err);
		if (codes.includes("ConditionalCheckFailed")) { return false; }
		if (codes.includes("TransactionConflict")) { return retry && writeReview(gameId, text, expireAt, gameUpdate, false); }
		throw err;
	}
}

/* ---------------------------------------------------------------- */
// Save review (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a closed game's review, only once: a game that already has one keeps it. The game's expireAt (a signed-in
 * player's finished game has none) is copied to the review item, never changed, so TTL takes both together
 * @param  {[object]} gameData [the closed game item from retrieveGame]
 * @param  {[object]} review [the checked review, stored as JSON]
 * @return {[boolean]} saved [false when the game already has a review or isn't closed]
 */
async function saveReview(gameData, review) {
	return writeReview(gameData.game_id.S, JSON.stringify(review), gameData.expireAt, {
		UpdateExpression: "SET reviewed = :reviewed",
		// Only a finished game. review: one saved on the game item before #587. No reviewed check: the review item's put keeps one per game,
		// & a game whose review item is gone takes a new one. expireAt as read: one set since (a dropped AI game, db.users.js) isn't missed on the review item
		ConditionExpression: `attribute_not_exists(review) AND #state = :closed AND ${gameData.expireAt ? "expireAt = :expireAt" : "attribute_not_exists(expireAt)"}`,
		ExpressionAttributeNames: { "#state": "state" }, // "state" is a DynamoDB reserved word
		ExpressionAttributeValues: { ":reviewed": { BOOL: true }, ":closed": { S: "CLOSED" }, ...(gameData.expireAt ? { ":expireAt": gameData.expireAt } : {}) }
	});
}

/* ---------------------------------------------------------------- */
// Load review (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A game's saved review. One still on the game item (saved before #587) is moved to its own item first
 * @param  {[string]} gameId
 * @return {[object]} review [the saved review, null when the game has none]
 */
async function loadReview(gameId) {
	const read = async () => (await dbClient.connection.getItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: reviewKey(gameId) } }, ConsistentRead: true })).Item;
	const saved = await read();
	if (saved) { return JSON.parse(saved.review.S); }

	const game = (await dbClient.connection.getItem({
		TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: gameId } }, ConsistentRead: true, ProjectionExpression: "review, expireAt"
	})).Item;
	if (!game?.review) { return null; }
	const moved = await writeReview(gameId, game.review.S, game.expireAt, {
		UpdateExpression: "SET reviewed = :reviewed REMOVE review",
		ConditionExpression: "attribute_exists(review)", // Not moved since the read (a review is never changed)
		ExpressionAttributeValues: { ":reviewed": { BOOL: true } }
	});
	if (moved) { return JSON.parse(game.review.S); }
	const landed = await read(); // Another read moved it first, or nothing moved yet (another write held it): the game's copy is the same review
	return JSON.parse((landed || game).review.S);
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


module.exports = { reviewKey, saveReview, loadReview, deleteReview };
