/*
 *  db.watch.js  --  data service
 *	Spectating: the friend games being played that can be watched (the live-games index) & which players have one
 *
 */

const { isAiGame, gameOpen, watchable, overdue } = require("../utils/games.js");
const dbClient = require("./db.client.js");

const LIVE_INDEX = "live-games"; // Games with live = "friend" by live_at, matches terraform/modules/dynamodb
const LIVE_VALUE = "friend"; // What live holds on a watchable friend game that's going
const LIVE_SIZE = 50; // Games the live list shows
const BATCH_GET_KEYS = 100; // The most keys one DynamoDB batch get takes
// What the live list reads: the names it shows & what overdue needs, must match the index's non_key_attributes in terraform/modules/dynamodb
const LIVE_FIELDS = ["game_id", "white_name", "black_name", "game_board", "move_deadline", "turn_started_at", "white_ms", "black_ms", "abort_at"];

/* ---------------------------------------------------------------- */
// Live Games
/* ---------------------------------------------------------------- */
/**
 * @description The friend games being played that can be watched, the newest move first. updateGame puts a game on the index (live & live_at)
 * & every ending takes it off, an abandoned game drops off with the table's TTL. The index projects no player id. An overdue game
 * (its player to move out of time, not yet closed by a read of the game) is left out
 * @return {[object]} response [{ status: 200, games: [{ game_id, white_name, black_name }] (at most LIVE_SIZE, a missing name is null), message }]
 */
async function retrieveLiveGames() {
	const response = await dbClient.connection.query({
		TableName: dbClient.CHESS_TABLE,
		IndexName: LIVE_INDEX,
		KeyConditionExpression: "live = :live",
		ExpressionAttributeValues: { ":live": { S: LIVE_VALUE } },
		ProjectionExpression: LIVE_FIELDS.join(", "),
		ScanIndexForward: false,
		Limit: LIVE_SIZE
	});
	// Overdue games are dropped after the Limit, so fewer than LIVE_SIZE can come back while more are on the index
	const games = (response.Items || []).filter((item) => !overdue(item)).map((item) => ({
		game_id: item.game_id.S,
		white_name: item.white_name?.S || null,
		black_name: item.black_name?.S || null
	}));
	return { status: 200, games, message: "Live games" };
}

/* ---------------------------------------------------------------- */
// Watch Game Ids
/* ---------------------------------------------------------------- */
/**
 * @description Each player's open friend game when it can be watched, for the Watch buttons on the friends list & profiles. Their newest open
 * friend game is the one pruneOpenGames calls friend_game_id (one at a time). Every row's open games are read together, in one batch get per
 * 100 ids, and a game TTL already deleted is just not watchable
 * @param  {[array]} userRows [user_db rows as DynamoDB returns them, with user_id & open_games]
 * @param  {[string]} viewerId [who's looking, left out = nobody: a game they play in has no id (they open it, they don't watch it)]
 * @return {[object]} ids [{ [user_id]: game id | null }, every id null when the games can't all be read: the friends list & the profile
 * still load, without their Watch buttons]
 */
async function watchGameIds(userRows, viewerId) {
	const listOf = (row) => JSON.parse(row.open_games?.S || "[]");
	const gameIds = [...new Set(userRows.flatMap(listOf))]; // A batch get fails on duplicate keys
	// Required here: db.prune.js needs db.games.js, which needs this file's LIVE_VALUE
	const { batchReadGames } = require("./db.prune.js");
	const games = new Map();
	try {
		for (let i = 0; i < gameIds.length; i += BATCH_GET_KEYS) {
			for (const game of await batchReadGames(gameIds.slice(i, i + BATCH_GET_KEYS), "open_games")) { games.set(game.game_id.S, game); }
		}
	} catch (err) {
		console.log(`Watch buttons hidden: ${err.message}`);
		games.clear(); // Half the games would show some buttons & wrongly hide others
	}
	const ids = {};
	for (const row of userRows) {
		const userId = row.user_id.S;
		const friendGame = listOf(row).map((gameId) => games.get(gameId))
			.filter((game) => game && !isAiGame(game) && gameOpen(game) && (game.white_player_id.S == userId || game.black_player_id.S == userId))
			.at(-1); // The newest is last in open_games
		const playing = friendGame && (friendGame.white_player_id.S == viewerId || friendGame.black_player_id.S == viewerId);
		ids[userId] = friendGame && watchable(friendGame) && !overdue(friendGame) && !playing ? friendGame.game_id.S : null;
	}
	return ids;
}



module.exports = { retrieveLiveGames, watchGameIds, LIVE_INDEX, LIVE_VALUE, LIVE_SIZE, LIVE_FIELDS };
