/*
 *  db.friends.js  --  data service
 *	Usernames & Friends
 *  Usernames (find one, search by prefix) and friends: the friend lists on each player's row, changed two rows at a time (or one, changeFriendLists)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { usernameKey, searchFields } = require("../utils/username.js");
const { unlinkFriends, blockRef } = require("../utils/friends.js");
const dbClient = require("./db.client.js");
const dbUsers = require("./db.users.js");
const dbWatch = require("./db.watch.js");

const USERNAME_INDEX = "username-search"; // username#<name> items by name in lowercase, matches terraform/modules/dynamodb
const SEARCH_RESULTS = 10; // Names one search shows

/* ---------------------------------------------------------------- */
// Find username (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The player holding a username, ignoring capitals, from its username#<name> item (claimUsername). A friend invite by username
 * @param  {[string]} username [checked by checkUsername in utils/username.js]
 * @return {[object]} response [{ status: 200, player_id, username (as they wrote it), message } | { status: 404, message }]
 */
async function findUsername(username) {
	const response = await dbClient.connection.getItem({
		TableName: dbClient.USER_TABLE,
		Key: {
			user_id: { S: usernameKey(username) }
		},
		ConsistentRead: true // A name picked a moment ago can be invited
	});
	if (!response.Item) { return { status: 404, message: "Username not found" }; }
	return { status: 200, player_id: response.Item.owner_id.S, username: response.Item.username.S, message: "Username found" };
}

/* ---------------------------------------------------------------- */
// Search usernames (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The usernames starting with a prefix, from the username-search index. The index only holds the names, never who owns them.
 * Index reads can lag a moment behind a save
 * @param  {[string]} prefix [in lowercase, from readSearchPrefix in utils/username.js]
 * @return {[object]} response [{ status: 200, usernames (as they wrote them, sorted, at most SEARCH_RESULTS), message }]
 */
async function searchUsernames(prefix) {
	const response = await dbClient.connection.query({
		TableName: dbClient.USER_TABLE,
		IndexName: USERNAME_INDEX,
		KeyConditionExpression: 'search_group = :search_group AND begins_with(search_name, :prefix)',
		ProjectionExpression: 'username',
		ExpressionAttributeValues: {
			":search_group": searchFields(prefix).search_group,
			":prefix": { S: prefix }
		},
		Limit: SEARCH_RESULTS
	});
	return { status: 200, usernames: (response.Items || []).map((item) => item.username.S), message: "Usernames found" };
}

/* ---------------------------------------------------------------- */
// Friends
/* ---------------------------------------------------------------- */
/**
 * @description Changes two players' friend lists together, all or nothing. When either row changed since the read,
 * they're read again & the change made again
 * @param  {[string]} userId [the requester]
 * @param  {[string]} otherId [the other player, never the requester]
 * @param  {[function]} change [(mine, theirs) => edits both { friends, sent, received, blocked }, or answers { status, message } to refuse.
 * It can run more than once]
 * @return {[object]} response [{ status: 200, message } | the refusal | { status: 404 } (a row is gone) | { status: 500 } (lost every try)]
 */
async function changeFriends(userId, otherId, change) {
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		const [user, other] = await Promise.all([dbUsers.retrieveUser(userId, true), dbUsers.retrieveUser(otherId, true)]);
		if (!user.user_data || !other.user_data) { return { status: 404, message: "Player not found" }; }
		const mine = readFriendLists(user.user_data);
		const theirs = readFriendLists(other.user_data);
		const refused = change(mine, theirs);
		if (refused) { return refused; }

		const transactItems = [saveFriendLists(user.user_data, mine), saveFriendLists(other.user_data, theirs)];
		try {
			await dbClient.connection.transactWriteItems({ TransactItems: transactItems }); // Both or neither
			return { status: 200, message: "Friends saved" };
		} catch (err) {
			if (err.name != "TransactionCanceledException") { throw err; }
		} // A row changed since the read: read them again
	}
	return { status: 500, message: `Friends save failed after ${dbClient.LIST_SAVE_TRIES} tries: ${userId}` };
}

/**
 * @description Changes one player's friend lists, like changeFriends: saved only if they haven't changed since the read, else read again
 * @param  {[string]} userId [the row's player]
 * @param  {[function]} change [(lists) => edits { friends, sent, received, blocked }, or answers { status } to stop without saving (a refusal, or nothing to change). It can run more than once]
 * @return {[object]} response [{ status: 200, message } | what change answered | { status: 404 } (the row is gone) | { status: 500 } (lost every try)]
 */
async function changeFriendLists(userId, change) {
	for (let i = 0; i < dbClient.LIST_SAVE_TRIES; i++) {
		const row = (await dbUsers.retrieveUser(userId, true)).user_data;
		if (!row) { return { status: 404, message: "Player not found" }; }
		const lists = readFriendLists(row);
		const refused = change(lists);
		if (refused) { return refused; }
		if ((await dbClient.conditional("updateItem", saveFriendLists(row, lists).Update)) !== null) { return { status: 200, message: "Friends saved" }; }
	} // null: the row changed since the read, read it again
	return { status: 500, message: `Friends save failed after ${dbClient.LIST_SAVE_TRIES} tries: ${userId}` };
}

/**
 * @description A row's friend_lists, a JSON string like its game lists. It's one attribute, so a save can check nothing in it changed.
 * Older rows have none
 * @param  {[object]} userData [user row, undefined = no row]
 * @return {[object]} lists [{ friends, sent, received, blocked }, arrays of player ids. Rows saved before blocks (#111) read blocked: []]
 */
function readFriendLists(userData) {
	return { friends: [], sent: [], received: [], blocked: [], ...(userData?.friend_lists ? JSON.parse(userData.friend_lists.S) : {}) };
}

/**
 * @description Whether either player has blocked the other (#111): no chat, request, invite, challenge link or rematch between them.
 * Both rows are read consistent, so a block made a moment ago counts
 * @param  {[string]} userId [a player]
 * @param  {[string]} otherId [the other player]
 * @return {[boolean]} blocked
 */
async function blockedEither(userId, otherId) {
	const [user, other] = await Promise.all([dbUsers.retrieveUser(userId, true), dbUsers.retrieveUser(otherId, true)]);
	return readFriendLists(user.user_data).blocked.includes(otherId) || readFriendLists(other.user_data).blocked.includes(userId);
}

/**
 * @description The transaction item that saves a row's friend lists, only if they haven't changed since the read & the row is still there
 * @param  {[object]} userData [user row as read]
 * @param  {[object]} lists [the { friends, sent, received } to save]
 * @return {[object]} item [a transaction Update]
 */
function saveFriendLists(userData, lists) {
	const old = userData.friend_lists?.S;
	return {
		Update: {
			TableName: dbClient.USER_TABLE,
			Key: {
				user_id: userData.user_id
			},
			UpdateExpression: 'SET friend_lists = :lists',
			ConditionExpression: old ? 'friend_lists = :old_lists' : 'attribute_exists(user_id) AND attribute_not_exists(friend_lists)',
			ExpressionAttributeValues: {
				":lists": { S: JSON.stringify(lists) },
				...(old ? { ":old_lists": { S: old } } : {})
			}
		}
	};
}

/**
 * @description A player's friends & requests with each one's current username (a rename shows straight away). A row that's gone isn't listed
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @return {[object]} response [{ status: 200, friends, sent, received, blocked, message },
 * each list [{ player_id, username }] sorted by name, ignoring capitals, except blocked (readBlocked: no ids). A friend also has watch_game_id: their open friend game when it can be
 * watched, else null (db.watch.js)]
 */
async function retrieveFriends(userId) {
	const user = await dbUsers.retrieveUser(userId, true); // Consistent: Home reads it right after a save
	const lists = readFriendLists(user.user_data);
	const rows = await batchReadPlayers([...new Set([...lists.friends, ...lists.sent, ...lists.received])]);
	const names = usernames(rows);
	const watchIds = await dbWatch.watchGameIds(lists.friends.filter((id) => rows.has(id)).map((id) => rows.get(id)), userId);
	return {
		status: 200,
		friends: namedPlayers(lists.friends, names).map((friend) => ({ ...friend, watch_game_id: watchIds[friend.player_id] })),
		sent: namedPlayers(lists.sent, names),
		received: namedPlayers(lists.received, names),
		blocked: await readBlocked(userId, lists.blocked),
		message: `Retrieved friends: ${userId}`
	};
}

/**
 * @description The blocked players for the settings page (#536): by username, then the ones without a username as { username: null, ref }
 * (unblocked by ref, utils/friends.js blockRef). Ids whose row is gone (deleted before Delete my data cleared blocked lists) are dropped
 * from the row (dropBlocked), so they free their slot. Its own batch get: the friends' one can already hold 100 keys
 * @param  {[string]} userId [the blocker]
 * @param  {[array]} blockedIds [their blocked list]
 * @return {[array]} blocked [[{ username } sorted by name..., { username: null, ref }...]]
 * @throws when some keys are still unread after BATCH_READ_TRIES (a row left unread must not count as gone)
 */
async function readBlocked(userId, blockedIds) {
	const rows = await readPlayerRows(blockedIds, "user_id, username", "Blocked");
	const gone = blockedIds.filter((id) => !rows.has(id));
	if (gone.length) { await dropBlocked(userId, gone); } // A lost save only leaves them for the next read
	const names = usernames(rows);
	const unnamed = blockedIds.filter((id) => rows.has(id) && !names.has(id)).map((id) => ({ username: null, ref: blockRef(userId, id) }));
	return [...namedPlayers(blockedIds, names).map(({ username }) => ({ username })), ...unnamed];
}

/**
 * @description Takes players off one row's blocked list, saved like changeFriendLists (read again & retried when the row changed): their rows
 * are gone, or are being deleted
 * @param  {[string]} userId [the row's player]
 * @param  {[array]} goneIds [the player ids to take off]
 * @return {[object]} response [changeFriendLists' { status: 200 | 404 (the row is gone) | 500 (lost every try) }, { status: 200 } with nothing
 * saved when none of them is on the list any more]
 */
function dropBlocked(userId, goneIds) {
	return changeFriendLists(userId, (lists) => {
		const kept = lists.blocked.filter((id) => !goneIds.includes(id));
		if (kept.length === lists.blocked.length) { return { status: 200 }; }
		lists.blocked = kept;
	});
}

/**
 * @description The blocked player a settings page ref names (readBlocked), from the requester's own blocked list
 * @param  {[string]} userId [the blocker]
 * @param  {[string]} ref [from the browser, untrusted]
 * @return {[string]} playerId [or undefined when nobody on their list has that ref]
 */
async function findBlocked(userId, ref) {
	return readFriendLists((await dbUsers.retrieveUser(userId, true)).user_data).blocked.find((id) => blockRef(userId, id) === ref);
}

/**
 * @description Reads players' usernames & open games in one batch get (utils/friends.js keeps a row to 100 ids). Keys DynamoDB didn't read are
 * asked for again with backoff, so a friend is never left off the list
 * @param  {[array]} userIds [player ids, no duplicates]
 * @return {[object]} rows [Map: player id -> { user_id, username, open_games } as DynamoDB returns it, players with a row & a username]
 * @throws when some keys are still unread after BATCH_READ_TRIES (the route answers 500, the chess server 503)
 */
async function batchReadPlayers(userIds) {
	return new Map([...await readPlayerRows(userIds, "user_id, username, open_games", "Friend")].filter(([, row]) => row.username));
}

/**
 * @description Reads players' rows in one batch get, asking again with backoff for the keys DynamoDB didn't read
 * @param  {[array]} userIds [player ids, no duplicates]
 * @param  {[string]} fields [the ProjectionExpression, with user_id]
 * @param  {[string]} whose [whose names they are, "Friend" or "Blocked", the first word of what it throws]
 * @return {[object]} rows [Map: player id -> the row as DynamoDB returns it, every player with a row, named or not]
 * @throws when some keys are still unread after BATCH_READ_TRIES (a row left unread must not count as gone)
 */
async function readPlayerRows(userIds, fields, whose) {
	const { items, unread } = await dbClient.readKeys(dbClient.USER_TABLE, userIds.map((userId) => ({ user_id: { S: userId } })), { ProjectionExpression: fields });
	if (unread) { throw new Error(`${whose} names throttled: ${unread} unread after ${dbClient.BATCH_READ_TRIES} tries`); }
	return new Map(items.map((item) => [item.user_id.S, item]));
}

/**
 * @description The usernames of the rows that have one
 * @param  {[object]} rows [Map: player id -> row (readPlayerRows)]
 * @return {[object]} names [Map: player id -> username]
 */
function usernames(rows) {
	return new Map([...rows].filter(([, row]) => row.username).map(([id, row]) => [id, row.username.S]));
}

/**
 * @description Players with their usernames, sorted by name ignoring capitals. A player without a name (their row is gone) is left out
 * @param  {[array]} playerIds [player ids]
 * @param  {[object]} names [Map: player id -> username]
 * @return {[array]} players [{ player_id, username }]
 */
function namedPlayers(playerIds, names) {
	const players = playerIds.filter((id) => names.has(id)).map((id) => ({ player_id: id, username: names.get(id) }));
	return players.sort((a, b) => a.username.toLowerCase().localeCompare(b.username.toLowerCase()));
}

/**
 * @description Takes a player off everyone's friend lists & requests (Delete my data), so they don't come back as a friend when they next sign in
 * @param  {[string]} userId [auth0 user id without "auth0|"]
 * @return {[object]} response [{ status: 200, friend_ids (who to tell) } |
 * { status: 500, message } (a save lost every try: try again, nothing's deleted)]
 */
async function leaveFriends(userId) {
	const lists = readFriendLists((await dbUsers.retrieveUser(userId, true)).user_data);
	const friendIds = [...new Set([...lists.friends, ...lists.sent, ...lists.received])];
	for (const friendId of friendIds) {
		const response = await changeFriends(userId, friendId, (mine, theirs) => unlinkFriends(mine, theirs, userId, friendId));
		if (response.status == 500) { return response; } // A 404 means their row is gone too, nothing to take them off
	}
	return { status: 200, friend_ids: friendIds };
}

module.exports = {
	findUsername,
	searchUsernames,
	changeFriends,
	changeFriendLists,
	dropBlocked,
	readFriendLists,
	blockedEither,
	retrieveFriends,
	findBlocked,
	leaveFriends,
	batchReadPlayers
};
