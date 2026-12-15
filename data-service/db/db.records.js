/*
 *  db.records.js  --  data service
 *	Win / Loss / Draw Records (#112)
 *  Adds a finished game to both players' totals on their user_db rows (utils/record.js says which total). Needs only db.client.js & db.users.js:
 *  db.games.js calls this, so requiring it from here would make an import cycle
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { recordField } = require("../utils/record.js");
const dbClient = require("./db.client.js");
const { hasGameList } = require("./db.users.js"); // A guest has no user_db row

/* ---------------------------------------------------------------- */
// Add To Records
/* ---------------------------------------------------------------- */
/**
 * @description Adds one to each player's total for a game that just closed. ADD, not read-then-write, so two games ending at once both count.
 * A row that's gone (deleted account) isn't made again, a guest (no row) isn't written to, and a failed write is logged, never thrown: the game is already closed
 * @param  {[object]} gameData [game item]
 * @param  {[string]} winner ["w", "b" or "draw"]
 */
async function addToRecords(gameData, winner) {
	for (const color of ["w", "b"]) {
		const field = recordField(gameData, color, winner);
		if (!field) { continue; }
		const userId = color == "w" ? gameData.white_player_id.S : gameData.black_player_id.S;
		if (!hasGameList(userId, gameData.game_id.S)) { continue; } // Its conditional write would always fail, & a failed one is still billed
		try {
			await dbClient.conditional("updateItem", {
				TableName: dbClient.USER_TABLE,
				Key: { user_id: { S: userId } },
				UpdateExpression: "ADD #field :one",
				ConditionExpression: "attribute_exists(user_id)",
				ExpressionAttributeNames: { "#field": field },
				ExpressionAttributeValues: { ":one": { N: "1" } }
			});
		} catch (err) {
			console.log(`RECORD FAILED ${gameData.game_id?.S}: ${err.message}`); // A lost condition (the row is gone) isn't an error
		}
	}
}


module.exports = { addToRecords };
