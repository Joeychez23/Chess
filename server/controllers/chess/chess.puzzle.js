/*
 *  chess.puzzle.js  --  chess server
 *	Chess Routes: puzzles (#135, #136, #137)
 *  Unlimited puzzles: the next one from a range for anyone, without its solution, & each move checked here against the stored one (utils/puzzle.js).
 *  Nothing is recorded; gauntlets are chess.gauntlet.js
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dataClient = require("../../dataClient.js"); // CALLED THROUGH THE MODULE, SO THE TESTS CAN FAKE EACH CALL
const { publicPuzzle, checkMove } = require("../../utils/puzzle.js");
const { reply } = require("./chess.guards.js");

const PUZZLE_ID = /^[A-Za-z0-9]{4,8}$/;
const SQUARE = /^[a-h][1-8]$/;
const PROMOTIONS = ["q", "r", "b", "n"];
const RANGE = /^(\d{3,4})-(\d{3,4})$/;
const DEFAULT_RANGE = { min: 1400, max: 1600 };

/**
 * @description A range from the query string, as the picker sends it ("1400-1600")
 * @param  {[string]} text [undefined or empty for the default]
 * @return {[object]} range [{ min, max } | null when it isn't one of the ranges (min 600..2800 step 200, max = min + 200)]
 */
function readRange(text) {
	if (text === undefined || text === "") { return DEFAULT_RANGE; }
	const match = typeof text == "string" && text.match(RANGE);
	if (!match) { return null; }
	const min = Number(match[1]);
	const max = Number(match[2]);
	const ok = match[1][0] != "0" && min >= 600 && min <= 2800 && min % 200 == 0 && max == min + 200;
	return ok ? { min, max } : null;
}

/* ---------------------------------------------------------------- */
// Next Puzzle (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The next unlimited puzzle from a range, signed out too. Nothing is recorded
 * @param  {[string]} req.query.theme [one of the themes, any when left out or empty]
 * @param  {[string]} req.query.range ["1400-1600", the default when left out]
 * @return {[object]} response [{ status: 200, puzzle (publicPuzzle) }
 * | { status: 400 "Invalid theme" | "Invalid range" | 404 "No puzzles found" | the data service's 404, message }]
 */
async function getNextPuzzle(req, res) {
	const { theme } = req.query;
	if (theme !== undefined && typeof theme != "string") { return res.status(400).json({ status: 400, message: "Invalid theme" }); }
	const range = readRange(req.query.range);
	if (!range) { return res.status(400).json({ status: 400, message: "Invalid range" }); }

	const response = await dataClient.nextPuzzle(theme || undefined, range.min, range.max);
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	if (!Array.isArray(response.puzzle?.moves)) { return reply(res, { status: 404, message: "No puzzles found" }); } // A DAMAGED ITEM, NOT A CRASH
	return res.json({ status: 200, puzzle: publicPuzzle(response.puzzle) });
}

/* ---------------------------------------------------------------- */
// Puzzle Move (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Checks one of the player's moves. Nothing is recorded, and a wrong move never sends the answer
 * @param  {[string]} req.params.puzzleId
 * @param  {[object]} req.body [{ ply (the odd index of moves it answers), from, to, promotion? }]
 * @return {[object]} response [{ status: 200, correct: true, reply (the opponent's answer | null), done } | { status: 200, correct: false }
 * | { status: 400 "Invalid puzzle" | "Invalid move" | 404 "Puzzle not found" | 409 "This puzzle is in your gauntlet" | 503 "Try again in a moment", message }]
 */
async function movePuzzle(req, res) {
	const { puzzleId } = req.params;
	if (typeof puzzleId != "string" || !PUZZLE_ID.test(puzzleId)) { return res.status(400).json({ status: 400, message: "Invalid puzzle" }); }
	const body = req.body;
	const isMove = !!body && typeof body == "object" && !Array.isArray(body)
		&& Number.isInteger(body.ply) && body.ply > 0 && body.ply % 2 == 1
		&& typeof body.from == "string" && SQUARE.test(body.from) && typeof body.to == "string" && SQUARE.test(body.to)
		&& (body.promotion === undefined || PROMOTIONS.includes(body.promotion));
	if (!isMove) { return res.status(400).json({ status: 400, message: "Invalid move" }); }

	// CHECKING THE OPEN GAUNTLET'S PUZZLE HERE WOULD TELL ITS PLAYER A BOX'S ANSWER WITHOUT DECIDING IT
	if (req.user) {
		let open;
		try {
			open = await dataClient.openGauntlet();
		} catch (err) {
			if (err.name == "SessionExpired") { throw err; } // ITS OWN 401 "SESSION EXPIRED", SO THE CLIENT RENEWS THE SESSION
			open = { message: err.message };
		}
		if (open?.status != 200 && open?.status != 404) {
			console.error(`Open gauntlet not read (${puzzleId}): ${open?.status} ${open?.message}`);
			return res.status(503).json({ status: 503, message: "Try again in a moment" });
		}
		if (open.status == 200 && open.puzzle?.id == puzzleId) { return res.status(409).json({ status: 409, message: "This puzzle is in your gauntlet" }); }
	}

	const response = await dataClient.loadPuzzle(puzzleId);
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	const result = checkMove(response.puzzle, body.ply, { from: body.from, to: body.to, promotion: body.promotion });
	if (result.state == "invalid") { return res.status(400).json({ status: 400, message: "Invalid move" }); }
	return res.json(result.state == "right" ? { status: 200, correct: true, reply: result.reply, done: result.done } : { status: 200, correct: false });
}


module.exports = { getNextPuzzle, movePuzzle };
