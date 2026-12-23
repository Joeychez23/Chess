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

/* ---------------------------------------------------------------- */
// Explorer (GET)
/* ---------------------------------------------------------------- */
/**
 * @description The position asked about, by the analysis board's rules (client freeboard/line.js playableFen: impossible castling rights &
 * en passant squares dropped) & as chess.js writes it. Only that is sent to Lichess & looked up in the openings
 * @param  {[string]} fen [the FEN as sent, not checked yet]
 * @return {[string | null]} fen [null when it is no legal position]
 */
function positionOf(fen) {
	if (typeof fen != "string" || fen.length > MAX_FEN_LENGTH) { return null; }
	try {
		const legal = legalStartFen(fen);
		return legal.fen ? new Chess(legal.fen).fen() : null;
	} catch {
		return null; // chess.js THROWS ON A FEN IT CAN'T LOAD
	}
}

/**
 * @description A position's games in one database & its opening name, signed out too
 * @param  {[string]} req.query.fen [the position]
 * @param  {[string]} req.query.db [one of DATABASES, lichess when left out]
 * @return {[object]} response [{ status: 200, db, white, draws, black, moves, opening } | { status: 400 | 503, message }]
 */
async function getExplorer(req, res) {
	const { db = "lichess" } = req.query;
	const fen = positionOf(req.query.fen);
	if (!fen || !DATABASES.includes(db)) { return res.status(400).json({ status: 400, message: "Invalid position" }); }

	const answer = await explorer.lookup(db, fen);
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
