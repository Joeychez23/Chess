/*
 *  db.explorer.js  --  data service
 *	Opening Explorer Cache
 *  The opening explorer's cache: one chess_db item per database & position (explorer-<sha256>), the Lichess answer as a JSON string
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dbClient = require("./db.client.js");

const EXPLORER_TTL = 60 * 60 * 24 * 30; // A cached answer expires 30 days after it was saved (seconds)

/* ---------------------------------------------------------------- */
// Load explorer (GET)
/* ---------------------------------------------------------------- */
/**
 * @description Reads a cached explorer answer. One past its expireAt is treated as gone: DynamoDB's TTL deletes it up to days late
 * @param  {[string]} key [explorer-<64 hex>]
 * @return {[object]} data [the saved answer, or null]
 */
async function loadExplorer(key) {
	const response = await dbClient.connection.getItem({ TableName: dbClient.CHESS_TABLE, Key: { game_id: { S: key } } });
	const item = response.Item;
	if (!item?.explorer || !(Number(item.expireAt?.N) > Math.floor(Date.now() / 1000))) { return null; } // NO expireAt IS GONE TOO
	try { return JSON.parse(item.explorer.S); } catch { return null; } // A DAMAGED ANSWER IS A MISS, IT'S SAVED AGAIN
}

/* ---------------------------------------------------------------- */
// Save explorer (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves (or replaces) a cached explorer answer for EXPLORER_TTL
 * @param  {[string]} key [explorer-<64 hex>]
 * @param  {[object]} data [the trimmed answer, stored as JSON]
 */
async function saveExplorer(key, data) {
	await dbClient.connection.putItem({
		TableName: dbClient.CHESS_TABLE,
		Item: {
			game_id: { S: key },
			explorer: { S: JSON.stringify(data) },
			expireAt: { N: `${Math.floor(Date.now() / 1000) + EXPLORER_TTL}` }
		}
	});
}


module.exports = { EXPLORER_TTL, loadExplorer, saveExplorer };
