/*
 *  db.users.js  --  data service
 *	Players
 *  Players' rows in user_db: create, read, the game lists (and moving a game between them), ratings, settings, the last color, the username, and delete
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { readRating } = require("../utils/rating.js");
const { usernameKey, searchFields } = require("../utils/username.js");
const { AI_PLAYER_ID, hasUserRow } = require("../utils/games.js");
const { pages, inGroups } = require("../utils/dynamo.js");
const dbClient = require("./db.client.js");
const { reviewKey } = require("./db.review.js");

const GAME_LISTS = ["requested_games", "open_games", "closed_games"]; // A user_db row's game lists (JSON strings)
const CLOSED_GAMES_KEPT = 500; // Newest ids closed_games keeps, so the row stays far under DynamoDB's 400 KB item limit (Home reads 20, a profile 100)
const SETTINGS_SAVE_TRIES = 3; // A settings save that lost a race (an unsubscribe link at the same instant) reads the row again

/* ---------------------------------------------------------------- */
// Initialize user (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Creates a user row with empty game lists, unless another request already made it
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @return {[object]} response [{ status, user_data (the new row, or the one already there), message }]
 */
async function initializeUser(userId) {
	const params = {
		TableName: dbClient.USER_TABLE,
		Item: {
			user_id: { S: userId },
			open_games: { S: JSON.stringify([]) },
			requested_games: { S: JSON.stringify([]) },
			closed_games: { S: JSON.stringify([]) },
		},
		ConditionExpression: 'attribute_not_exists(user_id)' // Never wipes a row's game lists (a read can miss a row that was just made)
	}

	if (await dbClient.conditional("putItem", params) === null) { return await retrieveUser(userId, true); } // Already there, use it

	return {
		status: 200,
		user_data: params.Item,
		message: `user id: ${userId} initialized inside db`
	}
}

/* ---------------------------------------------------------------- */
// Retrieve user (GET)
/* ---------------------------------------------------------------- */
/**
 * @description Gets a user row by id, the game lists stay JSON strings
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @param  {[boolean]} consistent [true = a strongly consistent read (twice the read capacity), see retrieveGame]
 * @return {[object]} response [{ status, user_data, message }]
 */
async function retrieveUser(userId, consistent) {
	const params = {
		TableName: dbClient.USER_TABLE,
		Key: {
			user_id: { S: userId }
		},
		ConsistentRead: !!consistent
	}

	let response = await dbClient.connection.getItem(params);

	if (response.Item) {
		return {
			status: 200,
			user_data: response.Item,
			message: `Retrieved user id: ${response.Item.user_id.S}`
		}
	} else {
		return {
			status: 404,
			message: "User data not found"
		}
	}
}

/* ---------------------------------------------------------------- */
// Retrieve ratings (GET)
/* ---------------------------------------------------------------- */
/**
 * @description Gets players' ratings, for the game menu (GET /api/chess/game/:gameId/ratings)
 * @param  {[array]} userIds [auth0 user ids without "auth0|"]
 * @return {[object]} ratings [{ userId: { rating, rated_games } }, players without a row (or still unread when DynamoDB throttles) get the starting rating]
 */
async function retrieveRatings(userIds) {
	const ids = [...new Set(userIds)];
	const { items, unread } = await dbClient.readKeys(dbClient.USER_TABLE, ids.map((userId) => ({ user_id: { S: userId } })), { ProjectionExpression: "user_id, rating, rated_games" });
	// Only the menu shows them: a player still unread after the retries gets the starting rating, the other keeps theirs
	if (unread) { console.log(`Ratings throttled: ${unread} unread after ${dbClient.BATCH_READ_TRIES} tries`); }
	const ratings = {};
	for (const id of ids) { ratings[id] = readRating(items.find((item) => item.user_id.S == id)); }
	return ratings;
}

/* ---------------------------------------------------------------- */
// Update user (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves the game lists that changed, only if none of the lists changed since they were read
 * @param  {[object]} userData [user row from retrieveUser, its game lists are the JSON strings that were read]
 * @param  {[object]} gameLists [{ requested_games, open_games, closed_games } arrays to save]
 * @return {[object]} response [{ status, user_data, message }, status 409 when another request changed the lists first]
 */
async function updateUser(userData, gameLists) {
	const userId = userData.user_id.S;
	const changed = GAME_LISTS.filter((listName) => JSON.stringify(gameLists[listName]) != userData[listName].S);
	if (changed.length == 0) { return { status: 200, user_data: userData, message: `user id: ${userId} unchanged` }; } // Nothing to save

	const params = {
		TableName: dbClient.USER_TABLE,
		Key: {
			user_id: { S: userId }
		},
		UpdateExpression: `SET ${changed.map((listName) => `${listName} = :${listName}`).join(", ")}`,
		// Every list, an unchanged one can be stale too (a move that didn't find the game)
		ConditionExpression: GAME_LISTS.map((listName) => `${listName} = :old_${listName}`).join(" AND "),
		ExpressionAttributeValues: {},
		ReturnValues: "ALL_NEW" // The row as saved, no read back
	}
	for (const listName of changed) { params.ExpressionAttributeValues[`:${listName}`] = { S: JSON.stringify(gameLists[listName]) }; }
	for (const listName of GAME_LISTS) { params.ExpressionAttributeValues[`:old_${listName}`] = { S: userData[listName].S }; }

	// A TransactionConflictException is a conflict here too: a rating or username transaction is on this row right now, and the SDK doesn't retry it
	const response = await dbClient.conditional("updateItem", params, ["TransactionConflictException"]);
	if (response === null) { return { status: 409, message: `Game lists changed before the save: ${userId}` }; }

	return {
		status: 200,
		user_data: response.Attributes,
		message: `user id: ${userId} updated`
	}
}

/**
 * @description Changes a user's game lists without losing a change another request makes at the same time (an AI game ends
 * while an invite is accepted): when updateUser finds the lists changed since they were read, the row is read again & the change made again
 * @param  {[string]} userId [auth0 user id without "auth0|", the row is made if there isn't one]
 * @param  {[function]} change [(gameLists) => edits the { requested_games, open_games, closed_games } arrays, it can run more than once]
 * @return {[object]} response [{ status, user_data, message }]
 */
async function changeUserGames(userId, change) {
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		// Consistent: a read that lags can miss the game, and a change that finds nothing to move saves nothing
		let response = await retrieveUser(userId, true);
		if (!response.user_data) { response = await initializeUser(userId); }
		if (!response.user_data) { return response; }

		const gameLists = {};
		for (const listName of GAME_LISTS) { gameLists[listName] = JSON.parse(response.user_data[listName].S); }
		change(gameLists);

		response = await updateUser(response.user_data, gameLists);
		if (response.status == 200) { return response; }
	}

	console.log(`Game list save failed after ${dbClient.LIST_SAVE_TRIES} tries: ${userId}`);
	return { status: 500, message: `User attributes failed to update: ${userId}` };
}

/* ---------------------------------------------------------------- */
// One open friend game at a time (issue 577)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a friend game's start (a match, an accept, a join or a rematch) & each player's claim on it in one transaction.
 * A claim sets the row's open_friend_game to this game, only while it still holds the value the busy check read
 * (gameShared.friendGameCheck), so two starts that both passed the check can't both save. No claims: the start alone, as before
 * @param  {[object]} start [{ Put: params } or { Update: params }, a conditional write to chess_db]
 * @param  {[array]} claims [[{ playerId, seen (open_friend_game as read, null when the row had none) }], left out = no claims]
 * @param  {[string]} gameId [the game starting]
 * @param  {[string]} conflictMessage [the message when the start's own condition failed]
 * @return {[object]} saved [{ status: 200 } | { status: 409, message: conflictMessage } | { status: 409, message: "Player in another game", busy: [ids] }]
 * @throws any other error, or a cancelled transaction no condition explains
 */
async function startWithClaims(start, claims, gameId, conflictMessage) {
	const conflict = { status: 409, message: conflictMessage };
	if (!claims?.length) {
		const saved = await dbClient.conditional(start.Put ? "putItem" : "updateItem", start.Put || start.Update);
		return saved === null ? conflict : { status: 200 };
	}
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [start, ...claims.map((claim) => claimGameItem(claim, gameId))] }); // All or none
		return { status: 200 };
	} catch (err) {
		if (err.name !== "TransactionCanceledException") { throw err; }
		// A failed condition, or another transaction on the item right now: both are a lost race
		const lost = (err.CancellationReasons || []).map((reason) => ["ConditionalCheckFailed", "TransactionConflict"].includes(reason.Code));
		if (lost[0]) { return conflict; } // Checked first: a rematch the other press saved also moved the claims
		const busy = claims.filter((claim, i) => lost[i + 1]).map((claim) => claim.playerId);
		if (!busy.length) { throw err; }
		return { status: 409, message: "Player in another game", busy };
	}
}

/**
 * @description The transaction item for one player's claim: their row's open_friend_game becomes this game, only while it's still as read
 * @param  {[object]} claim [{ playerId, seen }]
 * @param  {[string]} gameId [the game starting]
 * @return {[object]} item [a transaction Update]
 */
function claimGameItem({ playerId, seen }, gameId) {
	return {
		Update: {
			TableName: dbClient.USER_TABLE,
			Key: { user_id: { S: playerId } },
			UpdateExpression: "SET open_friend_game = :game",
			// attribute_exists: never makes a bare row (initializeUser would then skip the game lists)
			ConditionExpression: `attribute_exists(user_id) AND ${seen ? "open_friend_game = :seen" : "attribute_not_exists(open_friend_game)"}`,
			ExpressionAttributeValues: { ":game": { S: gameId }, ...(seen ? { ":seen": { S: seen } } : {}) },
		},
	};
}

/* ---------------------------------------------------------------- */
// Move a game between game lists
/* ---------------------------------------------------------------- */
/**
 * @description moveUserGame for both players. Both are tried even when the first fails,
 * so one player's failed save doesn't leave the other's stale too
 * @param  {[object]} gameData [game item]
 * @param  {[string]} gameId [game id]
 * @param  {[string]} fromList [moveUserGame's fromList]
 * @param  {[string]} toList [moveUserGame's toList]
 * @return {[object]} error [the first failed save's error, for the caller to throw, null when both saved]
 */
async function movePlayersGame(gameData, gameId, fromList, toList) {
	const players = [gameData.white_player_id.S, gameData.black_player_id.S];
	const results = await Promise.allSettled(players.map((userId) => moveUserGame(userId, gameId, fromList, toList)));
	return results.find((result) => result.status == "rejected")?.reason || null;
}

/**
 * @description Moves a game id between a user's game lists: nowhere -> open_games or requested_games (a new game or invite),
 * open_games -> closed_games (closed), requested_games -> open_games (accepted), requested_games -> nowhere (declined or cancelled).
 * Home only lists open games & invites
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @param  {[string]} gameId [game id]
 * @param  {[string]} fromList ["requested_games" or "open_games", null only adds it]
 * @param  {[string]} toList ["requested_games", "open_games" or "closed_games", null just drops it]
 * @throws when the lists couldn't be saved (changeUserGames' 500 after LIST_SAVE_TRIES), so the route never answers 200 with stale lists
 */
async function moveUserGame(userId, gameId, fromList, toList) {
	if (!hasUserRow(userId, gameId)) { return; } // The AI, a guest & an open seat have no game lists

	let dropped = []; // The ids the saved try cut from closed_games (a try that lost its race sets it again)
	const response = await changeUserGames(userId, function moveGame(gameLists) {
		if (fromList) { gameLists[fromList] = gameLists[fromList].filter((listGameId) => listGameId != gameId); }
		if (toList && !gameLists[toList].includes(gameId)) { gameLists[toList][gameLists[toList].length] = gameId; } // Added once, a restart keeps the same game_id
		dropped = toList == "closed_games" ? trimClosedGames(gameLists) : [];
	});
	if (response.status != 200) { throw new Error(response.message); }
	if (dropped.length) { expireDroppedAiGames(dropped); } // Not awaited: a row from before the cap drops hundreds at once
}

/**
 * @description Cuts closed_games to its newest CLOSED_GAMES_KEPT ids, in place
 * @param  {[object]} gameLists [a row's game lists, as changeUserGames' change gets them]
 * @return {[array]} dropped [the ids cut, oldest first]
 */
function trimClosedGames(gameLists) {
	return gameLists.closed_games.splice(0, Math.max(0, gameLists.closed_games.length - CLOSED_GAMES_KEPT));
}

/**
 * @description Puts the 25 day expiry back on the AI games that fell off a player's closed_games: nothing can find them any more,
 * and nobody else sees them. A dropped friend game is kept, its opponent's list may still show it
 * @param  {[array]} gameIds [the game ids dropped from closed_games, oldest first]
 */
async function expireDroppedAiGames(gameIds) {
	for (const gameId of gameIds) {
		try {
			const expireAt = { N: dbClient.expireTime() };
			const expired = await dbClient.conditional("updateItem", {
				TableName: dbClient.CHESS_TABLE,
				Key: { game_id: { S: gameId } },
				UpdateExpression: "SET expireAt = :expireAt",
				// Never makes an item TTL already deleted, and leaves friend games alone
				ConditionExpression: "attribute_exists(game_id) AND (white_player_id = :ai OR black_player_id = :ai)",
				ExpressionAttributeValues: { ":expireAt": expireAt, ":ai": { S: AI_PLAYER_ID } }
			});
			if (!expired) { continue; }
			await dbClient.conditional("updateItem", { // Its review item (#587), so TTL takes both together. A game with none gets none made
				TableName: dbClient.CHESS_TABLE,
				Key: { game_id: { S: reviewKey(gameId) } },
				UpdateExpression: "SET expireAt = :expireAt",
				ConditionExpression: "attribute_exists(game_id)",
				ExpressionAttributeValues: { ":expireAt": expireAt }
			});
		} catch (err) {
			console.log(`Dropped AI game not expired: ${gameId}: ${err.message}`); // It's only kept, as before the cap
		}
	}
}

/* ---------------------------------------------------------------- */
// Last color (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves the side a player just started a game on, the Alternate color's next game is the opposite. AI & friend games alternate apart.
 * Its own attribute, so the game list saves never touch it. A failed save only repeats a color, the game has started so it's logged & not thrown
 * @param  {[string]} userId [auth0 user id without "auth0|", their row is there: the game was just added to their lists]
 * @param  {[boolean]} ai [true = their AI games, false = their friend games]
 * @param  {[string]} color ["w" or "b"]
 */
async function saveLastColor(userId, ai, color) {
	const params = {
		TableName: dbClient.USER_TABLE,
		Key: {
			user_id: { S: userId }
		},
		UpdateExpression: `SET ${ai ? "last_ai_color" : "last_friend_color"} = :color`,
		ConditionExpression: 'attribute_exists(user_id)', // Never makes a row without its game lists
		ExpressionAttributeValues: {
			':color': { S: color }
		}
	}
	try {
		await dbClient.connection.updateItem(params);
	} catch (err) {
		console.log(`Last color not saved: ${userId}: ${err.message}`);
	}
}

/* ---------------------------------------------------------------- */
// Update user settings (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a player's settings (the settings page) on their user_db row, merged over the stored ones so saving one box never wipes another.
 * It's its own attribute, so the game list saves never touch it. A player without a row (Delete my data since their last login) gets one from
 * initializeUser first, so the game lists are there too. Saved only over the settings read, up to SETTINGS_SAVE_TRIES reads
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @param  {[object]} settings [the fields to change: any of { ai_level, ai_color, friend_color, status_display, chat }, checked in userController.js]
 * @return {[object]} response [{ status, user_data (the row as saved), message } | { status: 500, message } when every try lost a race]
 */
async function updateUserSettings(userId, settings) {
	for (let tries = 0; tries < SETTINGS_SAVE_TRIES; tries++) {
		const user = await retrieveUser(userId, true);
		if (!user.user_data) { await initializeUser(userId); }
		const read = user.user_data?.settings;
		const params = {
			TableName: dbClient.USER_TABLE,
			Key: {
				user_id: { S: userId }
			},
			UpdateExpression: 'SET settings = :settings',
			// Never makes a row without its game lists, and only over the settings read (an unsubscribe link may have saved since)
			ConditionExpression: `attribute_exists(user_id) AND ${read ? "settings = :read" : "attribute_not_exists(settings)"}`,
			ExpressionAttributeValues: {
				':settings': { S: JSON.stringify({ ...storedSettings(read?.S), ...settings }) },
				...(read ? { ':read': read } : {})
			},
			ReturnValues: "ALL_NEW"
		}
		const saved = await dbClient.updateOrConflict(params, "Settings changed");
		if (saved.status == 200) {
			return {
				status: 200,
				user_data: saved.response.Attributes,
				message: `user id: ${userId} settings saved`
			}
		}
	}
	return { status: 500, message: "Settings changed too often" };
}

/**
 * @description A row's stored settings as an object, {} when there are none or they're not a JSON object
 * @param  {[string]} json [the settings attribute's string]
 * @return {[object]} settings
 */
function storedSettings(json) {
	try {
		const settings = JSON.parse(json);
		return settings && typeof settings == "object" && !Array.isArray(settings) ? settings : {};
	} catch { return {}; }
}

/* ---------------------------------------------------------------- */
// Claim username (PUT)
/* ---------------------------------------------------------------- */
/**
 * @description Saves a player's username (the settings page) in one transaction, so it's all or nothing: the username#<name> item is made
 * only if nobody has it, the player's row gets the name, & the name they had before is freed. "joe" -> "Joe" keeps the same item.
 * A player without a row (Delete my data since their last login) gets one from initializeUser first
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @param  {[string]} username [checked by checkUsername in utils/username.js]
 * @return {[object]} response [{ status, username, message }, status 409 when another player has it]
 */
async function claimUsername(userId, username) {
	const claimKey = usernameKey(username);
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		let user = await retrieveUser(userId, true);
		if (!user.user_data) { user = await initializeUser(userId); }
		if (!user.user_data) { return user; }
		const oldUsername = user.user_data.username?.S || null;
		if (oldUsername == username) { return { status: 200, username, message: `user id: ${userId} username unchanged` }; }
		const sameName = oldUsername && usernameKey(oldUsername) == claimKey; // Only the capitals changed, the player already holds it

		let transactItems = [claimNameItem(userId, username, claimKey, sameName), saveNameItem(userId, username, oldUsername)];
		if (oldUsername && !sameName) { transactItems.push(freeNameItem(userId, oldUsername)); }

		try {
			await dbClient.connection.transactWriteItems({ TransactItems: transactItems }); // All or none
			return { status: 200, username, message: `user id: ${userId} username saved` };
		} catch (err) {
			if (err.name != "TransactionCanceledException") { throw err; }
			const reasons = (err.CancellationReasons || []).map((reason) => reason.Code);
			// The claim failed but the row hasn't changed, so someone else holds the name
			if (!sameName && reasons[0] == "ConditionalCheckFailed" && reasons[1] != "ConditionalCheckFailed") {
				return { status: 409, message: "That username is taken" };
			}
		} // Otherwise the row changed since the read: read it again
	}
	return { status: 500, message: `Username save failed after ${dbClient.LIST_SAVE_TRIES} tries` }; // NO PLAYER ID: THE CHESS SERVER PASSES THIS ON TO THE BROWSER
}

/**
 * @description The transaction item that claims the username#<name> item: made only if nobody has it, or, when only the capitals
 * changed, the player's own item updated to the new spelling
 * @param  {[string]} userId [the player claiming it]
 * @param  {[string]} username [as they wrote it]
 * @param  {[string]} claimKey [usernameKey(username)]
 * @param  {[boolean]} sameName [true when they already hold it]
 * @return {[object]} item [a transaction Update or Put]
 */
function claimNameItem(userId, username, claimKey, sameName) {
	if (sameName) {
		return {
			Update: {
				TableName: dbClient.USER_TABLE,
				Key: {
					user_id: { S: claimKey }
				},
				UpdateExpression: 'SET username = :username, search_group = :search_group, search_name = :search_name',
				ConditionExpression: 'owner_id = :owner_id',
				ExpressionAttributeValues: {
					":username": { S: username },
					":owner_id": { S: userId },
					":search_group": searchFields(username).search_group,
					":search_name": searchFields(username).search_name
				}
			}
		};
	}
	return {
		Put: {
			TableName: dbClient.USER_TABLE,
			Item: {
				user_id: { S: claimKey },
				owner_id: { S: userId }, // Who holds it
				username: { S: username }, // As they wrote it
				...searchFields(username) // Findable by searchUsernames
			},
			ConditionExpression: 'attribute_not_exists(user_id)' // Nobody has it
		}
	};
}

/**
 * @description The transaction item that saves the name on the player's row, only if they weren't renamed since the read (two saves at once)
 * @param  {[string]} userId [the player]
 * @param  {[string]} username [the new name]
 * @param  {[string]} oldUsername [the name that was read, null when they had none]
 * @return {[object]} item [a transaction Update]
 */
function saveNameItem(userId, username, oldUsername) {
	const saveName = {
		Update: {
			TableName: dbClient.USER_TABLE,
			Key: {
				user_id: { S: userId }
			},
			UpdateExpression: 'SET username = :username',
			ConditionExpression: oldUsername ? 'username = :old_username' : 'attribute_exists(user_id) AND attribute_not_exists(username)',
			ExpressionAttributeValues: {
				":username": { S: username }
			}
		}
	}
	if (oldUsername) { saveName.Update.ExpressionAttributeValues[":old_username"] = { S: oldUsername }; }
	return saveName;
}

/**
 * @description The transaction item that frees the name a player had before, only while it's still theirs
 * @param  {[string]} userId [the player]
 * @param  {[string]} oldUsername [the name they had]
 * @return {[object]} item [a transaction Delete]
 */
function freeNameItem(userId, oldUsername) {
	return {
		Delete: {
			TableName: dbClient.USER_TABLE,
			Key: {
				user_id: { S: usernameKey(oldUsername) }
			},
			ConditionExpression: 'owner_id = :owner_id',
			ExpressionAttributeValues: {
				":owner_id": { S: userId }
			}
		}
	};
}

/* ---------------------------------------------------------------- */
// Delete user (DELETE)
/* ---------------------------------------------------------------- */
/**
 * @description Deletes a player's user_db row, their game lists, settings & rating (Delete my data, after leaveAllGames), their puzzle attempts, & frees their username.
 * The friend games stay in chess_db: a friend's finished games still show the result, with their name & id replaced (eraseGamesOf in db.erase.js,
 * which deletes their AI games)
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @return {[object]} response [{ status, message }]
 */
async function deleteUser(userId) {
	await deletePuzzleItems(userId); // BEFORE THE ROW: A FAILURE THROWS WITH THE ROW KEPT, SO DELETE MY DATA CAN RUN AGAIN
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		const user = await retrieveUser(userId, true);
		const username = user.user_data?.username?.S;
		try {
			if (!username) {
				const params = {
					TableName: dbClient.USER_TABLE,
					Key: {
						user_id: { S: userId }
					},
					ConditionExpression: 'attribute_not_exists(username)' // No name was saved since the read
				}
				await dbClient.connection.deleteItem(params);
			} else {
				const transactItems = [
					{
						Delete: {
							TableName: dbClient.USER_TABLE,
							Key: { user_id: { S: userId } },
							ConditionExpression: 'username = :username',
							ExpressionAttributeValues: { ":username": { S: username } }
						}
					},
					{
						Delete: { // Frees the name
							TableName: dbClient.USER_TABLE,
							Key: { user_id: { S: usernameKey(username) } },
							ConditionExpression: 'owner_id = :owner_id',
							ExpressionAttributeValues: { ":owner_id": { S: userId } }
						}
					}
				];
				await dbClient.connection.transactWriteItems({ TransactItems: transactItems }); // Both or neither
			}
			return { status: 200, message: `user id: ${userId} deleted` };
		} catch (err) {
			if (err.name != "ConditionalCheckFailedException" && err.name != "TransactionCanceledException") { throw err; }
		} // Renamed since the read: read it again
	}
	return { status: 500, message: `User delete failed after ${dbClient.LIST_SAVE_TRIES} tries: ${userId}` };
}

/**
 * @description Deletes a player's puzzle items, attempts and gauntlet cards (pk u#<user_id> on puzzle_db), a page at a time, one DeleteItem each (the service may not BatchWriteItem), WRITE_GROUP at once (inGroups)
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 */
async function deletePuzzleItems(userId) {
	for await (const page of pages(dbClient.connection, "query", { TableName: dbClient.PUZZLE_TABLE, KeyConditionExpression: "pk = :pk", ExpressionAttributeValues: { ":pk": { S: `u#${userId}` } }, ProjectionExpression: "pk, sk" })) {
		await inGroups(page.Items, (Key) => dbClient.connection.deleteItem({ TableName: dbClient.PUZZLE_TABLE, Key }));
	}
}

module.exports = {
	initializeUser,
	retrieveUser,
	retrieveRatings,
	updateUser,
	changeUserGames,
	startWithClaims,
	movePlayersGame,
	saveLastColor,
	updateUserSettings,
	storedSettings,
	claimUsername,
	deleteUser
};
