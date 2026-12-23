/*
 *  chess.explorer.js  --  chess server
 *	Chess Routes: opening explorer
 *  A position's games from the Lichess opening explorer & its opening name. This file holds the one explorer (explorer), so every
 *  request shares its cache, its Lichess queue & its back off
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Chess } = require("chess.js");
const config = require("../../config");
const { createExplorer, DATABASES } = require("../../utils/explorer.js");
const { findOpening } = require("../../utils/openings.js");
const { loadExplorer, saveExplorer } = require("../../dataClient.js");
const { legalStartFen, MAX_FEN_LENGTH } = require("../../utils/validate.js");

const explorer = createExplorer({
	fetch: globalThis.fetch,
	token: config.lichessToken,
	userAgent: config.clientUrl,
	load: async (key) => { const answer = await loadExplorer(key); return answer && answer.status == 200 ? answer.data : null; },
	save: saveExplorer,
});
const NO_GAMES = { white: 0, draws: 0, black: 0, moves: [] };
const START_COUNTS = { q: 1, r: 2, b: 2, n: 2 }; // A SIDE'S PIECES BESIDE ITS KING & PAWNS, ANY MORE ARE PROMOTED PAWNS

/* ---------------------------------------------------------------- */
// Material
/* ---------------------------------------------------------------- */
/**
 * @description Could each side's pieces come from the standard start: at most 8 pawns, & no more extra pieces than missing pawns?
 * @param  {[string]} fen [a legal FEN]
 * @return {[boolean]}
 */
function possibleMaterial(fen) {
	const placement = fen.split(" ")[0];
	return [placement.replace(/[A-Z]/g, ""), placement.replace(/[a-z]/g, "").toLowerCase()].every((side) => {
		const count = (piece) => side.split(piece).length - 1;
		const extra = Object.entries(START_COUNTS).reduce((sum, [piece, start]) => sum + Math.max(0, count(piece) - start), 0);
		return count("p") + extra <= 8;
	});
}

/* ---------------------------------------------------------------- */
// Explorer (GET)
/* ---------------------------------------------------------------- */
/**
 * @description A position's games in one database & its opening name, signed out too
 * @param  {[string]} req.query.fen [the position]
 * @param  {[string]} req.query.db [one of DATABASES, lichess when left out]
 * @return {[object]} response [{ status: 200, db, white, draws, black, moves, opening } | { status: 400 | 503, message }]
 */
async function getExplorer(req, res) {
	const { db = "lichess" } = req.query;
	let fen;
	try {
		if (typeof req.query.fen != "string" || req.query.fen.length > MAX_FEN_LENGTH || !DATABASES.includes(db)) { throw new Error("not a position or a database"); }
		const legal = legalStartFen(req.query.fen); // THE ANALYSIS BOARD'S RULES (client freeboard/line.js playableFen): IMPOSSIBLE CASTLING RIGHTS & EN PASSANT SQUARES DROPPED
		if (legal.message) { throw new Error(legal.message); }
		fen = new Chess(legal.fen).fen(); // AS chess.js WRITES IT: ONLY THAT IS SENT TO LICHESS & LOOKED UP IN THE OPENINGS
	} catch {
		return res.status(400).json({ status: 400, message: "Invalid position" });
	}

	const answer = possibleMaterial(fen) ? await explorer.lookup(db, fen) : { state: "ok", data: NO_GAMES }; // THE ANALYSIS BOARD CAN SET UP 9 QUEENS: NO GAMES, WITHOUT ASKING LICHESS
	if (answer.state == "ok") {
		const { white, draws, black, moves } = answer.data;
		return res.json({ status: 200, db, white, draws, black, moves, opening: findOpening(fen) });
	}
	if (answer.state == "busy") {
		res.set("Retry-After", "5");
		return res.status(503).json({ status: 503, message: "The opening explorer is busy. Try again in a moment." });
	}
	return res.status(503).json({ status: 503, message: "The opening explorer isn't available." });
}


module.exports = { getExplorer, explorer };
