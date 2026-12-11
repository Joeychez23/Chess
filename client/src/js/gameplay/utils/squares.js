/*
 *  squares.js  --  chess frontend
 *	Squares
 *	A board square <-> its screen column & row, for either side at the bottom: the one place the flip is written. utils/index.js
 *	re-exports both. No requires, so the draw files (which load while each other are still loading) can require it
 *
 */

/**
 * @description The board square at a screen column & row
 * @param  {[number]} x [screen column]
 * @param  {[number]} y [screen row]
 * @param  {[string]} viewColor ['w' | 'b', the side at the bottom of the screen]
 * @return {[string]} square ["e4"], null when it's off the board
 */
function tileToSquare(x, y, viewColor) {
	if (x < 0 || x > 7 || y < 0 || y > 7) { return null; }
	return viewColor == 'b' ? `${String.fromCharCode(104 - x)}${y + 1}` : `${String.fromCharCode(97 + x)}${8 - y}`;
}

/**
 * @description The screen column & row of a board square, the reverse of tileToSquare()
 * @param  {[string]} square ["e4"]
 * @param  {[string]} viewColor ['w' | 'b', the side at the bottom of the screen]
 * @return {[object]} { x, y } [screen column & row]
 */
function squareToTile(square, viewColor) {
	const file = square.charCodeAt(0) - 97, rank = Number(square[1]);
	return viewColor == 'b' ? { x: 7 - file, y: rank - 1 } : { x: file, y: 8 - rank };
}

module.exports = { tileToSquare, squareToTile };
