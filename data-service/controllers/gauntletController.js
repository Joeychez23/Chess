/*
 *  gauntletController.js  --  data service
 *	Gauntlet Routes
 *  A signed in player's running gauntlet (start, read, a box's result, next, forfeit) and their result cards (list, save, unsave, feature).
 *  The rules of a run live here; db/db.gauntlets.js reads and writes, utils/gauntlets.js shapes the gauntlet and its cards
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { randomBytes } = require("node:crypto");
const { retrieveUser, retrievePuzzle } = require("../db/index.js");
const gauntlets = require("../db/db.gauntlets.js");
const { CARD_ID, publicGauntlet, expiresAt, cardItem, cardOf, cardKey, idOf } = require("../utils/gauntlets.js");
const { THEMES, LENGTHS, validRange } = require("../utils/puzzleData.js");
const { refuse } = require("../utils/refuse.js");

const RESULTS = ["solved", "missed"]; // "forfeited" ONLY COMES FROM A FORFEIT
const NO_GAUNTLET = { status: 404, message: "No open gauntlet" };
const DECIDED = { status: 409, message: "Box decided" };
const NOT_FOUND = { status: 404, message: "Gauntlet not found" };
const OPENED = { status: 409, message: "A gauntlet is already open" };

/* ---------------------------------------------------------------- */
// Open Gauntlet
/* ---------------------------------------------------------------- */
/**
 * @description Starts a gauntlet: every puzzle of the run is reserved together with gauntlet_open, all or nothing
 * @param  {[object]} req.body [{ min, max, theme?, length }]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 400 "Invalid gauntlet" | 404 | 409 "A gauntlet is already open"]
 */
async function postStart(req, res) {
	const body = req.body || {};
	if (Array.isArray(body)) { return refuse(req, res, 400, "Invalid gauntlet"); } // A JSON BODY CAN BE AN ARRAY, WHOSE .length IS NOT A SETTING
	const { min, max, theme = null, length } = body;
	if (typeof length !== "number" || (theme !== null && typeof theme !== "string")) { return refuse(req, res, 400, "Invalid gauntlet"); }
	if (!validRange(min, max) || !LENGTHS.includes(length) || (theme !== null && !THEMES.includes(theme))) { return refuse(req, res, 400, "Invalid gauntlet"); }

	const userId = req.player.id;
	const row = (await retrieveUser(userId, true)).user_data;
	if (!row) { return res.json(NO_GAUNTLET); }
	if (row.gauntlet_open) { return res.json(OPENED); }
	const picked = await gauntlets.pickIds(min, theme, userId, length);
	if (!picked) { return res.json({ status: 404, message: "Not enough new puzzles for this range and theme. Try another." }); }
	const gauntlet = { id: randomBytes(4).toString("hex"), min, max, theme, length, index: 0, ids: picked.ids, boxes: [], startedAt: Date.now() };
	if (!await gauntlets.startRun(userId, gauntlet)) { return res.json(OPENED); }
	return res.json({ status: 200, gauntlet: publicGauntlet(gauntlet), puzzle: picked.first });
}

/**
 * @description The open gauntlet and the puzzle of its current box
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 404 "No open gauntlet"]
 */
async function getOpen(req, res) {
	const open = await gauntlets.readOpen(req.player.id);
	if (!open) { return res.json(NO_GAUNTLET); }
	return res.json({ status: 200, gauntlet: publicGauntlet(open.gauntlet), puzzle: await retrievePuzzle(open.gauntlet.ids[open.gauntlet.index]) });
}

/**
 * @description Records the current box's result. Only the first result counts: red never turns green
 * @param  {[object]} req.body [{ index, result: "solved" | "missed" }]
 * @return {[object]} response [{ status: 200, gauntlet } | 400 "Invalid gauntlet" | 409 "Box decided" | 404]
 */
async function postBox(req, res) {
	const { index, result } = req.body || {};
	if (!Number.isInteger(index) || index < 0 || !RESULTS.includes(result)) { return refuse(req, res, 400, "Invalid gauntlet"); }
	const open = await gauntlets.readOpen(req.player.id);
	if (!open) { return res.json(NO_GAUNTLET); }
	const { gauntlet } = open;
	if (index !== gauntlet.index || gauntlet.boxes.length > gauntlet.index) { return res.json(DECIDED); }
	const after = { ...gauntlet, boxes: [...gauntlet.boxes, result] };
	const saved = await gauntlets.swapOpen(req.player.id, open.json, after);
	return res.json(saved.status == 200 ? { status: 200, gauntlet: publicGauntlet(after) } : DECIDED);
}

/**
 * @description Moves on from a decided box: the next puzzle, or after the last box the card
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | { status: 200, card } | 409 "Box not decided" | 404]
 */
async function postNext(req, res) {
	const open = await gauntlets.readOpen(req.player.id);
	if (!open) { return res.json(NO_GAUNTLET); }
	const { gauntlet } = open;
	if (gauntlet.boxes.length <= gauntlet.index) { return res.json({ status: 409, message: "Box not decided" }); }
	if (gauntlet.index + 1 >= gauntlet.length) { return res.json(await finish(req.player.id, open, gauntlet.boxes)); }
	const after = { ...gauntlet, index: gauntlet.index + 1 };
	const saved = await gauntlets.swapOpen(req.player.id, open.json, after);
	if (saved.status != 200) { return res.json(DECIDED); }
	return res.json({ status: 200, gauntlet: publicGauntlet(after), puzzle: await retrievePuzzle(after.ids[after.index]) });
}

/**
 * @description Ends the open gauntlet, every box without a result forfeited
 * @return {[object]} response [{ status: 200, card } | 404]
 */
async function postForfeit(req, res) {
	const open = await gauntlets.readOpen(req.player.id);
	if (!open) { return res.json(NO_GAUNTLET); }
	const { boxes, length } = open.gauntlet;
	return res.json(await finish(req.player.id, open, [...boxes, ...Array(length - boxes.length).fill("forfeited")]));
}

/**
 * @description Writes the card and clears the open gauntlet, only over the gauntlet as it was read
 * @return {[object]} response [{ status: 200, card } | 409 "Box decided" when the gauntlet changed since it was read]
 */
async function finish(userId, open, results) {
	const item = cardItem(userId, open.gauntlet, results, Date.now());
	if (!await gauntlets.finishRun(userId, open.json, item)) { return DECIDED; }
	return { status: 200, card: cardOf(item) };
}

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */
/**
 * @description The sort key of the player's featured card, read again from user_db
 * @param  {[string]} userId [the player's id]
 * @return {[string]} sk [g#<completedAt ms>#<gauntlet id>, or undefined when none is featured]
 */
async function featuredSk(userId) {
	return (await retrieveUser(userId, true)).user_data?.gauntlet_featured?.S;
}

/**
 * @description The player's cards, newest first, and their featured card's id
 * @return {[object]} response [{ status: 200, cards, featured (id | null) }]
 */
async function getCards(req, res) {
	const featuredKey = await featuredSk(req.player.id);
	const { Items } = await gauntlets.queryCards(req.player.id);
	const cards = Items.map(cardOf).filter(Boolean);
	const featured = idOf(featuredKey);
	return res.json({ status: 200, cards, featured: cards.some((card) => card.id == featured) ? featured : null });
}

/**
 * @description Saves, unsaves or features one of the player's cards. Featuring saves it; unsaving the featured one unfeatures it
 * @param  {[string]} action ["save" | "unsave" | "feature", from the route]
 * @return {[function]} handler [{ status: 200, card, featured } | 400 "Invalid gauntlet" | 404 "Gauntlet not found"]
 */
function postCard(action) {
	return async function (req, res) {
		if (!CARD_ID.test(req.params.id)) { return refuse(req, res, 400, "Invalid gauntlet"); }
		const userId = req.player.id;
		const Key = cardKey(userId, req.params.id);
		const { Item } = await gauntlets.readCard(Key);
		const card = Item && cardOf(Item);
		if (!card) { return res.json(NOT_FOUND); }
		let featured = await featuredSk(userId);
		if (action == "unsave" && featured == Key.sk.S) {
			const off = await gauntlets.unfeature(userId, Key.sk.S); // ONLY WHILE IT'S STILL THIS CARD
			// A 409: ANOTHER TAB FEATURED A CARD SINCE THE READ, SO ANSWER WITH THE ONE FEATURED NOW
			featured = off.status == 200 ? null : await featuredSk(userId);
		}
		const keep = action != "unsave";
		const saved = await gauntlets.markSaved(Key, keep, expiresAt(card.completedAt));
		if (saved.status != 200) { return res.json(NOT_FOUND); } // EXPIRED & DELETED SINCE IT WAS READ
		if (action == "feature") {
			await gauntlets.feature(userId, Key.sk);
			featured = Key.sk.S;
		}
		return res.json({ status: 200, card: { ...card, saved: keep }, featured: idOf(featured) });
	};
}

/**
 * @description Takes the featured card off the profile, it stays saved
 * @return {[object]} response [{ status: 200, featured: null }]
 */
async function postUnfeature(req, res) {
	await gauntlets.unfeature(req.player.id);
	return res.json({ status: 200, featured: null });
}

module.exports = { postStart, getOpen, postBox, postNext, postForfeit, getCards, postCard, postUnfeature };
