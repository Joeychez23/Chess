/*
 *  db.puzzles.js  --  data service
 *	Chess Move Engine
 *  Puzzles on puzzle_db: reading one, and picking a random one of a 200 point range for unlimited play (nothing is saved)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomBytes, randomInt } = require("node:crypto");
const dbClient = require("./db.client.js");
const { bandKey, rangeBands } = require("../utils/puzzleData.js");

const PICK_LIMIT = 10; // CANDIDATES READ PER BAND, SO A FEW DAMAGED ONES DON'T EMPTY IT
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
	// A DAMAGED ITEM COUNTS AS GONE, SO A PICK PASSES IT OVER INSTEAD OF FAILING
	if (!["fen", "moves", "url"].every((field) => typeof Item[field]?.S == "string") || !["rating", "rd"].every((field) => Number.isFinite(Number(Item[field]?.N)))) { return null; }
	return {
		id, fen: Item.fen.S, moves: Item.moves.S.split(" "), rating: Number(Item.rating.N), rd: Number(Item.rd.N),
		themes: Item.themes ? Item.themes.S.split(" ") : [], url: Item.url.S
	};
}

/* ---------------------------------------------------------------- */
// Random
/* ---------------------------------------------------------------- */
/**
 * @description A random puzzle of a range for unlimited play: its bands in random order, each read from a random sort key and then
 * from its start. Nothing is read from or written to the player's row
 * @param  {[number]} min [one of RANGE_MINS, checked by the caller]
 * @param  {[string]} theme [optional, one of THEMES, checked by the caller]
 * @return {[object]} response [{ status: 200, puzzle } | { status: 404, message: "No puzzles found" }]
 */
async function randomPuzzle(min, theme, skip = new Set()) {
	const bands = rangeBands(min);
	for (let i = bands.length - 1; i > 0; i--) { const j = randomInt(i + 1); [bands[i], bands[j]] = [bands[j], bands[i]]; }
	for (const band of bands) {
		// shortcut: only the first PICK_LIMIT ids from each key are tried, page with ExclusiveStartKey if damaged items ever fill a band
		for (const from of [randomBytes(4).toString("hex"), FIRST_KEY]) { // THEN WRAP AROUND TO THE BAND'S START
			for (const id of await candidates(band, theme, from)) {
				if (skip.has(id)) { continue; }
				const puzzle = await retrievePuzzle(id);
				if (puzzle) { return { status: 200, puzzle }; }
			}
		}
	}
	return { status: 404, message: "No puzzles found" };
}

/**
 * @description Up to PICK_LIMIT puzzle ids of a band from a sort key on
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


module.exports = { randomPuzzle, retrievePuzzle, candidates };
