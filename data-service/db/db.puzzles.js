/*
 *  db.puzzles.js  --  data service
 *	Chess Move Engine
 *  Puzzles on puzzle_db: picking a player's next one near their puzzle rating, reading one, and saving a result as a Glicko-2 change on their user_db row
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomBytes } = require("node:crypto");
const dbClient = require("./db.client.js");
const { retrieveUser } = require("./db.users.js");
const { ratePuzzle, readPuzzleRating, START } = require("../utils/glicko2.js");
const { bandOf, bandKey, MIN_BAND, MAX_BAND } = require("../utils/puzzleData.js");

const NEAR = [0, 50, -50, 100, -100, 150, -150, 200, -200]; // BANDS TRIED, NEAREST FIRST, NEVER MORE THAN 200 POINTS AWAY
const PICK_LIMIT = 10; // CANDIDATES READ PER BAND, SO A FEW ATTEMPTED ONES DON'T EMPTY IT
const FIRST_KEY = "00000000";

/* ---------------------------------------------------------------- */
// Read
/* ---------------------------------------------------------------- */
/**
 * @description A puzzle by id
 * @param  {[string]} id [puzzle id, checked by the caller]
 * @return {[object]} puzzle [{ id, fen, moves: [uci], rating, rd, themes: [..], url } | null when there's none or it's damaged]
 */
async function retrievePuzzle(id) {
	const { Item } = await dbClient.connection.getItem({ TableName: dbClient.PUZZLE_TABLE, Key: { pk: { S: `p#${id}` }, sk: { S: "p" } } });
	if (!Item) { return null; }
	// A DAMAGED ITEM COUNTS AS GONE, SO AN OPEN ONE IS REPLACED INSTEAD OF FAILING EVERY next
	if (!["fen", "moves", "url"].every((field) => typeof Item[field]?.S == "string") || !["rating", "rd"].every((field) => Number.isFinite(Number(Item[field]?.N)))) { return null; }
	return {
		id, fen: Item.fen.S, moves: Item.moves.S.split(" "), rating: Number(Item.rating.N), rd: Number(Item.rd.N),
		themes: Item.themes ? Item.themes.S.split(" ") : [], url: Item.url.S
	};
}

/* ---------------------------------------------------------------- */
// Next
/* ---------------------------------------------------------------- */
/**
 * @description The puzzle a player plays next. A signed in player keeps their open puzzle until it has a result; otherwise one is picked
 * near their puzzle rating, saved as attempted & as their open puzzle. Nobody signed in gets one near 1500 and nothing is saved
 * @param  {[object]} player [req.player when signed in, null for a guest or nobody]
 * @param  {[string]} theme [optional, one of THEMES, checked by the caller]
 * @return {[object]} response [{ status: 200, puzzle, rated, puzzle_rating: { rating, rd, vol, attempts } | null } | { status: 404, message }, also when the row is gone]
 */
async function nextPuzzle(player, theme) {
	if (!player) {
		const puzzle = await pickPuzzle(START.rating, theme, null);
		return puzzle ? { status: 200, puzzle, rated: false, puzzle_rating: null } : notFound();
	}
	const row = (await retrieveUser(player.id, true)).user_data;
	if (!row) { return notFound(); } // DELETED THEIR DATA: A PICK NEVER MAKES A ROW
	const rating = readPuzzleRating(row);
	const open = row.puzzle_open && await retrievePuzzle(row.puzzle_open.S);
	if (open) { return { status: 200, puzzle: open, rated: true, puzzle_rating: rating }; }

	const puzzle = await pickPuzzle(rating.rating, theme, player.id);
	if (!puzzle) { return notFound(); }
	const attemptKey = { pk: { S: `u#${player.id}` }, sk: { S: puzzle.id } };
	// ATTEMPT FIRST: ONE SAVED WITHOUT puzzle_open ONLY HIDES A PUZZLE, AN OPEN PUZZLE WITHOUT ITS ATTEMPT COULD BE PICKED AGAIN
	await dbClient.connection.putItem({ TableName: dbClient.PUZZLE_TABLE, Item: { ...attemptKey, at: { N: `${Date.now()}` } } });
	const stale = row.puzzle_open?.S; // ITS PUZZLE IS GONE OR DAMAGED: REPLACED
	const saved = await dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: player.id } },
		UpdateExpression: "SET puzzle_open = :id",
		ConditionExpression: `attribute_exists(user_id) AND ${stale ? "puzzle_open = :stale" : "attribute_not_exists(puzzle_open)"}`,
		ExpressionAttributeValues: { ":id": { S: puzzle.id }, ...(stale ? { ":stale": { S: stale } } : {}) }
	}, "Picked already");
	if (saved.status == 200) { return { status: 200, puzzle, rated: true, puzzle_rating: rating }; }

	// A PARALLEL next SAVED ITS PICK FIRST, OR THE ROW WAS DELETED: ANSWER WITH WHAT'S SAVED. THIS ATTEMPT STAYS: IT ONLY HIDES ONE PUZZLE,
	// AND TAKING IT BACK COULD TAKE THE WINNER'S WHEN BOTH PICKED THE SAME PUZZLE (IT WOULD THEN BE SERVED & RATED AGAIN)
	const now = (await retrieveUser(player.id, true)).user_data;
	if (!now) { await dbClient.connection.deleteItem({ TableName: dbClient.PUZZLE_TABLE, Key: attemptKey }); } // DELETED THEIR DATA: NOTHING OF THEIRS STAYS
	const winner = now?.puzzle_open && await retrievePuzzle(now.puzzle_open.S);
	return winner ? { status: 200, puzzle: winner, rated: true, puzzle_rating: readPuzzleRating(now) } : notFound();
}

function notFound() {
	return { status: 404, message: "No puzzles found" };
}

/**
 * @description The first puzzle found in the bands nearest a rating, skipping the ones the player attempted
 * @param  {[number]} rating [the player's puzzle rating, or 1500]
 * @param  {[string]} theme [optional]
 * @param  {[string]} userId [the signed in player's id, null = nothing is skipped]
 * @return {[object]} puzzle [from retrievePuzzle | null]
 */
async function pickPuzzle(rating, theme, userId) {
	const band = bandOf(rating);
	for (const offset of NEAR) {
		if (band + offset < MIN_BAND || band + offset > MAX_BAND) { continue; }
		const from = randomBytes(4).toString("hex");
		let ids = await unattempted(await candidates(band + offset, theme, from), userId);
		// shortcut: a band whose 10 candidates from the start are all attempted is passed over though it may hold more, page with ExclusiveStartKey when players run out of puzzles in their band
		if (!ids.length) { ids = await unattempted(await candidates(band + offset, theme, FIRST_KEY), userId); } // WRAP AROUND TO THE BAND'S START
		for (const id of ids) {
			const puzzle = await retrievePuzzle(id);
			if (puzzle) { return puzzle; }
		}
	}
	return null;
}

/**
 * @description Up to PICK_LIMIT puzzle ids of a band from a random sort key on
 * @return {[array]} ids
 */
async function candidates(band, theme, from) {
	const { Items } = await dbClient.connection.query({
		TableName: dbClient.PUZZLE_TABLE,
		KeyConditionExpression: "pk = :pk AND sk >= :sk",
		ExpressionAttributeValues: { ":pk": { S: bandKey(band, theme) }, ":sk": { S: from } },
		Limit: PICK_LIMIT
	});
	return Items.map((item) => item.id.S);
}

/**
 * @description The ids the player has no attempt item for, in one batch get. A key DynamoDB left unread counts as attempted
 * @return {[array]} ids
 */
async function unattempted(ids, userId) {
	if (!userId || !ids.length) { return ids; }
	const { Responses, UnprocessedKeys } = await dbClient.connection.batchGetItem({
		RequestItems: { [dbClient.PUZZLE_TABLE]: { Keys: ids.map((id) => ({ pk: { S: `u#${userId}` }, sk: { S: id } })), ProjectionExpression: "sk" } }
	});
	// AN UNREAD KEY (THROTTLED) COUNTS AS ATTEMPTED: SKIPPING A PUZZLE IS HARMLESS, SERVING ONE AGAIN IS NOT
	const seen = new Set([...(Responses?.[dbClient.PUZZLE_TABLE] || []), ...(UnprocessedKeys?.[dbClient.PUZZLE_TABLE]?.Keys || [])].map((item) => item.sk.S));
	return ids.filter((id) => !seen.has(id));
}

/* ---------------------------------------------------------------- */
// Result
/* ---------------------------------------------------------------- */
/**
 * @description Rates the player's open puzzle once. Only their open puzzle counts, and the save only goes through while it's still open,
 * so a repeated or racing result is not counted
 * @param  {[object]} player [req.player, signed in]
 * @param  {[string]} id [puzzle id, checked by the caller]
 * @param  {[boolean]} solved
 * @return {[object]} response [{ status: 200, counted: true, rating: { before, after } } | { status: 200, counted: false }]
 */
async function savePuzzleResult(player, id, solved) {
	const row = (await retrieveUser(player.id, true)).user_data;
	if (row?.puzzle_open?.S != id) { return { status: 200, counted: false }; }
	const puzzle = await retrievePuzzle(id);
	if (!puzzle) { return { status: 200, counted: false }; } // GONE SINCE IT WAS PICKED: nextPuzzle PICKS ANOTHER
	const before = readPuzzleRating(row);
	const after = ratePuzzle(before, puzzle, solved);
	const saved = await dbClient.updateOrConflict({
		TableName: dbClient.USER_TABLE,
		Key: { user_id: { S: player.id } },
		UpdateExpression: "SET puzzle_rating = :rating, puzzle_rd = :rd, puzzle_vol = :vol REMOVE puzzle_open ADD puzzle_attempts :one",
		ConditionExpression: "attribute_exists(user_id) AND puzzle_open = :id",
		ExpressionAttributeValues: { ":rating": { N: `${after.rating}` }, ":rd": { N: `${after.rd}` }, ":vol": { N: `${after.vol}` }, ":one": { N: "1" }, ":id": { S: id } }
	}, "Not open");
	if (saved.status != 200) { return { status: 200, counted: false }; }
	return { status: 200, counted: true, rating: { before: before.rating, after: after.rating } };
}


module.exports = { nextPuzzle, retrievePuzzle, savePuzzleResult };
