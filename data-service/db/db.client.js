/*
 *  db.client.js  --  data service
 *  The one DynamoDB client every db/ file shares, the table names, the constants more than one file uses,
 *  and the primitives they share: the batch get that asks again for unread keys, the conditional write and a cancelled transaction's codes
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { DynamoDB } = require("@aws-sdk/client-dynamodb");
const config = require("../config");
const dynamo = require("../utils/dynamo.js");

// The region comes from DYNAMODB_REGION (us-west-2 by default). Credentials come from ~/.aws locally, or the data service's IAM role on AWS.
// Every db/ file uses this one client: the tests swap DynamoDB.prototype's methods, and two clients would mean two connection pools
const connection = new DynamoDB({ region: config.dynamoRegion });

// Table names match terraform/aws-enviroment/locals.tf (the folder really is spelled that way)
const CHESS_TABLE = "chess_db"; // Key: game_id (S)
const REPORT_TABLE = process.env.REPORT_TABLE || "report_db"; // Key: report_id (S). Reported chat messages & players (#110)
const USER_TABLE = "user_db"; // Key: user_id (S). Players' rows, and the username#<name> items that hold each username (claimUsername)
const PUZZLE_TABLE = "puzzle_db"; // Key: pk (S) & sk (S). Puzzles (p#<id> / p), their pick items by band (b#<band>[#<theme>] / <8 hex>#<id>) & players' attempts (u#<user_id> / <puzzle id>)

const GAME_TTL = 60 * 60 * 24 * 25; // Games expire 25 days after the last move (seconds)
const LIST_SAVE_TRIES = 5; // A save that lost a race reads the row again and retries
const BATCH_READ_TRIES = 5; // A throttled batch get (UnprocessedKeys) asks again for the keys it didn't read
const BATCH_READ_DELAY = 50; // Milliseconds before the first retry, doubled each try
const { BATCH_GET_KEYS } = dynamo;
// A timed friend game that's still going is on the due list (the due-games index: due & warn_at, its deadline warning's time, db.notify.js).
// Every save sets warn_at again, the game's end or a claim takes both off
const DUE_VALUE = "friend";
const LIVE_VALUE = "friend"; // What live holds on a watchable friend game that's going (the live-games index, db.watch.js)

/* ---------------------------------------------------------------- */
// Expire Time
/* ---------------------------------------------------------------- */
/**
 * @description Builds the expireAt value DynamoDB TTL reads on chess_db
 * @return {[string]} expireAt [epoch SECONDS as a string, the SDK only takes strings for N]
 */
function expireTime() {
	return `${Math.floor(Date.now() / 1000) + GAME_TTL}`;
}

/* ---------------------------------------------------------------- */
// Check Tables
/* ---------------------------------------------------------------- */
/**
 * @description Reads a key that's never saved from each table (GET /health/tables), the cheapest call this role is allowed.
 * Throws when DynamoDB can't answer
 */
async function checkTables() {
	await Promise.all([
		connection.getItem({ TableName: CHESS_TABLE, Key: { game_id: { S: "health-check" } } }),
		connection.getItem({ TableName: USER_TABLE, Key: { user_id: { S: "health-check" } } }),
		connection.getItem({ TableName: REPORT_TABLE, Key: { report_id: { S: "health-check" } } }),
		connection.getItem({ TableName: PUZZLE_TABLE, Key: { pk: { S: "health-check" }, sk: { S: "health-check" } } })
	]);
}

/* ---------------------------------------------------------------- */
// Batch get
/* ---------------------------------------------------------------- */
/**
 * @description utils/dynamo.js batchGetAll on this client, BATCH_READ_TRIES per batch with BATCH_READ_DELAY backoff
 * @param  {[string]} table [the table name]
 * @param  {[array]} keys [DynamoDB keys, no duplicates]
 * @param  {[object]} read [{ ProjectionExpression, ExpressionAttributeNames? }]
 * @return {[object]} read [{ items, unread }]
 */
function readKeys(table, keys, read) {
	return dynamo.batchGetAll(connection, table, keys, read, BATCH_READ_TRIES, BATCH_READ_DELAY);
}

/**
 * @description Reads the games of a player's game list (db.prune.js) or of the players on the friends list (db.watch.js), so a game is never
 * missed: a game left out would let a check that it's open pass (Delete my data, one friend game at a time)
 * @param  {[array]} gameIds [game ids, no duplicates]
 * @param  {[string]} listName [the list they're from, for the error]
 * @param  {[array]} extraFields [attributes read beside the usual ones (pruneClosedGames: moves)]
 * @return {[array]} games [the games that exist, in any order]
 * @throws when some keys are still unread after BATCH_READ_TRIES, or the batch get fails (the route answers 500, the chess server 503)
 */
async function readListGames(gameIds, listName, extraFields = []) {
	const { items, unread } = await readKeys(CHESS_TABLE, gameIds.map((gameId) => ({ game_id: { S: gameId } })), {
		// The game exists, who's in it, whether it's an AI game, how it started, how it ended, its opening, when the next move is due
		// (Your games, Finished games & invites), whether it's a Chess Cards game (Home opens it as one) and a timed game's clocks & board
		// (whose clock is running, so closeOverdueGames sees a flagged game) and a matched online game's abort_at (so it sees an aborted one),
		// and each open game's board and piece facing, Home draws it. Plus the caller's extraFields
		ProjectionExpression: "game_id, white_player_id, black_player_id, white_name, black_name, #state, #winner, #reason, ai_level, start_params, inviter_id, opening, move_deadline, #mode, game_board, w_knight, b_knight, w_piece, b_piece, white_ms, black_ms, turn_started_at, abort_at"
			+ extraFields.map((field) => `, ${field}`).join(""),
		// "mode" is a DynamoDB reserved word, like "state"
		ExpressionAttributeNames: { "#state": "state", "#winner": "winner", "#reason": "reason", "#mode": "mode" }
	});
	if (unread) {
		console.log(`Game list check throttled (${listName}): ${unread} games unread after ${BATCH_READ_TRIES} tries`);
		throw new Error(`Game list check throttled (${listName})`);
	}
	return items;
}

/* ---------------------------------------------------------------- */
// Conditional writes
/* ---------------------------------------------------------------- */
/**
 * @description Runs a conditional write. A failed condition (another request saved first, or the item moved on) is an answer, not an error
 * @param  {[string]} method ["putItem", "updateItem" or "deleteItem"]
 * @param  {[object]} params [its params, with a ConditionExpression]
 * @param  {[array]} alsoLost [other error names that count as a lost condition (updateUser: TransactionConflictException)]
 * @return {[object]} response [DynamoDB's answer, null when the condition failed]
 * @throws any other error
 */
async function conditional(method, params, alsoLost = []) {
	try {
		return await connection[method](params);
	} catch (err) {
		if (err.name == "ConditionalCheckFailedException" || alsoLost.includes(err.name)) { return null; }
		throw err;
	}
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
 * @description Runs a conditional update. When the condition fails (another request saved first, or the game moved on), the caller
 * gets its conflict reply instead of an error. Any other error is thrown
 * @param  {[object]} params [updateItem params with a ConditionExpression]
 * @param  {[string]} conflictMessage [the message when the condition failed]
 * @return {[object]} saved [{ status: 200, response (DynamoDB's answer) } | { status: 409, message: conflictMessage }]
 */
async function updateOrConflict(params, conflictMessage) {
	const response = await conditional("updateItem", params);
	return response === null ? { status: 409, message: conflictMessage } : { status: 200, response };
}

module.exports = {
	connection,
	CHESS_TABLE,
	USER_TABLE,
	REPORT_TABLE,
	PUZZLE_TABLE,
	LIST_SAVE_TRIES,
	BATCH_READ_TRIES,
	BATCH_READ_DELAY,
	BATCH_GET_KEYS,
	DUE_VALUE,
	LIVE_VALUE,
	expireTime,
	checkTables,
	readKeys,
	readListGames,
	conditional,
	cancelCodes,
	updateOrConflict
};
