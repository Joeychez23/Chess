/*
 *  backfillRecords.js  --  data service
 *	Records Backfill (#112, #69)
 *  Rows from before records have no friend_wins ... ai_draws and no board, so the profile reads zeros and the rating-board index skips them.
 *  Run once with an admin's AWS credentials after terraform apply and before the data service with records deploys: node scripts/backfillRecords.js
 *  (DYNAMODB_REGION, us-west-2 by default). Before that deploy it can be run again (a row it finished is marked record_backfilled and skipped). NEVER after it: a player who signed up since has no mark, and their games, already counted as they ended, would be counted twice. The data service's own role can't Scan,
 *  so this doesn't run on the instance. Counts only finished games on the player's closed_games list that are still in chess_db: AI games the TTL deleted
 *  are gone, and a finished game left on open_games isn't counted. If a run fails part way, run it again until it finishes before deploying
 *
 */

const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const { countRecords, RECORD_FIELDS } = require("../utils/record.js");
const { PROVISIONAL_GAMES } = require("../utils/rating.js");

const USER_TABLE = "user_db";
const CHESS_TABLE = "chess_db";
const BATCH_GET_KEYS = 100; // DynamoDB's batch get limit
const BATCH_READ_TRIES = 6;
const BATCH_READ_DELAY = 100; // ms, doubled each try

/**
 * @description Reads games by id, 100 keys a call, until DynamoDB has read every key. A game the TTL deleted is just missing
 * @param  {[object]} connection [a DynamoDB client]
 * @param  {[array]} gameIds [game ids, no repeats]
 * @return {[array]} games [game items]
 */
async function readGames(connection, gameIds) {
	let games = [];
	for (let start = 0; start < gameIds.length; start += BATCH_GET_KEYS) {
		let keys = gameIds.slice(start, start + BATCH_GET_KEYS).map((gameId) => ({ game_id: { S: gameId } }));
		for (let i = 0; keys.length > 0; i++) {
			// Every key must be read: a row is marked done once, so a game left unread would never be counted
			if (i == BATCH_READ_TRIES) { throw new Error(`Batch get throttled: ${keys.length} games unread`); }
			if (i > 0) { await new Promise((resolve) => setTimeout(resolve, BATCH_READ_DELAY * 2 ** (i - 1))); }
			const response = await connection.batchGetItem({
				RequestItems: {
					[CHESS_TABLE]: {
						Keys: keys,
						ProjectionExpression: "game_id, white_player_id, black_player_id, moves, #state, #winner, #mode",
						ExpressionAttributeNames: { "#state": "state", "#winner": "winner", "#mode": "mode" } // DynamoDB reserved words
					}
				}
			});
			games = games.concat(response.Responses?.[CHESS_TABLE] || []);
			keys = response.UnprocessedKeys?.[CHESS_TABLE]?.Keys || [];
		}
	}
	return games;
}

/**
 * @description Adds every player's finished games to their totals and puts players with 10+ rated games on the rating board. A row marked done, or gone since the scan, is skipped
 * @param  {[object]} connection [a DynamoDB client]
 * @return {[object]} result [{ updated, skipped }]
 */
async function backfill(connection) {
	const result = { updated: 0, skipped: 0 };
	let ExclusiveStartKey;
	do {
		const page = await connection.scan({
			TableName: USER_TABLE,
			FilterExpression: "NOT begins_with(user_id, :claim)",
			ProjectionExpression: "user_id, closed_games, rated_games",
			ExpressionAttributeValues: { ":claim": { S: "username#" } },
			ExclusiveStartKey
		});
		for (const item of page.Items || []) {
			const userId = item.user_id.S;
			const gameIds = [...new Set(JSON.parse(item.closed_games?.S || "[]"))]; // A batch get fails on repeated keys
			// A replaced id can point at someone else's game
			const games = (await readGames(connection, gameIds)).filter((game) => game.white_player_id?.S == userId || game.black_player_id?.S == userId);
			const totals = countRecords(games, userId);

			const values = { ":true": { BOOL: true } };
			const sets = ["record_backfilled = :true"];
			if ((Number(item.rated_games?.N) || 0) >= PROVISIONAL_GAMES) {
				sets.push("board = :board");
				values[":board"] = { S: "rating" };
			}
			const adds = RECORD_FIELDS.filter((field) => totals[field] > 0).map((field) => {
				values[`:${field}`] = { N: `${totals[field]}` };
				return `${field} :${field}`;
			});

			try {
				await connection.updateItem({
					TableName: USER_TABLE,
					Key: { user_id: item.user_id },
					UpdateExpression: `SET ${sets.join(", ")}${adds.length ? ` ADD ${adds.join(", ")}` : ""}`,
					ConditionExpression: "attribute_exists(user_id) AND attribute_not_exists(record_backfilled)",
					ExpressionAttributeValues: values
				});
				result.updated++;
			} catch (err) {
				if (err.name != "ConditionalCheckFailedException") { throw err; }
				result.skipped++;
			}
		}
		ExclusiveStartKey = page.LastEvaluatedKey;
	} while (ExclusiveStartKey);
	return result;
}

if (require.main === module) {
	backfill(new DynamoDB({ region: process.env.DYNAMODB_REGION || "us-west-2" })).then((result) => {
		console.log(`Records backfill: ${result.updated} updated, ${result.skipped} skipped`);
	}).catch((err) => {
		console.error(err);
		process.exitCode = 1;
	});
}


module.exports = { backfill };
