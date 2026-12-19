/*
 *  db.invites.js  --  data service
 *	Friend Invites & Challenge Links
 *  Accept, take the open seat, and delete (the game lists move in db.users.js movePlayersGame)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { moveDeadline, deadlineWarnAt, OPEN_SEAT } = require("../utils/games.js");
const dbClient = require("./db.client.js");
const dbUsers = require("./db.users.js");

/* ---------------------------------------------------------------- */
// Accept invite (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description The invited player accepted: PENDING -> OPEN & the game moves from requested_games to open_games for both players
 * @param  {[object]} gameData [PENDING game item from retrieveGame]
 * @param  {[array]} claims [both players' claims, saved with the accept (db.users.js startWithClaims)]
 * @return {[object]} response [{ status, game_data, message } | { status: 409, message, busy: [ids] } (a claim lost)]
 */
async function acceptInvite(gameData, claims) {
	const gameId = gameData.game_id.S;
	const deadline = moveDeadline(gameData); // The first move's time starts now
	const params = {
		TableName: dbClient.CHESS_TABLE,
		Key: {
			game_id: { S: gameId }
		},
		ConditionExpression: '#state = :pending', // Only one accept wins, a decline may have gotten there first
		ExpressionAttributeNames: { "#state": "state" }, // "state" is a DynamoDB reserved word
		ExpressionAttributeValues: {
			":open": { S: "OPEN" },
			":pending": { S: "PENDING" },
			":expireAt": { N: dbClient.expireTime() }
		}
	}
	const set = ["#state = :open", "expireAt = :expireAt"]; // The 25 days start from the accept
	if (deadline) {
		set.push("move_deadline = :move_deadline");
		params.ExpressionAttributeValues[":move_deadline"] = { N: deadline };
	}
	const due = addToDueList(params, set, { ...gameData, state: { S: "OPEN" }, ...(deadline ? { move_deadline: { N: deadline } } : {}) });
	params.UpdateExpression = `SET ${set.join(", ")}`;

	const saved = await dbUsers.startWithClaims({ Update: params }, claims, gameId, `Invite was already answered: ${gameId}`);
	if (saved.status != 200) { return saved; }

	const listError = await dbUsers.movePlayersGame(gameData, gameId, "requested_games", "open_games");
	if (listError) { throw listError; }

	gameData.state = { S: "OPEN" };
	if (deadline) { gameData.move_deadline = { N: deadline }; }
	Object.assign(gameData, due);
	return {
		status: 200,
		game_data: gameData,
		message: `Accepted game id: ${gameId}`
	}
}

/* ---------------------------------------------------------------- */
// Take open seat (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description A player opened a challenge link & joined: they take the seat, PENDING -> OPEN & the game goes on both players' open_games
 * @param  {[object]} gameData [PENDING challenge game item from retrieveGame]
 * @param  {[string]} seat [openSeat(gameData), "w" or "b"]
 * @param  {[string]} playerId [the player taking it]
 * @param  {[string]} name [their username or screenname, left out = the game has no name for them]
 * @param  {[array]} claims [both players' claims, saved with the seat (db.users.js startWithClaims)]
 * @return {[object]} response [{ status, game_data, message } | { status: 409, message: "Game is taken" }
 * | { status: 409, message, busy: [ids] } (a claim lost)]
 */
async function takeOpenSeat(gameData, seat, playerId, name, claims) {
	const gameId = gameData.game_id.S;
	const side = seat == "w" ? "white" : "black";
	const deadline = moveDeadline(gameData); // The first move's time starts now
	const params = {
		TableName: dbClient.CHESS_TABLE,
		Key: {
			game_id: { S: gameId }
		},
		ConditionExpression: `#state = :pending AND ${side}_player_id = :seat`, // Only one player wins the seat, a cancel may have gotten there first
		ExpressionAttributeNames: { "#state": "state" },
		ExpressionAttributeValues: {
			":open": { S: "OPEN" },
			":pending": { S: "PENDING" },
			":expireAt": { N: dbClient.expireTime() },
			":player": { S: playerId },
			":seat": { S: OPEN_SEAT }
		}
	}
	const set = ["#state = :open", "expireAt = :expireAt", `${side}_player_id = :player`]; // The 25 days start from the join
	if (name) {
		set.push(`${side}_name = :name`);
		params.ExpressionAttributeValues[":name"] = { S: name };
	}
	if (deadline) {
		set.push("move_deadline = :move_deadline");
		params.ExpressionAttributeValues[":move_deadline"] = { N: deadline };
	}
	const due = addToDueList(params, set, { ...gameData, state: { S: "OPEN" }, ...(deadline ? { move_deadline: { N: deadline } } : {}) });
	params.UpdateExpression = `SET ${set.join(", ")}`;

	const taken = await dbUsers.startWithClaims({ Update: params }, claims, gameId, "Game is taken");
	if (taken.status != 200) { return taken; }

	const game = { ...gameData, ...due, state: { S: "OPEN" }, [`${side}_player_id`]: { S: playerId } };
	if (name) { game[`${side}_name`] = { S: name }; }
	if (deadline) { game.move_deadline = { N: deadline }; }
	const listError = await dbUsers.movePlayersGame(game, gameId, "requested_games", "open_games");
	if (listError) { throw listError; }

	return {
		status: 200,
		game_data: game,
		message: `Joined game id: ${gameId}`
	}
}

/**
 * @description Puts a game that just started on the due list (db.client.js DUE_VALUE) when it has a deadline warning: adds due & warn_at to the
 * accept's or the join's update
 * @param  {[object]} params [the updateItem params, its ExpressionAttributeNames & ExpressionAttributeValues (both must exist) changed in place.
 * Its UpdateExpression isn't read or written: the caller builds it from set afterwards, so the expression may have any other clause]
 * @param  {[array]} set [the UpdateExpression's SET terms so far, added to]
 * @param  {[object]} started [the game as it'll be saved: OPEN, with its new move_deadline]
 * @return {[object]} attributes [{ due, warn_at } as saved, {} when it has no warning]
 */
function addToDueList(params, set, started) {
	const warnAt = deadlineWarnAt(started);
	if (!warnAt) { return {}; }
	const attributes = { due: { S: dbClient.DUE_VALUE }, warn_at: { N: `${warnAt}` } };
	set.push("#due = :due", "warn_at = :warn_at");
	params.ExpressionAttributeNames["#due"] = "due";
	Object.assign(params.ExpressionAttributeValues, { ":due": attributes.due, ":warn_at": attributes.warn_at });
	return attributes;
}

/* ---------------------------------------------------------------- */
// Delete invite (DELETE)
/* ---------------------------------------------------------------- */
/**
 * @description A declined or cancelled invite: the PENDING game is deleted & dropped from both players' requested_games
 * @param  {[object]} gameData [PENDING game item from retrieveGame]
 * @return {[object]} response [{ status, message }]
 */
async function deleteInvite(gameData) {
	const gameId = gameData.game_id.S;
	const params = {
		TableName: dbClient.CHESS_TABLE,
		Key: {
			game_id: { S: gameId }
		},
		ConditionExpression: '#state = :pending', // An accepted game is never deleted
		ExpressionAttributeNames: { "#state": "state" },
		ExpressionAttributeValues: {
			":pending": { S: "PENDING" }
		}
	}

	if (await dbClient.conditional("deleteItem", params) === null) { return { status: 409, message: `Invite was already answered: ${gameId}` }; }

	const listError = await dbUsers.movePlayersGame(gameData, gameId, "requested_games", null);
	if (listError) { throw listError; }

	return {
		status: 200,
		message: `Deleted invite id: ${gameId}`
	}
}

module.exports = {
	acceptInvite,
	takeOpenSeat,
	deleteInvite
};
