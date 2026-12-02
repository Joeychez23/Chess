/*
 *  db.review.js  --  data service
 *	Chess Move Engine
 *  A finished game's review (the chess server's Stockfish analysis): saved once on the game item, as a JSON string like moves
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dbClient = require("./db.client.js");

/* ---------------------------------------------------------------- */
// Save review (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a closed game's review, only once: a game that already has one keeps it.
 * It never touches expireAt: a signed-in player's finished game already has none, and Delete my data's expiry must stand
 * @param  {[object]} gameData [the closed game item from retrieveGame]
 * @param  {[object]} review [the checked review, stored as JSON]
 * @return {[boolean]} saved [false when the game already had a review or isn't closed]
 */
async function saveReview(gameData, review) {
	const params = {
		TableName: dbClient.CHESS_TABLE,
		Key: {
			game_id: { S: gameData.game_id.S }
		},
		UpdateExpression: "SET review = :review",
		ConditionExpression: "attribute_not_exists(review) AND #state = :closed", // One review per game, only a finished one
		ExpressionAttributeNames: { "#state": "state" }, // "state" is a DynamoDB reserved word
		ExpressionAttributeValues: {
			":review": { S: JSON.stringify(review) },
			":closed": { S: "CLOSED" }
		}
	}
	const saved = await dbClient.updateOrConflict(params, `Review not saved: ${gameData.game_id.S}`);
	return saved.status == 200;
}


module.exports = { saveReview };
