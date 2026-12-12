/*
 *  queue.js  --  chess frontend
 *	The Queued Premove (#82)
 *	One move the player queued on the opponent's turn (game.premove, in board squares so Flip Board never changes it). It's
 *	played when the opponent's move has landed, or dropped without a word when the new position doesn't allow it.
 *	Made from what it works on so the client tests run it without the page (premove/index.js gives it the game's)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { premoveOpen, premoveNow } = require("./rules.js");

/**
 * @description The premove's functions for one board
 * @param  {[object]} board [{ game: the shared state (gameplay/state), chessInst: the board that's drawn,
 * startSlide(from, to): starts a piece sliding (gameplay/moves) }]
 * @return {[object]} { canPremoveNow, queuePremove, clearPremove, firePremove }
 */
function createPremove({ game, chessInst, startSlide }) {
	/**
	 * @description Whether a move made now is queued, not played: premoveOpen() for this board, with the menu closed. Never on a
	 * puzzle: its opponent's moves land on onReadOnlySlide, which never plays a premove. Never on the analysis board: its bot's moves land
	 * on onReadOnlySlide too
	 * @return {[boolean]} open
	 */
	function canPremoveNow() {
		return !game.menuToggled && !game.puzzle && !game.freeBoard && premoveOpen({
			turn: chessInst.turn(),
			playerColor: game.playerColor,
			over: over(),
			readOnly: game.readOnly,
			cards: Boolean(game.cardGame),
			loading: game.boardReset,
			// A move that landed & is being saved keeps its tile's isSliding until the server answers (updateUserStateSlide): that isn't sliding
			playerSliding: !game.moveSaving && (game.tiles || []).some(function (tile) { return tile.isSliding && tile.color == game.playerColor; }),
		});
	}

	// The server closed the game
	function over() {
		return Boolean(game.gameOver) || game.response?.state == "CLOSED";
	}

	/**
	 * @description Queues a move, in place of any queued before
	 * @param  {[object]} move [{ from, to, promotion (a pawn reaching the last rank: the piece picked now) }]
	 */
	function queuePremove(move) {
		game.premove = move.promotion ? { from: move.from, to: move.to, promotion: move.promotion } : { from: move.from, to: move.to };
		game.refresh = true;
	}

	/**
	 * @description Throws the queued move away (cancelled, a new board, the game ended, the player's own move was turned down)
	 */
	function clearPremove() {
		if (!game.premove) { return; }
		game.premove = null;
		game.refresh = true;
	}

	/**
	 * @description The opponent's move landed: plays the queued move if the new position allows it. It slides like a typed move
	 * (moveObj.typed: its promotion piece is already picked) & is sent when it lands (updateUserStateSlide). Queued for a position
	 * that never came, it's dropped without a message. Either way nothing stays queued
	 */
	function firePremove() {
		const queued = game.premove;
		if (!queued) { return; }
		game.premove = null;
		game.refresh = true;
		if (over() || game.readOnly || game.cardGame || game.boardReset || game.currSlide || game.currPromotion) { return; }
		if (chessInst.turn() != game.playerColor) { return; }
		const move = premoveNow(chessInst.fen(), queued);
		if (!move) { return; }
		game.moveObj = { ...move, typed: true };
		game.opposingMove = true; // LOCK THE BOARD, LIKE ANY MOVE OF THE PLAYER'S
		startSlide(move.from, move.to);
	}

	return { canPremoveNow, queuePremove, clearPremove, firePremove };
}


module.exports = { createPremove };
