/*
 *  chess.puzzle.js  --  chess server
 *	Chess Routes: puzzles (#135, #136, #137)
 *  The next puzzle for anyone, without its solution, & each move checked here against the stored one (utils/puzzle.js).
 *  A signed in player's result is saved by the data service, which rates it (Glicko-2), once the puzzle is solved or failed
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
const START = { rating: 1500, rd: 350, vol: 0.06, attempts: 0 }; // data-service/utils/glicko2.js START
const PROVISIONAL_RD = 110;

/* ---------------------------------------------------------------- */
// Puzzle Rating
/* ---------------------------------------------------------------- */
/**
 * @description A puzzle rating's fields, each a finite number or its start value (an RD or volatility must be over 0)
 * @param  {[object]} fields [{ rating, rd, vol, attempts }, plain numbers as the data service sends them (its utils/plainBody.js)]
 * @return {[object]} rating [{ rating, rd, vol, attempts }]
 */
function readPuzzleFields(fields) {
	const read = (key) => {
		const value = fields?.[key];
		const ok = typeof value == "number" && Number.isFinite(value) && (value > 0 || key == "rating" || key == "attempts");
		return ok ? value : START[key];
	};
	return { rating: read("rating"), rd: read("rd"), vol: read("vol"), attempts: read("attempts") };
}

/**
 * @description A player's puzzle rating from their user_db row, as myGames sends it (plain, like readRating's row)
 * @param  {[object]} userData [user row, rows from before puzzles have none yet]
 * @return {[object]} rating [{ rating, rd, vol, attempts }, the start for a missing or damaged field]
 */
function readPuzzleRating(userData) {
	return readPuzzleFields({ rating: userData?.puzzle_rating, rd: userData?.puzzle_rd, vol: userData?.puzzle_vol, attempts: userData?.puzzle_attempts });
}

/**
 * @description What the client shows for a puzzle rating: "1520?" while it's provisional
 * @param  {[object]} rating [{ rating, rd, vol, attempts }, the start when missing]
 * @return {[object]} summary [{ rating, provisional, attempts }]
 */
function puzzleSummary(rating) {
	const { rating: value, rd, attempts } = readPuzzleFields(rating);
	return { rating: value, provisional: rd > PROVISIONAL_RD, attempts };
}

/* ---------------------------------------------------------------- */
// Next Puzzle (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The next puzzle near the player's puzzle rating (a guest's: near 1500), signed out too
 * @param  {[string]} req.query.theme [one of the themes, any when left out or empty]
 * @return {[object]} response [{ status: 200, puzzle (publicPuzzle), rated, puzzle_rating ({ rating, provisional, attempts } | null for a guest) }
 * | { status: 400 "Invalid theme" | 404 "No puzzles found", message }]
 */
async function getNextPuzzle(req, res) {
	const { theme } = req.query;
	if (theme !== undefined && typeof theme != "string") { return res.status(400).json({ status: 400, message: "Invalid theme" }); }

	const response = await dataClient.nextPuzzle(theme || undefined);
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	if (!Array.isArray(response.puzzle?.moves)) { return reply(res, { status: 404, message: "No puzzles found" }); } // A DAMAGED ITEM, NOT A CRASH
	return res.json({
		status: 200,
		puzzle: publicPuzzle(response.puzzle),
		rated: !!response.rated,
		puzzle_rating: response.puzzle_rating ? puzzleSummary(response.puzzle_rating) : null,
	});
}

/* ---------------------------------------------------------------- */
// Puzzle Move (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Checks one of the player's moves. A signed in player's wrong move or last right move saves the result
 * @param  {[string]} req.params.puzzleId
 * @param  {[object]} req.body [{ ply (the odd index of moves it answers), from, to, promotion? }]
 * @return {[object]} response [{ status: 200, correct: true, reply (the opponent's answer | null), done, rating? }
 * | { status: 200, correct: false, best?, rating? } (best only to a signed in player; rating { before, after } only when the result counted)
 * | { status: 400 "Invalid puzzle" | "Invalid move" | 404 "Puzzle not found" | 503 "Try again in a moment" (a wrong move whose result couldn't be saved), message }]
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

	const response = await dataClient.loadPuzzle(puzzleId);
	if (response.status != 200) { return reply(res, { status: response.status, message: response.message }); }
	const result = checkMove(response.puzzle, body.ply, { from: body.from, to: body.to, promotion: body.promotion });
	if (result.state == "invalid") { return res.status(400).json({ status: 400, message: "Invalid move" }); }

	const answer = result.state == "right"
		? { status: 200, correct: true, reply: result.reply, done: result.done }
		: { status: 200, correct: false };
	// A GUEST'S FAIL ISN'T SAVED, SO best WOULD LET A PLAYER READ THE SOLUTION SIGNED OUT & SOLVE IT RATED
	if (result.state == "wrong" && req.user) { answer.best = result.best; }
	if (req.user && (result.state == "wrong" || result.done)) {
		let saved;
		try {
			saved = await dataClient.savePuzzleResult(puzzleId, result.state == "right");
		} catch (err) {
			saved = { message: err.message };
		}
		if (saved?.status == 200 && saved.counted) { answer.rating = { before: saved.rating.before, after: saved.rating.after }; }
		if (saved?.status != 200) {
			console.error(`Puzzle result not saved (${puzzleId}): ${saved?.status} ${saved?.message}`);
			// A FAIL THAT WASN'T SAVED LEAVES THE PUZZLE OPEN: SENDING best WOULD LET IT BE SOLVED & RATED LATER. A SOLVE STILL ANSWERS, ONLY ITS RATING CHANGE IS LOST
			if (result.state == "wrong") { return res.status(503).json({ status: 503, message: "Try again in a moment" }); }
		}
	}
	return res.json(answer);
}


module.exports = { getNextPuzzle, movePuzzle, readPuzzleRating, puzzleSummary };
