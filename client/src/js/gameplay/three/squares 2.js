// The board's squares: their letters, sizes and world positions. No imports, so the hover rules, perf.js and the test stubs
// read the same math (constants.js re-exports the sizes, index.js the functions)

export const BOARD_SIZE = 24; // WORLD UNITS PER BOARD SIDE
export const CELL_SIZE = BOARD_SIZE / 8;
export const FILES = "abcdefgh";

// A coordinate's grid index on a board size wide, clamped onto the board
const cell = (v, size) => Math.min(7, Math.max(0, Math.floor((v + size / 2) / (size / 8))));

// 0 - 7, a - h
export function fileOf(square) {
	return FILES.indexOf(square[0]);
}

// 0 - 7, rank 8 - rank 1 (chess.js board() order)
export function rowOf(square) {
	return 8 - Number(square[1]);
}

// Grid index -> world coordinate of that square's center
export function center(i) {
	return -BOARD_SIZE / 2 + CELL_SIZE * (i + 0.5);
}

// World coordinate -> grid index, clamped onto the board
export function toCell(coordinate) {
	return cell(coordinate, BOARD_SIZE);
}

/**
 * @description The tile a point on the board's surface is in. The board is picked by tile, never through a piece's body
 * @param  {[number]} x [world x, the a-file at -size / 2]
 * @param  {[number]} z [world z, rank 8 at -size / 2]
 * @param  {[number]} size [the board's side, world units]
 * @return {[string]} ["e4"]
 */
export function tileAt(x, z, size) {
	return FILES[cell(x, size)] + (8 - cell(z, size));
}
