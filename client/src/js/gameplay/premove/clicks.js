/*
 *  clicks.js  --  chess frontend
 *	Premove Clicks (#82)
 *	The 2D board's premove decisions (gameplay/input & gameplay/draw): what a piece let go on another square does while a premove
 *	may be queued, when a left click cancels the queued move, the held piece's premove squares as move dots & the squares the
 *	queued move is drawn on. No page state, the client tests run it
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { premoveTargets } = require("./rules.js");

/**
 * @description What a piece let go on another square does while a premove may be queued
 * @param  {[object]} tile [the held piece: { type, color, square }]
 * @param  {[object]} move [{ from, to, promotion } from playerMove (gameplay/user)]
 * @return {[string]} "putDown" (its shape doesn't reach the square), "picker" (a pawn reaching the last rank) or "queue"
 */
function premoveDrop(tile, move) {
	if (!premoveTargets(tile, tile.square).includes(move.to)) { return "putDown"; }
	return move.promotion ? "picker" : "queue";
}

/**
 * @description Whether a left click cancels the queued premove: one is queued, nothing is in hand & the square holds none of the
 * player's pieces (a click on one picks it up)
 * @param  {[object]} click [{ premove: game.premove, holding: a piece is picked up, pieceColor: the clicked square's piece's color
 * (undefined when it's empty), playerColor }]
 * @return {[boolean]} cancels
 */
function clickCancels({ premove, holding, pieceColor, playerColor }) {
	return Boolean(premove) && !holding && pieceColor !== playerColor;
}

/**
 * @description The held piece's premove squares in the shape the move dots read (drawTile.availableMoves: to, & san, which marks a
 * capture with an x). None is a capture: what stands there when it plays isn't known yet
 * @param  {[object]} tile [the held piece: { type, color, square }]
 * @return {[array]} [{ to, san }]
 */
function premoveMoves(tile) {
	return premoveTargets(tile, tile.square).map((to) => ({ to, san: "" }));
}

/**
 * @description The screen squares the queued premove is drawn on, the same math as the hint (draw/index.js drawHint)
 * @param  {[object]} premove [game.premove: { from, to } or null]
 * @param  {[string]} viewColor [the side at the bottom, "b" flips the board]
 * @return {[array]} [{ x: screen column, y: screen row }], from first
 */
function premoveTiles(premove, viewColor) {
	if (!premove) { return []; }
	return [premove.from, premove.to].map((square) => {
		const column = square.charCodeAt(0) - 97; // The a file is 0
		const rank = Number(square[1]);
		return viewColor === "b" ? { x: 7 - column, y: rank - 1 } : { x: column, y: 8 - rank }; // Flipped board: h1 is 0, 0
	});
}

/**
 * @description What a piece picked in the open promotion picker does. A premove's picker (holdPremovePromotion) is chosen by the move it
 * holds, never by the turn: once the opponent's move is landing it's dropped, it never becomes game.moveObj (that's the opponent's move)
 * @param  {[object]} held [game.premovePromotion: the premove's { from, to }, or none (the player's own picker)]
 * @param  {[boolean]} canPremove [canPremoveNow()]
 * @return {[string]} "queue" (the premove with the piece), "drop" (the picker closes, nothing is queued) or "send" (the player's move)
 */
function promotionPick(held, canPremove) {
	if (!held) { return "send"; }
	return canPremove ? "queue" : "drop";
}

/**
 * @description The opponent's move starts to slide in: a premove's open promotion picker closes & its move is forgotten, nothing is
 * queued (Decision 4, the opponent's move wins). The draw path skips the board while a picker is open, so the slide only draws & lands
 * once it's closed. The trays & the 3D cards (game.cardFocus with them) follow game.currPromotion on the next frame.
 * The player's own picker (no held premove) stays
 * @param  {[object]} state [game]
 * @return {[boolean]} it was dropped
 */
function dropPremovePicker(state) {
	if (!state.premovePromotion) { return false; }
	state.premovePromotion = null;
	state.currPromotion = false;
	state.refresh = true;
	return true;
}

/**
 * @description Whether one of the opponent's pieces is sliding (their move is landing)
 * @param  {[array]} tiles [game.tiles]
 * @param  {[string]} playerColor [game.playerColor]
 * @return {[boolean]} sliding
 */
function opponentSliding(tiles, playerColor) {
	return (tiles || []).some(function (tile) { return Boolean(tile.isSliding) && tile.color !== playerColor; });
}

module.exports = { premoveDrop, clickCancels, premoveMoves, premoveTiles, promotionPick, dropPremovePicker, opponentSliding };
