/*
 *  db.gauntlets.js  --  data service
 *	Puzzle Gauntlets
 *  A signed in player's running gauntlet (user_db gauntlet_open, a JSON string changed only by compare-and-swap) and their
 *  finished ones, result cards on puzzle_db (u#<user_id> / g#<completedAt ms>#<gauntlet id>), kept 21 days unless saved.
 *  Reads and writes only: the rules are in utils/gauntlets.js, the answers in controllers/gauntletController.js
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomBytes } = require("node:crypto");
const dbClient = require("./db.client.js");
const { retrieveUser } = require("./db.users.js");
const { candidates, retrievePuzzle } = require("./db.puzzles.js");
const { rangeBands, pickKey, pickKeyAfter, shuffle, FIRST_KEY } = require("../utils/puzzleData.js");
const { cardOf } = require("../utils/gauntlets.js");

/* ---------------------------------------------------------------- */
// Picking
/* ---------------------------------------------------------------- */
/**
 * @description n puzzle ids of a range the player never met in a gauntlet, spread over its bands, every one readable
 * @param  {[number]} min [one of RANGE_MINS]
 * @param  {[string]} theme [one of THEMES | null]
 * @param  {[string]} userId
 * @param  {[number]} n [the run's length]
 * @return {[object]} picked [{ ids (shuffled), first (the puzzle of ids[0]) } | null when there are fewer than n]
 */
async function pickIds(min, theme, userId, n) {
	const bands = shuffle(rangeBands(min)).map((band) => ({ band, from: randomBytes(4).toString("hex"), at: null, wrapped: false, done: false, ids: [] }));
	bands.forEach((band) => { band.at = band.from; });
	const found = () => bands.reduce((sum, band) => sum + band.ids.length, 0);
	while (found() < n && bands.some((band) => !band.done)) {
		for (const band of bands.filter((band) => !band.done)) { band.ids.push(...await unseen(await nextPage(band, theme), userId)); }
	}
	const ids = [];
	for (let i = 0; ids.length < n && bands.some((band) => i < band.ids.length); i++) { // ONE FROM EACH BAND IN TURN, SO THE RUN SPANS THE RANGE
		ids.push(...bands.map((band) => band.ids[i]).filter(Boolean));
	}
	const puzzles = (await Promise.all(ids.map(retrievePuzzle))).filter(Boolean); // A DAMAGED PUZZLE IS LEFT OUT
	if (puzzles.length < n) { return null; }
	const picked = shuffle(puzzles.slice(0, n));
	return { ids: picked.map((puzzle) => puzzle.id), first: picked[0] };
}

/**
 * @description A band's next page of ids: from its random key to the end, then from the start back to that key
 */
async function nextPage(band, theme) {
	let ids = await candidates(band.band, theme, band.at);
	if (band.wrapped) { ids = ids.filter((id) => pickKey(id) < band.from); }
	if (ids.length) {
		band.at = pickKeyAfter(ids[ids.length - 1]);
		// WHILE AN IMPORT RUNS, A PUZZLE CAN SIT UNDER ITS OLD 8 HEX KEY AND ITS NEW ONE, SIDE BY SIDE (#607)
		// shortcut: only the first import after #607 leaves both keys, drop the Set with importPuzzles.js writeRequests' deletes
		return [...new Set(ids)];
	}
	if (band.wrapped || band.from == FIRST_KEY) { band.done = true; return []; }
	band.wrapped = true;
	band.at = FIRST_KEY;
	return nextPage(band, theme);
}

/**
 * @description The ids the player has no gauntlet attempt (a#<id>) for, in one batch get. A key DynamoDB left unread counts as seen
 */
async function unseen(ids, userId) {
	if (!ids.length) { return ids; }
	const { Responses, UnprocessedKeys } = await dbClient.connection.batchGetItem({
		RequestItems: { [dbClient.PUZZLE_TABLE]: { Keys: ids.map((id) => ({ pk: { S: `u#${userId}` }, sk: { S: `a#${id}` } })), ProjectionExpression: "sk" } }
	});
	// AN UNREAD KEY (THROTTLED) COUNTS AS SEEN: SKIPPING A PUZZLE IS HARMLESS, SERVING ONE AGAIN IS NOT
	const seen = new Set([...(Responses?.[dbClient.PUZZLE_TABLE] || []), ...(UnprocessedKeys?.[dbClient.PUZZLE_TABLE]?.Keys || [])].map((item) => item.sk.S.slice(2)));
	return ids.filter((id) => !seen.has(id));
}

/* ---------------------------------------------------------------- */
// Open Gauntlet
/* ---------------------------------------------------------------- */
/**
 * @description Reserves a new gauntlet's puzzles (an a# attempt each) together with gauntlet_open, all or nothing
 * @param  {[string]} userId
 * @param  {[object]} gauntlet [the new gauntlet, its ids from pickIds]
 * @return {[boolean]} started [false when the row has a gauntlet open or is gone (a parallel start won, or the row was deleted)]
 */
async function startRun(userId, gauntlet) {
	const at = { N: `${Date.now()}` };
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [
			{ Update: {
				TableName: dbClient.USER_TABLE,
				Key: { user_id: { S: userId } },
				UpdateExpression: "SET gauntlet_open = :open",
				ConditionExpression: "attribute_exists(user_id) AND attribute_not_exists(gauntlet_open)",
				ExpressionAttributeValues: { ":open": { S: JSON.stringify(gauntlet) } }
			} },
			...gauntlet.ids.map((id) => ({ Put: { TableName: dbClient.PUZZLE_TABLE, Item: { pk: { S: `u#${userId}` }, sk: { S: `a#${id}` }, at } } }))
		] });
	} catch (err) {
		if (rowConditionFailed(err)) { return false; }
		throw err;
	}
	return true;
}

/**
 * @description The stored open gauntlet
 * @return {[object]} open [{ json (as stored, for the swap's condition), gauntlet } | null]
 */
async function readOpen(userId) {
	const json = (await retrieveUser(userId, true)).user_data?.gauntlet_open?.S;
	return json ? { json, gauntlet: JSON.parse(json) } : null;
}

// EVERY CHANGE ONLY GOES THROUGH OVER THE STATE IT READ, SO TWO RACING ONES CAN'T BOTH COUNT
// THE WRITES BELOW PASS updateOrConflict NO CONFLICT MESSAGE: THE CONTROLLER ANSWERS FROM THE STATUS ALONE, WITH ITS OWN COPY
function swapOpen(userId, before, after) {
	return dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: userId } },
		UpdateExpression: "SET gauntlet_open = :after",
		ConditionExpression: "gauntlet_open = :before",
		ExpressionAttributeValues: { ":after": { S: JSON.stringify(after) }, ":before": { S: before } }
	});
}

/**
 * @description Writes the card and clears gauntlet_open in one transaction, under the same compare-and-swap
 * @param  {[string]} before [gauntlet_open as read]
 * @param  {[object]} item [the card's puzzle_db item]
 * @return {[boolean]} finished [false when the gauntlet changed since it was read]
 */
async function finishRun(userId, before, item) {
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [
			{ Update: {
				TableName: dbClient.USER_TABLE,
				Key: { user_id: { S: userId } },
				UpdateExpression: "REMOVE gauntlet_open",
				ConditionExpression: "gauntlet_open = :before",
				ExpressionAttributeValues: { ":before": { S: before } }
			} },
			{ Put: { TableName: dbClient.PUZZLE_TABLE, Item: item } }
		] });
	} catch (err) {
		if (rowConditionFailed(err)) { return false; }
		throw err;
	}
	return true;
}

// THE ROW IS THE TRANSACTION'S FIRST ITEM: ONLY ITS FAILED CONDITION IS A LOST RACE, A THROTTLED OR CONFLICTING CANCEL IS AN ERROR
function rowConditionFailed(err) {
	return err.name == "TransactionCanceledException" && err.CancellationReasons?.[0]?.Code == "ConditionalCheckFailed";
}

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */

// shortcut: one page (1 MB) of cards, page with LastEvaluatedKey when a player keeps thousands
function queryCards(userId) {
	return dbClient.connection.query({
		TableName: dbClient.PUZZLE_TABLE,
		KeyConditionExpression: "pk = :pk AND begins_with(sk, :g)",
		ExpressionAttributeValues: { ":pk": { S: `u#${userId}` }, ":g": { S: "g#" } },
		ScanIndexForward: false
	});
}

function readCard(Key) {
	return dbClient.connection.getItem({ TableName: dbClient.PUZZLE_TABLE, Key, ConsistentRead: true });
}

/**
 * @description Saves a card (no expiry) or unsaves it (expires 21 days after it was completed)
 * @param  {[boolean]} keep [true saves, false unsaves]
 * @param  {[number]} expires [expires_at, used only when unsaving]
 * @return {[object]} saved [updateOrConflict's, 409 when the card was deleted]
 */
function markSaved(Key, keep, expires) {
	return dbClient.updateOrConflict({
		TableName: dbClient.PUZZLE_TABLE,
		Key,
		UpdateExpression: keep ? "SET saved = :saved REMOVE expires_at" : "SET saved = :saved, expires_at = :expires",
		ConditionExpression: "attribute_exists(pk)",
		ExpressionAttributeValues: { ":saved": { BOOL: keep }, ...(keep ? {} : { ":expires": { N: `${expires}` } }) }
	});
}

function feature(userId, sk) {
	return dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: userId } },
		UpdateExpression: "SET gauntlet_featured = :sk",
		ConditionExpression: "attribute_exists(user_id)",
		ExpressionAttributeValues: { ":sk": sk }
	});
}

// REMOVES gauntlet_featured, WHEN sk IS GIVEN ONLY WHILE IT'S THAT CARD. NEVER MAKES A ROW
function unfeature(userId, sk) {
	return dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: userId } },
		UpdateExpression: "REMOVE gauntlet_featured",
		ConditionExpression: sk ? "gauntlet_featured = :sk" : "attribute_exists(user_id)",
		...(sk ? { ExpressionAttributeValues: { ":sk": { S: sk } } } : {})
	});
}

/**
 * @description The card a player features on their profile, for db.profiles.js
 * @param  {[string]} userId
 * @param  {[object]} userRow [their user_db row, as read]
 * @return {[object]} card [| null when none is featured or it's gone, expired or damaged]
 */
async function featuredCard(userId, userRow) {
	const sk = userRow?.gauntlet_featured?.S;
	if (!sk) { return null; }
	const { Item } = await dbClient.connection.getItem({ TableName: dbClient.PUZZLE_TABLE, Key: { pk: { S: `u#${userId}` }, sk: { S: sk } } });
	return Item ? cardOf(Item) : null;
}


module.exports = { pickIds, startRun, readOpen, swapOpen, finishRun, queryCards, readCard, markSaved, feature, unfeature, featuredCard };
