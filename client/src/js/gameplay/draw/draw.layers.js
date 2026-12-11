/*
 *  draw.layers.js  --  chess frontend
 *	Draw Layers
 *	A piece's sprite layers by its color & type: the game.<color><Type>Refl / Shdw / Img fields pieceSprites.js sets for the way
 *	it faces, the count of the pieces drawn (game.wPieceCount / bPieceCount) & a knight's left or right sprites. draw/ & the
 *	restart slide (gameplay/animate) read them here
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game, chessInst } = require("../state/index.js");
const {
	wRightKnightImg, wLeftKnightImg,
	wRightKnightShdw, wLeftKnightShdw,
	wRightKnightRefl, wLeftKnightRefl,
	bRightKnightImg, bLeftKnightImg,
	bRightKnightShdw, bLeftKnightShdw,
	bRightKnightRefl, bLeftKnightRefl,
} = require("../sprites/index.js"); // Image numbers, images[number].image is the image

const NAMES = { k: "King", q: "Queen", b: "Bishop", r: "Rook", n: "Knight", p: "Pawn" }; // game.<color><NAME>Refl / Shdw / Img
const COUNTS = { k: "king", q: "queen", b: "bishop", r: "rook", n: "knight", p: "pawn" }; // wPieceCount / bPieceCount keys
const KNIGHTS = { // [Img, Shdw, Refl] facing left & right
	w: { left: [wLeftKnightImg, wLeftKnightShdw, wLeftKnightRefl], right: [wRightKnightImg, wRightKnightShdw, wRightKnightRefl] },
	b: { left: [bLeftKnightImg, bLeftKnightShdw, bLeftKnightRefl], right: [bRightKnightImg, bRightKnightShdw, bRightKnightRefl] },
};

/* ---------------------------------------------------------------- */
// Layers
/* ---------------------------------------------------------------- */
/**
 * @description The colors with sprites: white & black
 * @param  {[string]} color [a piece's color]
 * @return {[boolean]}
 */
export function hasSprites(color) {
	return color === "w" || color === "b";
}

/**
 * @description A piece's sprite layers as pieceSprites.js last set them
 * @param  {[string]} color [w | b]
 * @param  {[string]} type [k | q | b | r | n | p]
 * @param  {[boolean]} lightSquare [a bishop's image: true the light square's, else the dark square's]
 * @return {[array]} [reflection, shadow, image] image numbers
 */
export function spriteTriple(color, type, lightSquare) {
	const name = color + NAMES[type];
	const image = type !== "b" ? "Img" : lightSquare ? "WhiteSqImg" : "BlackSqImg";
	return [game[name + "Refl"], game[name + "Shdw"], game[name + image]];
}

/**
 * @description A white or black piece's sprite layers. A bishop's image goes by the color of its square (asked light, then dark)
 * @param  {[string]} color [w | b, anything else has none]
 * @param  {[string]} type [k | q | b | r | n | p]
 * @param  {[string]} square [the piece's square, read for a bishop only]
 * @return {[array]} [reflection, shadow, image] image numbers, null for another color or a bishop on neither square color
 */
export function layers(color, type, square) {
	if (!hasSprites(color)) { return null; }
	if (type !== "b") { return spriteTriple(color, type); }
	if (chessInst.squareColor(square) === 'light') { return spriteTriple(color, type, true); }
	if (chessInst.squareColor(square) === 'dark') { return spriteTriple(color, type, false); }
	return null;
}

/**
 * @description A knight's sprite layers facing left or right (no facing rules)
 * @param  {[string]} color [w | b]
 * @param  {[boolean]} left [true: faces left]
 * @return {[array]} [reflection, shadow, image] image numbers
 */
export function knightLayers(color, left) {
	const [img, shdw, refl] = KNIGHTS[color][left ? "left" : "right"];
	return [refl, shdw, img];
}

/**
 * @description Counts a drawn piece (taken = start count - this, draw/taken.js)
 */
export function countPiece(color, type) {
	game[color + "PieceCount"][COUNTS[type]]++;
}

/**
 * @description Turns a white or black knight's sprites left or right (no facing rules: the way it's dragged)
 * @param  {[boolean]} left [true: faces left]
 */
export function knightSprites(color, left) {
	[game[color + "KnightImg"], game[color + "KnightShdw"], game[color + "KnightRefl"]] = KNIGHTS[color][left ? "left" : "right"];
}
