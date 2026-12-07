/*
 *  chess.gauntlet.js  --  chess server
 *	Chess Routes: puzzle gauntlets
 *  The data service holds the running gauntlet; each move is checked here (utils/puzzle.js) & only a box's result is sent on.
 *  The browser never gets a puzzle's solution or Lichess link before its box is decided
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dataClient = require("../../dataClient.js"); // CALLED THROUGH THE MODULE, SO THE TESTS CAN FAKE EACH CALL
const { publicPuzzle, checkMove } = require("../../utils/puzzle.js");
const { reply } = require("./chess.guards.js");

const RANGE_MINS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600, 2800]; // data-service/utils/puzzleData.js RANGE_MINS
const LENGTHS = [5, 10, 25, 50];
const CARD_ID = /^\d{13}-[0-9a-f]{8}$/;
const SQUARE = /^[a-h][1-8]$/;
const PROMOTIONS = ["q", "r", "b", "n"];
const BAD_GAUNTLET = { status: 400, message: "Invalid gauntlet" };
const UNSAVED = { status: 503, message: "Try again in a moment" };

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description Sends a data service answer as it is, or only its status & message when it refused
 * @param  {[object]} res
 * @param  {[object]} response [{ status, ... }]
 */
function send(res, response) {
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	return res.json(response);
}

/**
 * @description An answer that carries the open gauntlet's puzzle: its Lichess link & solution only once its box is decided
 * @param  {[object]} response [{ gauntlet, puzzle (with moves) }]
 * @return {[object]} answer [{ status: 200, gauntlet, puzzle (publicPuzzle), solution? }]
 */
function view({ gauntlet, puzzle }) {
	const { id, ...shown } = publicPuzzle(puzzle); // NO ID: IT IS THE LICHESS PUZZLE ID, A LINK TO THE SOLUTION, AND IT WOULD LET A SIGNED OUT /puzzle/:id/move PROBE THE BOX
	const answer = { status: 200, gauntlet, puzzle: { ...shown, url: gauntlet.decided ? puzzle.url : null } };
	if (gauntlet.decided) { answer.solution = puzzle.moves; }
	return answer;
}

const MISSING = { status: 404, message: "Puzzle not found" };

/**
 * @description Whether an open gauntlet answer can't be used: no gauntlet, or its reserved puzzle is gone or damaged
 * @param  {[object]} response [{ status: 200, gauntlet, puzzle }]
 * @return {[boolean]} damaged
 */
function damaged(response) {
	return !response.gauntlet || !Array.isArray(response.puzzle?.moves);
}

/**
 * @description Sends an answer that may carry a puzzle; a damaged puzzle item is a 404, not a crash
 * @param  {[object]} res
 * @param  {[object]} response [{ status, gauntlet, puzzle } | { status, card }]
 */
function sendView(res, response) {
	if (response.status != 200 || response.card) { return send(res, response); }
	if (damaged(response)) { return reply(res, MISSING); }
	return res.json(view(response));
}

/**
 * @description Saves the open box's result
 * @param  {[number]} index [the box]
 * @param  {[string]} result ["solved" | "missed"]
 * @return {[object]} response [{ status: 200, gauntlet } | { status, message } (503 when the data service didn't answer)]
 */
async function decide(index, result) {
	try {
		return await dataClient.decideGauntletBox(index, result);
	} catch (err) {
		if (err.name == "SessionExpired") { throw err; } // ITS OWN 401 "SESSION EXPIRED", SO THE CLIENT RENEWS THE SESSION
		console.error(`Gauntlet box not saved (${index} ${result}): ${err.message}`);
		return UNSAVED;
	}
}

/* ---------------------------------------------------------------- */
// The Open Gauntlet
/* ---------------------------------------------------------------- */

/**
 * @description Starts a gauntlet & answers its first puzzle
 * @param  {[object]} req.body [{ min, max (min + 200), theme? (empty for any), length }]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | 400 "Invalid gauntlet" | 404 | 409 from the data service]
 */
async function startGauntlet(req, res) {
	const body = req.body;
	const { min, max, theme, length } = body && typeof body == "object" ? body : {};
	const ok = RANGE_MINS.includes(min) && max === min + 200 && LENGTHS.includes(length) && (theme == null || typeof theme == "string");
	if (!ok) { return reply(res, BAD_GAUNTLET); }
	return sendView(res, await dataClient.startGauntlet({ min, max, theme: theme || undefined, length }));
}

/**
 * @description The open gauntlet & its current puzzle, as left on a reload
 * @return {[object]} response [{ status: 200, gauntlet, puzzle, solution? } | 404 "No open gauntlet"]
 */
async function getGauntlet(req, res) {
	return sendView(res, await dataClient.openGauntlet());
}

/**
 * @description Checks a move in the open box. A wrong move or the last right one decides the box
 * @param  {[object]} req.body [{ ply (odd), from, to, promotion? }]
 * @return {[object]} response [{ status: 200, correct: true, reply, done } (more to find)
 * | { status: 200, correct, reply?, done?, box, solution, url, gauntlet } (the box decided)
 * | 400 "Invalid move" | 404 "No open gauntlet" | 409 "Box decided" | 503 "Try again in a moment"]
 */
async function moveGauntlet(req, res) {
	const body = req.body;
	const isMove = !!body && typeof body == "object" && !Array.isArray(body)
		&& Number.isInteger(body.ply) && body.ply > 0 && body.ply % 2 == 1
		&& typeof body.from == "string" && SQUARE.test(body.from) && typeof body.to == "string" && SQUARE.test(body.to)
		&& (body.promotion === undefined || PROMOTIONS.includes(body.promotion));
	if (!isMove) { return reply(res, { status: 400, message: "Invalid move" }); }

	const open = await dataClient.openGauntlet();
	if (open.status != 200) { return send(res, open); }
	if (damaged(open)) { return reply(res, MISSING); }
	if (open.gauntlet.decided) { return reply(res, { status: 409, message: "Box decided" }); }
	const result = checkMove(open.puzzle, body.ply, { from: body.from, to: body.to, promotion: body.promotion });
	if (result.state == "invalid") { return reply(res, { status: 400, message: "Invalid move" }); }
	if (result.state == "right" && !result.done) { return res.json({ status: 200, correct: true, reply: result.reply, done: false }); }

	const box = result.state == "right" ? "solved" : "missed";
	const saved = await decide(open.gauntlet.index, box);
	if (saved.status != 200) { return send(res, saved); } // AN UNSAVED BOX STAYS OPEN, SO ITS SOLUTION ISN'T SENT
	const answer = result.state == "right" ? { status: 200, correct: true, reply: result.reply, done: true } : { status: 200, correct: false };
	return res.json({ ...answer, box, solution: open.puzzle.moves, url: open.puzzle.url, gauntlet: saved.gauntlet });
}

/**
 * @description Shows the open box's solution, marking it missed when it wasn't decided
 * @return {[object]} response [{ status: 200, solution, url, box, gauntlet } | 404 "No open gauntlet" | 409 | 503 "Try again in a moment"]
 */
async function showGauntlet(req, res) {
	const open = await dataClient.openGauntlet();
	if (open.status != 200) { return send(res, open); }
	if (damaged(open)) { return reply(res, MISSING); } // BEFORE MARKING THE BOX, SO A MISSING PUZZLE NEVER COSTS ONE
	let { gauntlet } = open;
	if (!gauntlet.decided) {
		const saved = await decide(gauntlet.index, "missed");
		if (saved.status != 200) { return send(res, saved); }
		gauntlet = saved.gauntlet;
	}
	return res.json({ status: 200, solution: open.puzzle.moves, url: open.puzzle.url, box: gauntlet.boxes[open.gauntlet.index], gauntlet });
}

/**
 * @description Moves on from a decided box: the next puzzle, or the card when that was the last
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | { status: 200, card } | 404 | 409 "Box not decided"]
 */
async function nextGauntlet(req, res) {
	return sendView(res, await dataClient.nextGauntletBox());
}

/**
 * @description Ends the open gauntlet, its unplayed boxes forfeited
 * @return {[object]} response [{ status: 200, card } | 404 "No open gauntlet"]
 */
async function forfeitGauntlet(req, res) {
	return send(res, await dataClient.forfeitGauntlet());
}

/* ---------------------------------------------------------------- */
// Cards
/* ---------------------------------------------------------------- */

/**
 * @description The player's recent cards
 * @return {[object]} response [{ status: 200, cards, featured (card id | null) }]
 */
async function listGauntlets(req, res) {
	return send(res, await dataClient.listGauntlets());
}

/**
 * @description A handler that saves, unsaves or features one card
 * @param  {[string]} action ["save" | "unsave" | "feature"]
 * @return {[function]} handler [req.params.id "<ms>-<8 hex>" → { status: 200, card, featured } | 400 "Invalid gauntlet" | 404 "Gauntlet not found"]
 */
function changeGauntlet(action) {
	return async (req, res) => {
		const { id } = req.params;
		if (typeof id != "string" || !CARD_ID.test(id)) { return reply(res, BAD_GAUNTLET); }
		return send(res, await dataClient.changeGauntlet(id, action));
	};
}

/**
 * @description Takes the featured card off the profile
 * @return {[object]} response [{ status: 200, featured: null }]
 */
async function unfeatureGauntlet(req, res) {
	return send(res, await dataClient.unfeatureGauntlet());
}


module.exports = { startGauntlet, getGauntlet, moveGauntlet, nextGauntlet, showGauntlet, forfeitGauntlet, listGauntlets, changeGauntlet, unfeatureGauntlet };
