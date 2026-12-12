import { tileToSquare } from "../utils/index.js"; // THE BOARD SQUARE AT A SCREEN COLUMN & ROW

/* ---------------------------------------------------------------- */
// Player Move
/* ---------------------------------------------------------------- */
/**
 * @description The move of a piece let go on a screen square: { from, to }, plus a placeholder promotion for a pawn reaching the last rank
 * @param  {[string]} playerColor ['w' | 'b']
 * @param  {[string]} viewColor ['w' | 'b', the side at the bottom of the screen]
 * @param  {[object]} tile [the piece: { square, type, x, y }, x & y the screen column & row it was let go on]
 * @return {[object]} An object of move params
 */
export function playerMove(playerColor, viewColor, tile) {
	const to = tileToSquare(tile.x, tile.y, viewColor);
	const last = playerColor == 'w' ? '8' : '1';
	const before = playerColor == 'w' ? '7' : '2';
	if (tile.type == 'p' && tile.square[1] == before && to[1] == last) {
		return { from: tile.square, to, promotion: 'n' }; // PLACEHOLDER PIECE UNTIL THE PICKER CHOOSES
	}
	return { from: tile.square, to };
}
