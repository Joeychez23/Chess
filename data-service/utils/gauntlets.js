/*
 *  gauntlets.js  --  data service
 *	Puzzle Gauntlet Rules
 *  What a gauntlet and its result card look like: the gauntlet the browser sees, a card's puzzle_db item and the card read back from it.
 *  No DynamoDB calls here (db/db.gauntlets.js), no answers (controllers/gauntletController.js)
 *
 */

const KEEP = 21 * 86400; // AN UNSAVED CARD'S LIFE, SECONDS
const CARD_ID = /^(\d{13})-([0-9a-f]{8})$/;

function publicGauntlet({ ids, ...gauntlet }) { // THE PUZZLE IDS NEVER LEAVE THE DATA SERVICE
	return { ...gauntlet, decided: gauntlet.boxes.length > gauntlet.index };
}

function expiresAt(completedAt) {
	return Math.floor(completedAt / 1000) + KEEP;
}

/**
 * @description A finished gauntlet's card, as stored on puzzle_db (u#<user_id> / g#<completedAt ms>#<gauntlet id>)
 * @param  {[string]} userId
 * @param  {[object]} gauntlet [the open gauntlet, as stored]
 * @param  {[array]} results [one per box: "solved" | "missed" | "forfeited"]
 * @param  {[number]} completedAt [epoch ms]
 * @return {[object]} item [puzzle_db item]
 */
function cardItem(userId, gauntlet, results, completedAt) {
	const solved = results.filter((result) => result == "solved").length;
	return {
		pk: { S: `u#${userId}` }, sk: { S: `g#${completedAt}#${gauntlet.id}` }, min: { N: `${gauntlet.min}` }, max: { N: `${gauntlet.max}` },
		...(gauntlet.theme ? { theme: { S: gauntlet.theme } } : {}), length: { N: `${gauntlet.length}` },
		boxes: { S: JSON.stringify(gauntlet.ids.map((id, i) => ({ id, result: results[i] }))) }, accuracy: { N: `${Math.round(100 * solved / gauntlet.length)}` },
		completedAt: { N: `${completedAt}` }, saved: { BOOL: false }, expires_at: { N: `${expiresAt(completedAt)}` }
	};
}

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

module.exports = { CARD_ID, publicGauntlet, expiresAt, cardItem, cardOf, cardKey, idOf };
