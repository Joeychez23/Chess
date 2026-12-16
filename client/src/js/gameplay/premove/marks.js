/*
 *  marks.js  --  chess frontend
 *	Premove Marks (#82)
 *	The 3D board's marks for the held piece & the queued premove (renderer.draw.js marks3D). No page state, the client tests run it
 *
 */

const { premoveTargets } = require("./rules.js");

/**
 * @description The held piece's move marks & the queued premove's squares. While a premove may be queued the held piece shows its
 * premove squares (premoveTargets) as legal & nothing as a capture; otherwise its legal moves in the position, captures apart
 * @param  {[object]} state [{ chess: the drawn board (chess.js), premove: game.premove ({ from, to } or null), held: the held piece's
 * square or null, player: game.playerColor, premoving: canPremoveNow() }]
 * @return {[object]} { premove, legal, capture } [lists of squares]
 */
function premoveMarks({ chess, premove, held, player, premoving }) {
	const marks = { premove: premove ? [premove.from, premove.to] : [], legal: [], capture: [] };
	if (!held) { return marks; }
	if (premoving) {
		const piece = chess.get(held);
		if (piece && piece.color === player) { marks.legal = premoveTargets(piece, held); } // ONLY THE PLAYER'S OWN PIECE IS PREMOVED
		return marks;
	}
	chess.moves({ square: held, verbose: true }).forEach((move) => marks[move.captured ? "capture" : "legal"].push(move.to));
	return marks;
}

module.exports = { premoveMarks };
