/*
 *  db.profiles.js  --  data service
 *	Profiles & the Leaderboard (#113, #114, #69)
 *  A player's profile (rating, record, recent games, rating history) and the top rated players from the rating-board index.
 *  Reads only: the game list is read here, never pruned or written back (db.prune.js does that)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { readRecord } = require("../utils/record.js");
const { readRating } = require("../utils/rating.js");
const { readPuzzleRating } = require("../utils/glicko2.js");
const { isAiGame } = require("../utils/games.js");
const dbClient = require("./db.client.js");
const dbUsers = require("./db.users.js");
const dbWatch = require("./db.watch.js");
const { readFriendLists, batchReadPlayers } = require("./db.friends.js");

const PROFILE_GAMES = 20; // Recent games a profile lists
const HISTORY_GAMES = 100; // Newest closed games read for the list & the rating history (one batch get holds 100 keys)
const LEADERBOARD_SIZE = 50; // Players the leaderboard shows
const RATING_INDEX = "rating-board"; // Rows with board = "rating" (10+ rated games) by rating, matches terraform/modules/dynamodb

/* ---------------------------------------------------------------- */
// Retrieve Profile
/* ---------------------------------------------------------------- */
/**
 * @description A player's profile from their row & their newest closed games
 * @param  {[string]} userId [the player's user_id]
 * @param  {[string]} username [their username, as the caller found it]
 * @param  {[string]} requesterId [who's looking, left out = nobody: no blocked field]
 * @return {[object]} response [status 200 with player_id, username, rating, puzzle_rating ({ rating, rd, vol, attempts }), record, games (newest first), rating_history (oldest first),
 * watch_game_id (their open friend game when it can be watched, else null, db.watch.js), blocked (the requester blocked them, #111),
 * names ({ [player_id]: username }, the listed friend games' opponents as they're named now, left out when they can't be read),
 * 404 when the row is gone]
 */
async function retrieveProfile(userId, username, requesterId) {
	const user = await dbUsers.retrieveUser(userId);
	if (user.status != 200) { return { status: 404, message: "Username not found" }; }
	const ids = [...new Set(JSON.parse(user.user_data.closed_games?.S || "[]"))].slice(-HISTORY_GAMES); // A batch get fails on duplicate keys
	const found = await batchReadGames(ids);
	const games = ids.map((id) => found.get(id))
		.filter((item) => item?.state?.S == "CLOSED" && (item.white_player_id?.S == userId || item.black_player_id?.S == userId))
		.reverse(); // THE NEWEST ID IS LAST IN closed_games
	const listed = games.slice(0, PROFILE_GAMES);
	const watchIds = await dbWatch.watchGameIds([user.user_data], requesterId);
	const names = await opponentNames(listed, userId);
	return {
		status: 200,
		player_id: userId,
		username,
		rating: readRating(user.user_data),
		puzzle_rating: readPuzzleRating(user.user_data),
		record: readRecord(user.user_data),
		games: listed,
		rating_history: ratingHistory([...games].reverse(), userId),
		watch_game_id: watchIds[userId],
		...(names ? { names } : {}),
		...(requesterId ? { blocked: readFriendLists((await dbUsers.retrieveUser(requesterId, true)).user_data).blocked.includes(userId) } : {}),
		message: `Profile: ${username}`
	};
}

/**
 * @description The current usernames of the opponents in a profile's friend games, in one batch get (a renamed opponent shows their new name)
 * @param  {[array]} games [game items, at most PROFILE_GAMES]
 * @param  {[string]} userId [the profile's owner]
 * @return {[object]} names [{ [player_id]: username }, players whose row is gone aren't in it, undefined when the read failed]
 */
async function opponentNames(games, userId) {
	const ids = [...new Set(games.filter((item) => !isAiGame(item))
		.map((item) => (item.white_player_id?.S == userId ? item.black_player_id?.S : item.white_player_id?.S)).filter(Boolean))];
	try {
		return Object.fromEntries([...await batchReadPlayers(ids)].map(([id, row]) => [id, row.username.S]));
	} catch (err) {
		console.log(`Profile opponent names not read: ${err.message}`); // THE SAVED NAMES SHOW INSTEAD
		return undefined;
	}
}

/**
 * @description The player's rating after each rated game, with the rating before the first one as the first point
 * @param  {[array]} games [game items, oldest first]
 * @param  {[string]} userId [the player]
 * @return {[array]} history [{ at, rating }, oldest first, [] with no rated games]
 */
function ratingHistory(games, userId) {
	const history = [];
	for (const item of games) {
		if (!item.ratings?.S) { continue; }
		const ratings = JSON.parse(item.ratings.S);
		const side = ratings[item.white_player_id.S == userId ? "w" : "b"];
		if (!side) { continue; } // THE PLAYER'S ROW WAS GONE WHEN THE GAME WAS RATED
		if (!history.length) { history.push({ at: ratings.at, rating: side.before }); }
		history.push({ at: ratings.at, rating: side.after });
	}
	return history;
}

/**
 * @description Reads games by id in one batch get, asking again for keys a throttled read left (like db.friends.js's batchReadPlayers)
 * @param  {[array]} gameIds [at most 100 game ids]
 * @return {[Map]} games [game_id -> game item, games that are gone aren't in it]
 */
async function batchReadGames(gameIds) {
	const games = new Map();
	let keys = gameIds.map((gameId) => ({ game_id: { S: gameId } }));
	for (let i = 0; i < dbClient.BATCH_READ_TRIES && keys.length; i++) {
		if (i > 0) { await new Promise((resolve) => setTimeout(resolve, dbClient.BATCH_READ_DELAY * 2 ** (i - 1))); }
		const response = await dbClient.connection.batchGetItem({ RequestItems: { [dbClient.CHESS_TABLE]: {
			Keys: keys,
			ProjectionExpression: "game_id, white_player_id, black_player_id, white_name, black_name, #state, #winner, #reason, ai_level, start_params, opening, #mode, ratings",
			ExpressionAttributeNames: { "#state": "state", "#winner": "winner", "#reason": "reason", "#mode": "mode" }
		} } });
		for (const item of response.Responses?.[dbClient.CHESS_TABLE] || []) { games.set(item.game_id.S, item); }
		keys = response.UnprocessedKeys?.[dbClient.CHESS_TABLE]?.Keys || [];
	}
	if (keys.length) { throw new Error(`Profile games throttled: ${keys.length} unread after ${dbClient.BATCH_READ_TRIES} tries`); }
	return games;
}

/* ---------------------------------------------------------------- */
// Retrieve Leaderboard
/* ---------------------------------------------------------------- */
/**
 * @description The highest rated players with 10+ rated games, from the sparse rating-board index
 * @return {[object]} response [status 200 with players: [{ username, rating, rated_games }], highest first]
 */
async function retrieveLeaderboard() {
	const response = await dbClient.connection.query({
		TableName: dbClient.USER_TABLE,
		IndexName: RATING_INDEX,
		KeyConditionExpression: "board = :board",
		ExpressionAttributeValues: { ":board": { S: "rating" } },
		ProjectionExpression: "username, rating, rated_games",
		ScanIndexForward: false,
		Limit: LEADERBOARD_SIZE
	});
	const players = (response.Items || []).filter((item) => item.username)
		.map((item) => ({ username: item.username.S, ...readRating(item) }));
	return { status: 200, players, message: "Leaderboard" };
}


module.exports = { retrieveProfile, retrieveLeaderboard, PROFILE_GAMES, HISTORY_GAMES, LEADERBOARD_SIZE, RATING_INDEX };
