/*
 *  facing.js  --  chess frontend
 *	Facing Lists
 *	Keeps a game's knight & piece lists (which way each piece faces) in step with a move played on the local board, until the
 *	server's lists come back: the player's move (moves/index.js validateMove) & the opponent's (moves/opponent.js). No page state
 *
 */

/**
 * @description Moves the mover's knight & piece entries to the move's square in response (in place). A piece moved up or down takes
 * its from, sideways keeps it. Castling adds the rook's new square & promotion to a queen, bishop or rook adds the new piece.
 * !NOTE: THE OLD ROOK SQUARE STAYS UNTIL THE SERVER'S LIST COMES BACK. THE MOVE LANDS HALFWAY THROUGH DRAWING A FRAME & THE REST OF
 * THAT FRAME STILL DRAWS THE OLD BOARD, SO THE ROOK WOULD DISAPPEAR FOR A FRAME IF ITS SQUARE WAS GONE
 * @param  {[object]} response [game.response: w_knight, b_knight, w_piece & b_piece are JSON strings]
 * @param  {[string]} color ['w' | 'b', the side that moved. None: nothing changes]
 * @param  {[object]} move [{ from, to, promotion }]
 * @param  {[object]} board [chess.js board the move was already played on]
 */
function trackMove(response, color, move, board) {
	if (!color) { return; }
	const { from, to, promotion } = move;
	const rank = color == 'w' ? '1' : '8';
	const knights = JSON.parse(response[`${color}_knight`]);
	const pieces = JSON.parse(response[`${color}_piece`]);
	for (const knight of knights) {
		if (knight.to == from) {
			knight.from = from;
			knight.to = to;
		}
	}
	for (const piece of pieces) { // SAME FOR THE KINGS, QUEENS, BISHOPS & ROOKS
		if (piece.to == from) {
			if (from[1] != to[1]) { piece.from = from; } // MOVED UP OR DOWN (SIDEWAYS KEEPS ITS from)
			piece.to = to;
		}
	}
	if (board.get(to).type == 'k' && from == `e${rank}` && (to == `g${rank}` || to == `c${rank}`)) { // CASTLING: THE ROOK MOVES SIDEWAYS TOO, ITS NEW SQUARE IS ADDED
		const [rookFrom, rookTo] = to == `g${rank}` ? [`h${rank}`, `f${rank}`] : [`a${rank}`, `d${rank}`]; // KING SIDE : QUEEN SIDE
		const rook = pieces.find((piece) => piece.to == rookFrom);
		if (rook) { pieces.push({ from: rook.from, to: rookTo }); }
	}
	if (promotion && promotion != 'n') { pieces.push({ from, to }); } // PROMOTED TO A QUEEN, BISHOP OR ROOK: ADDED SO IT DRAWS BEFORE THE SERVER'S LIST COMES BACK
	response[`${color}_knight`] = JSON.stringify(knights);
	response[`${color}_piece`] = JSON.stringify(pieces);
}

module.exports = { trackMove };
