/*
 *  pickerHit.js  --  chess frontend
 *	Promotion Picker Hits
 *	The 2D promotion picker (the four pieces in a taken-piece tray while a pawn promotes): the rectangle each piece's art is drawn
 *	in (the click area), which piece a click is on, & how many rows it moves down to clear the menu button. No page state, the
 *	client tests run it
 *
 */

// WHERE THE ART SITS IN A PICKER PIECE'S IMAGE (FRACTIONS OF THE drawImage RECTANGLE), THE UNION OF THE QUEEN, BISHOP, KNIGHT &
// ROOK PNGs OF BOTH COLORS (MEASURED BY ALPHA): THE QUEEN'S CROWN IS THE TOP, THE REST IS TRANSPARENT MARGIN
const ART = { left: 0.342, right: 0.658, top: 0.098, bottom: 0.641 };

/* ---------------------------------------------------------------- */
// Picker Art Rect
/* ---------------------------------------------------------------- */
/**
 * @description The canvas rectangle a picker piece's art is drawn in: taken.js draws its image at the square widened by
 * xPieceOffset & yPieceOffset & centred on it, this is that image minus its transparent margins
 * @param  {[number]} column [tray column]
 * @param  {[number]} row [tray row]
 * @param  {[object]} metrics [{ tileWidth, tileHeight, xBoardOff, yBoardOff, xPieceOffset, yPieceOffset, nudge(row) } (nudge: trayNudge)]
 * @return {[object]} rect [{ left, top, right, bottom } canvas pixels]
 */
function pickerArtRect(column, row, metrics) {
	const x = column * metrics.tileWidth + metrics.xBoardOff - metrics.xPieceOffset / 2; // THE SAME AS taken.js's drawImage
	const y = (row + metrics.nudge(row)) * metrics.tileHeight + metrics.yBoardOff - metrics.yPieceOffset / 2;
	const width = metrics.tileWidth + metrics.xPieceOffset;
	const height = metrics.tileHeight + metrics.yPieceOffset;
	return { left: x + ART.left * width, top: y + ART.top * height, right: x + ART.right * width, bottom: y + ART.bottom * height };
}

/* ---------------------------------------------------------------- */
// Picker Piece At
/* ---------------------------------------------------------------- */
/**
 * @description The picker piece under a canvas point: the point is within its art's height (pickerArtRect) & its square's width. Where two hold the point the one
 * drawn later (later in the list, on top) wins
 * @param  {[object]} point [{ x, y } canvas pixels]
 * @param  {[array]} pieces [the picker: { color, type, x, y }, x & y its tray column & row]
 * @param  {[object]} metrics [as pickerArtRect]
 * @return {[object]} piece [the piece, null when the point is on none]
 */
function pickerPieceAt(point, pieces, metrics) {
	let found = null;
	for (const piece of pieces || []) {
		const rect = pickerArtRect(piece.x, piece.y, metrics);
		const left = piece.x * metrics.tileWidth + metrics.xBoardOff; // THE SQUARE'S FULL WIDTH: THE ART ALONE IS UNDER 30px ACROSS ON A PHONE
		if (point.x >= left && point.x < left + metrics.tileWidth && point.y >= rect.top && point.y < rect.bottom) { found = piece; }
	}
	return found;
}

/* ---------------------------------------------------------------- */
// Picker Point Tile
/* ---------------------------------------------------------------- */
/**
 * @description The screen column & row at a canvas point while the flat picker is up: the tray square of the picker piece whose
 * art is under it, else the tile under it, null when that tile is a picker square the point misses the art of (so the click
 * area is only the art)
 * @param  {[object]} point [{ x, y } canvas pixels]
 * @param  {[array]} pieces [the picker, as pickerPieceAt]
 * @param  {[object]} metrics [as pickerArtRect]
 * @return {[object]} tile [{ x, y }, or null]
 */
function pickerPointTile(point, pieces, metrics) {
	const piece = pickerPieceAt(point, pieces, metrics);
	if (piece) { return { x: piece.x, y: piece.y }; }
	const tile = { x: Math.floor((point.x - metrics.xBoardOff) / metrics.tileWidth), y: Math.floor((point.y - metrics.yBoardOff) / metrics.tileHeight) };
	return (pieces || []).some((p) => p.x === tile.x && p.y === tile.y) ? null : tile;
}

/* ---------------------------------------------------------------- */
// Picker Row Shift
/* ---------------------------------------------------------------- */
/**
 * @description How many whole rows the picker (count pieces in one row from column) moves down so none of its art (pickerArtRect)
 * overlaps the menu button
 * @param  {[number]} column [the first piece's tray column]
 * @param  {[number]} row [the picker's tray row]
 * @param  {[number]} count [how many pieces]
 * @param  {[object]} metrics [as pickerArtRect]
 * @param  {[object]} button [#optBtn in canvas pixels: { left, top, right, bottom }, null when it isn't shown]
 * @return {[number]} rows [0 when nothing overlaps]
 */
function pickerRowShift(column, row, count, metrics, button) {
	if (!button || !(metrics.tileHeight > 0)) { return 0; } // NO HEIGHT: MOVING DOWN NEVER CLEARS IT
	const overlaps = (shift) => Array.from({ length: count }, (_, i) => pickerArtRect(column + i, row + shift, metrics))
		.some((art) => art.left < button.right && art.right > button.left && art.top < button.bottom && art.bottom > button.top);
	let shift = 0;
	while (overlaps(shift)) { shift++; }
	return shift;
}

module.exports = { pickerArtRect, pickerPieceAt, pickerPointTile, pickerRowShift };
