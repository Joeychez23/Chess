/*
 *  db.gauntlets.js  --  data service
 *	Puzzle Gauntlets
 *  A signed in player's running gauntlet (user_db gauntlet_open, a JSON string changed only by compare-and-swap) and their
 *  finished ones, result cards on puzzle_db (u#<user_id> / g#<completedAt ms>#<gauntlet id>), kept 21 days unless saved
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomBytes } = require("node:crypto");
const dbClient = require("./db.client.js");
const { retrieveUser } = require("./db.users.js");
const { candidates, retrievePuzzle } = require("./db.puzzles.js");
const { rangeBands, pickKey } = require("../utils/puzzleData.js");

const KEEP = 21 * 86400; // AN UNSAVED CARD'S LIFE, SECONDS
const FIRST_KEY = "00000000";
const CARD_ID = /^(\d{13})-([0-9a-f]{8})$/;
const NO_GAUNTLET = { status: 404, message: "No open gauntlet" };
const DECIDED = { status: 409, message: "Box decided" };
const NOT_FOUND = { status: 404, message: "Gauntlet not found" };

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
		band.at = `${pickKey(ids[ids.length - 1])}0`; // THE SMALLEST KEY AFTER THE LAST ONE READ
		return ids;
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

function shuffle(list) {
	const copy = [...list];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = randomBytes(4).readUInt32BE() % (i + 1);
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/* ---------------------------------------------------------------- */
// Open Gauntlet
/* ---------------------------------------------------------------- */
/**
 * @description Starts a gauntlet: every puzzle of the run is reserved (an a# attempt each) together with gauntlet_open, all or nothing
 * @param  {[object]} player [req.player, signed in]
 * @param  {[object]} settings [{ min, max, theme (null = any), length }, checked by the caller]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 409 "A gauntlet is already open" | 404]
 */
async function startGauntlet(player, { min, max, theme, length }) {
	const row = (await retrieveUser(player.id, true)).user_data;
	if (!row) { return NO_GAUNTLET; }
	if (row.gauntlet_open) { return opened(); }
	const picked = await pickIds(min, theme, player.id, length);
	if (!picked) { return { status: 404, message: "Not enough new puzzles for this range and theme. Try another." } }
	const gauntlet = { id: randomBytes(4).toString("hex"), min, max, theme, length, index: 0, ids: picked.ids, boxes: [], startedAt: Date.now() };
	const at = { N: `${Date.now()}` };
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [
			{ Update: {
				TableName: dbClient.USER_TABLE,
				Key: { user_id: { S: player.id } },
				UpdateExpression: "SET gauntlet_open = :open",
				ConditionExpression: "attribute_exists(user_id) AND attribute_not_exists(gauntlet_open)",
				ExpressionAttributeValues: { ":open": { S: JSON.stringify(gauntlet) } }
			} },
			...picked.ids.map((id) => ({ Put: { TableName: dbClient.PUZZLE_TABLE, Item: { pk: { S: `u#${player.id}` }, sk: { S: `a#${id}` }, at } } }))
		] });
	} catch (err) {
		if (rowConditionFailed(err)) { return opened(); } // A PARALLEL START WON, OR THE ROW WAS DELETED
		throw err;
	}
	return { status: 200, gauntlet: publicGauntlet(gauntlet), puzzle: picked.first };
}

function opened() {
	return { status: 409, message: "A gauntlet is already open" };
}

/**
 * @description The open gauntlet and the puzzle of its current box
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 404 "No open gauntlet"]
 */
async function openGauntlet(player) {
	const open = await readOpen(player);
	if (!open) { return NO_GAUNTLET; }
	return { status: 200, gauntlet: publicGauntlet(open.gauntlet), puzzle: await retrievePuzzle(open.gauntlet.ids[open.gauntlet.index]) };
}

/**
 * @description Records the current box's result. Only the first result counts: red never turns green
 * @param  {[number]} index [the current box, checked by the caller]
 * @param  {[string]} result ["solved" | "missed", checked by the caller]
 * @return {[object]} response [{ status: 200, gauntlet } | 409 "Box decided" | 404]
 */
async function decideBox(player, index, result) {
	const open = await readOpen(player);
	if (!open) { return NO_GAUNTLET; }
	const { gauntlet } = open;
	if (index !== gauntlet.index || gauntlet.boxes.length > gauntlet.index) { return DECIDED; }
	const after = { ...gauntlet, boxes: [...gauntlet.boxes, result] };
	const saved = await swap(player, open.json, after);
	return saved.status == 200 ? { status: 200, gauntlet: publicGauntlet(after) } : DECIDED;
}

/**
 * @description Moves on from a decided box: the next puzzle, or after the last box the card
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | { status: 200, card } | 409 "Box not decided" | 404]
 */
async function nextBox(player) {
	const open = await readOpen(player);
	if (!open) { return NO_GAUNTLET; }
	const { gauntlet } = open;
	if (gauntlet.boxes.length <= gauntlet.index) { return { status: 409, message: "Box not decided" }; }
	if (gauntlet.index + 1 >= gauntlet.length) { return finish(player, open, gauntlet.boxes); }
	const after = { ...gauntlet, index: gauntlet.index + 1 };
	const saved = await swap(player, open.json, after);
	if (saved.status != 200) { return DECIDED; }
	return { status: 200, gauntlet: publicGauntlet(after), puzzle: await retrievePuzzle(after.ids[after.index]) };
}

/**
 * @description Ends the open gauntlet, every box without a result forfeited
 * @return {[object]} response [{ status: 200, card } | 404]
 */
async function forfeitGauntlet(player) {
	const open = await readOpen(player);
	if (!open) { return NO_GAUNTLET; }
	const { boxes, length } = open.gauntlet;
	return finish(player, open, [...boxes, ...Array(length - boxes.length).fill("forfeited")]);
}

/**
 * @description The stored open gauntlet
 * @return {[object]} open [{ json (as stored, for the swap's condition), gauntlet } | null]
 */
async function readOpen(player) {
	const json = (await retrieveUser(player.id, true)).user_data?.gauntlet_open?.S;
	return json ? { json, gauntlet: JSON.parse(json) } : null;
}

// EVERY CHANGE ONLY GOES THROUGH OVER THE STATE IT READ, SO TWO RACING ONES CAN'T BOTH COUNT
function swap(player, before, after) {
	return dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: player.id } },
		UpdateExpression: "SET gauntlet_open = :after",
		ConditionExpression: "gauntlet_open = :before",
		ExpressionAttributeValues: { ":after": { S: JSON.stringify(after) }, ":before": { S: before } }
	}, DECIDED.message);
}

/**
 * @description Writes the card and clears gauntlet_open in one transaction, under the same compare-and-swap
 * @return {[object]} response [{ status: 200, card } | 409 "Box decided" when the gauntlet changed since it was read]
 */
async function finish(player, open, results) {
	const { gauntlet } = open;
	const completedAt = Date.now();
	const solved = results.filter((result) => result == "solved").length;
	const item = {
		pk: { S: `u#${player.id}` }, sk: { S: `g#${completedAt}#${gauntlet.id}` }, min: { N: `${gauntlet.min}` }, max: { N: `${gauntlet.max}` },
		...(gauntlet.theme ? { theme: { S: gauntlet.theme } } : {}), length: { N: `${gauntlet.length}` },
		boxes: { S: JSON.stringify(gauntlet.ids.map((id, i) => ({ id, result: results[i] }))) }, accuracy: { N: `${Math.round(100 * solved / gauntlet.length)}` },
		completedAt: { N: `${completedAt}` }, saved: { BOOL: false }, expires_at: { N: `${expiresAt(completedAt)}` }
	};
	try {
		await dbClient.connection.transactWriteItems({ TransactItems: [
			{ Update: {
				TableName: dbClient.USER_TABLE,
				Key: { user_id: { S: player.id } },
				UpdateExpression: "REMOVE gauntlet_open",
				ConditionExpression: "gauntlet_open = :before",
				ExpressionAttributeValues: { ":before": { S: open.json } }
			} },
			{ Put: { TableName: dbClient.PUZZLE_TABLE, Item: item } }
		] });
	} catch (err) {
		if (rowConditionFailed(err)) { return DECIDED; }
		throw err;
	}
	return { status: 200, card: cardOf(item) };
}

// THE ROW IS THE TRANSACTION'S FIRST ITEM: ONLY ITS FAILED CONDITION IS A LOST RACE, A THROTTLED OR CONFLICTING CANCEL IS AN ERROR
function rowConditionFailed(err) {
	return err.name == "TransactionCanceledException" && err.CancellationReasons?.[0]?.Code == "ConditionalCheckFailed";
}

function publicGauntlet({ ids, ...gauntlet }) { // THE PUZZLE IDS NEVER LEAVE THE DATA SERVICE
	return { ...gauntlet, decided: gauntlet.boxes.length > gauntlet.index };
}

function expiresAt(completedAt) {
	return Math.floor(completedAt / 1000) + KEEP;
}

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */
/**
 * @description A stored card as the browser gets it
 * @param  {[object]} item [puzzle_db item]
 * @return {[object]} card [{ id, min, max, theme, length, boxes, accuracy, completedAt, saved } | null when it's expired (TTL lags) or damaged]
 */
function cardOf(item) {
	try {
		const saved = item.saved?.BOOL === true;
		if (!saved && !(Number(item.expires_at?.N) > Date.now() / 1000)) { return null; }
		const boxes = JSON.parse(item.boxes.S).map((box) => box.result);
		const [, completedAt, id] = item.sk.S.split("#");
		return { id: `${completedAt}-${id}`, min: Number(item.min.N), max: Number(item.max.N), theme: item.theme?.S || null, length: Number(item.length.N), boxes, accuracy: Number(item.accuracy.N), completedAt: Number(item.completedAt.N), saved };
	} catch {
		return null; // A DAMAGED CARD IS NO CARD, NEVER A 500
	}
}

function cardKey(userId, id) {
	const [, completedAt, hex] = id.match(CARD_ID);
	return { pk: { S: `u#${userId}` }, sk: { S: `g#${completedAt}#${hex}` } };
}

function idOf(sk) {
	return sk ? sk.slice(2).replace("#", "-") : null;
}

/**
 * @description The player's cards, newest first, and their featured card's id
 * @return {[object]} response [{ status: 200, cards, featured (id | null) }]
 */
async function listCards(player) {
	const row = (await retrieveUser(player.id, true)).user_data;
	// shortcut: one page (1 MB) of cards, page with LastEvaluatedKey when a player keeps thousands
	const { Items } = await dbClient.connection.query({
		TableName: dbClient.PUZZLE_TABLE,
		KeyConditionExpression: "pk = :pk AND begins_with(sk, :g)",
		ExpressionAttributeValues: { ":pk": { S: `u#${player.id}` }, ":g": { S: "g#" } },
		ScanIndexForward: false
	});
	const cards = Items.map(cardOf).filter(Boolean);
	const featured = idOf(row?.gauntlet_featured?.S);
	return { status: 200, cards, featured: cards.some((card) => card.id == featured) ? featured : null };
}

/**
 * @description Saves, unsaves or features one of the player's cards. Featuring saves it; unsaving the featured one unfeatures it
 * @param  {[string]} id [a card id, checked by the caller]
 * @param  {[string]} action ["save" | "unsave" | "feature"]
 * @return {[object]} response [{ status: 200, card, featured } | 404 "Gauntlet not found"]
 */
async function changeCard(player, id, action) {
	const Key = cardKey(player.id, id);
	const { Item } = await dbClient.connection.getItem({ TableName: dbClient.PUZZLE_TABLE, Key, ConsistentRead: true });
	const card = Item && cardOf(Item);
	if (!card) { return NOT_FOUND; }
	const row = (await retrieveUser(player.id, true)).user_data;
	let featured = row?.gauntlet_featured?.S;
	if (action == "unsave" && featured == Key.sk.S) {
		await dbClient.updateOrConflict(unfeature(player, Key.sk.S), "Not featured"); // ONLY WHILE IT'S STILL THIS CARD
		featured = null;
	}
	const keep = action != "unsave";
	const saved = await dbClient.updateOrConflict({
		TableName: dbClient.PUZZLE_TABLE,
		Key,
		UpdateExpression: keep ? "SET saved = :saved REMOVE expires_at" : "SET saved = :saved, expires_at = :expires",
		ConditionExpression: "attribute_exists(pk)",
		ExpressionAttributeValues: { ":saved": { BOOL: keep }, ...(keep ? {} : { ":expires": { N: `${expiresAt(card.completedAt)}` } }) }
	}, NOT_FOUND.message);
	if (saved.status != 200) { return NOT_FOUND; } // EXPIRED & DELETED SINCE IT WAS READ
	if (action == "feature") {
		await dbClient.updateOrConflict({
			TableName: dbClient.USER_TABLE,
			Key: { user_id: { S: player.id } },
			UpdateExpression: "SET gauntlet_featured = :sk",
			ConditionExpression: "attribute_exists(user_id)",
			ExpressionAttributeValues: { ":sk": Key.sk }
		}, "No row");
		featured = Key.sk.S;
	}
	return { status: 200, card: { ...card, saved: keep }, featured: idOf(featured) };
}

/**
 * @description Takes the featured card off the profile, it stays saved
 * @return {[object]} response [{ status: 200, featured: null }]
 */
async function unfeatureCard(player) {
	await dbClient.updateOrConflict(unfeature(player), "No row");
	return { status: 200, featured: null };
}

// REMOVES gauntlet_featured, WHEN sk IS GIVEN ONLY WHILE IT'S THAT CARD. NEVER MAKES A ROW
function unfeature(player, sk) {
	return {
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: player.id } },
		UpdateExpression: "REMOVE gauntlet_featured",
		ConditionExpression: sk ? "gauntlet_featured = :sk" : "attribute_exists(user_id)",
		...(sk ? { ExpressionAttributeValues: { ":sk": { S: sk } } } : {})
	};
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


module.exports = { startGauntlet, openGauntlet, decideBox, nextBox, forfeitGauntlet, listCards, changeCard, unfeatureCard, featuredCard, CARD_ID };
