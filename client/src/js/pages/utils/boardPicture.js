/*
 *  boardPicture.js  --  chess frontend
 *	Board Picture
 *	A still picture of a game's board for Home & guest (Continue current game). It's drawn the way the play page draws a
 *	board at rest (renderBoard in gameplay/layout & renderPiecesToBoard in gameplay/draw): the same squares, sprites & the way each piece faces,
 *	so the picture matches the game when it opens. Taken pieces, highlights & props are left out. It draws the chosen theme's images,
 *	and drawStartPicture redraws the homepage's start position picture in a theme other than Classic
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { Chess } = require("chess.js");
const { SPRITES } = require("../../gameplay/sprites/index.js"); // IMAGE URLS BY IMAGE NUMBER, THE PAGE'S preloadImages() ALREADY ASKED FOR THEM
const { facesAway, knightFacesRight, startsRight } = require("../../gameplay/draw/facing.js");
const { DEFAULT_THEME, knownTheme, readTheme, themedSprites } = require("../../gameplay/themes/index.js");

const WIDTH = 880; // CANVAS SIZE (PIXELS), CSS SCALES IT TO THE BOX
const HEIGHT = 720;
const BOARD_SCALE = 0.92; // BOARD WIDTH / CANVAS WIDTH, LEAVES ROOM FOR THE TOP ROW'S PIECES (THEY STAND A LITTLE ABOVE THE BOARD)
const xBoardShadowRatio = 0.985; // SAME AS gameplay/layout/index.js, NUDGES THE SQUARES RIGHT TO LINE UP WITH THE BOARD IMAGE

// IMAGE NUMBERS (THE INDEX IN SPRITES, SAME AS THE GAME, gameplay/sprites/index.js)
const tableImg = 0; // table.webp
const tableShdw = 1; // table-shdw.png
const boardImg = 2; // chess-board.png
const boardShdw = 3; // chess-board-shdw.webp
const rawBoardImg = 4; // raw-board.png, ITS SIZE GIVES THE WOOD BORDER'S WIDTH

// [REFLECTION, SHADOW, PIECE] FOR EACH WAY A PIECE CAN FACE, THE ORDER THEY'RE DRAWN IN
const WHITE = {
	kingFront: [20, 13, 5], kingBack: [66, 62, 58],
	queenFront: [21, 14, 6], queenBack: [67, 63, 59],
	bishopDarkSq: [22, 15, 7], bishopLightSq: [22, 15, 8], bishopBack: [68, 64, 60], // FRONT BISHOPS GO BY SQUARE COLOR (wb-c1 DARK, wb-f1 LIGHT)
	knightRight: [23, 16, 9], knightLeft: [24, 17, 10],
	rookFront: [25, 18, 11], rookBack: [69, 65, 61],
	pawnFront: [26, 19, 12], pawnBack: [84, 83, 82],
};
const BLACK = {
	kingFront: [42, 35, 27], kingBack: [78, 74, 70],
	queenFront: [43, 36, 28], queenBack: [79, 75, 71],
	bishopDarkSq: [44, 37, 29], bishopLightSq: [44, 37, 30], bishopBack: [80, 76, 72], // bb-f8 DARK, bb-c8 LIGHT
	knightRight: [45, 38, 31], knightLeft: [46, 39, 32],
	rookFront: [47, 40, 33], rookBack: [81, 77, 73],
	pawnFront: [48, 41, 34], pawnBack: [87, 86, 85],
};
const PIECE_NAMES = { k: "king", q: "queen", b: "bishop", r: "rook" };

const loaded = {}; // URL -> PROMISE OF ITS IMAGE, EACH ONE LOADS ONCE

const unmoved = (squares) => JSON.stringify(squares.map((to) => ({ from: null, to })));
// THE START POSITION AS A NEW GAME SAVES IT (startPieces IN server/utils/validate.js: RANK 1 FIRST, a TO h), WHITE AT THE BOTTOM
export const START_PICTURE_GAME = {
	game_board: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
	player_color: "w",
	w_knight: unmoved(["b1", "g1"]),
	b_knight: unmoved(["b8", "g8"]),
	w_piece: unmoved(["a1", "c1", "d1", "e1", "f1", "h1"]),
	b_piece: unmoved(["a8", "c8", "d8", "e8", "f8", "h8"]),
};

/* ---------------------------------------------------------------- */
// Draw Board Picture
/* ---------------------------------------------------------------- */
/**
 * @description Draws a game's board onto canvas, from the player's side (black at the bottom when they play black):
 * the table, the board & its shadow, then each piece's reflection, shadow & image row by row from the top
 * @param  {[object]} canvas [canvas element, its size is set here]
 * @param  {[object]} game [GET /api/chess/game/:gameId response: { game_board, player_color, w_knight, b_knight, w_piece, b_piece }]
 * @param  {[string]} theme [a theme id, this device's by default]
 * @return {[object]} Promise [resolves once it's drawn, rejects if an image doesn't load from the theme or Classic]
 */
export async function drawBoardPicture(canvas, game, theme = readTheme()) {
	const playerColor = game.player_color == "b" ? "b" : "w";
	// A card game saved between the two moves of a two-move turn has an en passant square chess.js refuses
	const chessInst = new Chess(game.game_board, { skipValidation: true });
	let rows = chessInst.board(); // ROW 0 IS RANK 8, COLUMN 0 IS THE a FILE
	if (playerColor == "b") { rows = rows.reverse().map((row) => row.reverse()); } // FLIPPED LIKE THE GAME: ROW 0 IS RANK 1, COLUMN 0 IS THE h FILE
	const lists = { // WHICH WAY THE PIECES FACE, SAVED BY THE SERVER WITH EACH MOVE
		w: { piece: JSON.parse(game.w_piece || "[]"), knight: JSON.parse(game.w_knight || "[]") },
		b: { piece: JSON.parse(game.b_piece || "[]"), knight: JSON.parse(game.b_knight || "[]") },
	};

	let pieces = []; // { x, y, images } IN DRAW ORDER
	for (let i = 0; i < rows.length; i++) {
		for (let j = 0; j < rows[i].length; j++) {
			if (rows[i][j]) { pieces.push({ x: j, y: i, images: pieceImages(rows[i][j], chessInst, lists, playerColor) }); }
		}
	}

	const imageNumbers = [tableImg, tableShdw, boardImg, boardShdw, rawBoardImg];
	for (let i = 0; i < pieces.length; i++) { imageNumbers.push(...pieces[i].images); }
	const urls = themedSprites(SPRITES, theme);
	const images = {};
	await Promise.all([...new Set(imageNumbers)].map(async function (n) { images[n] = await loadSprite(urls[n], SPRITES[n]); }));

	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const ctx = canvas.getContext("2d");

	// TABLE (COVERS THE CANVAS LIKE THE GAME'S CSS BACKGROUND)
	const tableScale = Math.max(WIDTH / images[tableImg].naturalWidth, HEIGHT / images[tableImg].naturalHeight);
	const tableWidth = images[tableImg].naturalWidth * tableScale;
	const tableHeight = images[tableImg].naturalHeight * tableScale;
	ctx.drawImage(images[tableImg], (WIDTH - tableWidth) / 2, (HEIGHT - tableHeight) / 2, tableWidth, tableHeight);
	ctx.drawImage(images[tableShdw], 0, 0, WIDTH, HEIGHT);

	// BOARD (SAME MATH AS renderBoard)
	const boardWidth = WIDTH * BOARD_SCALE;
	const boardHeight = (9 * boardWidth) / 11; // THE BOARD IMAGE IS DRAWN 11:9 (WIDE)
	const xBoardStart = (WIDTH - boardWidth) / 2;
	const yBoardStart = (HEIGHT - boardHeight) / 2;
	ctx.drawImage(images[boardShdw], xBoardStart, yBoardStart, boardWidth, boardHeight);
	ctx.drawImage(images[boardImg], xBoardStart, yBoardStart, boardWidth, boardHeight);

	const bw = boardWidth * images[rawBoardImg].naturalWidth / images[boardImg].naturalWidth; // THE 64 SQUARES WITHOUT THE WOOD BORDER
	const bh = boardHeight * images[rawBoardImg].naturalHeight / images[boardImg].naturalHeight;
	const xBoardOff = (WIDTH - (bw * xBoardShadowRatio)) / 2; // LEFT OF SCREEN COLUMN 0
	const yBoardOff = (HEIGHT - bh) / 2; // TOP OF SCREEN ROW 0
	const tileWidth = bw / 8;
	const tileHeight = bh / 8;
	const xPieceOffset = bw / 5.75; // PIECE IMAGES ARE A SQUARE PLUS THIS, CENTERED ON THE SQUARE
	const yPieceOffset = bh / 4.25;

	// PIECES (A RESTING PIECE IN renderPiecesToBoard: A TENTH OF A SQUARE UP, REFLECTION 30%, SHADOW 75%, THEN THE PIECE)
	for (let i = 0; i < pieces.length; i++) {
		const x = pieces[i].x * tileWidth + xBoardOff;
		const y = pieces[i].y * tileHeight - tileHeight / 10 + yBoardOff;
		for (let w = 0; w < pieces[i].images.length; w++) {
			if (w == 0) { ctx.globalAlpha = 0.30; }
			else if (w == 1) { ctx.globalAlpha = 0.75; }
			else { ctx.globalAlpha = 1; }
			ctx.drawImage(images[pieces[i].images[w]], x - xPieceOffset / 2, y - yPieceOffset / 2, tileWidth + xPieceOffset, tileHeight + yPieceOffset);
		}
	}

	ctx.globalAlpha = 0.05;
	ctx.drawImage(images[tableShdw], 0, 0, WIDTH, HEIGHT); // THE GAME ENDS EACH FRAME WITH THIS TOO
	ctx.globalAlpha = 1;
}

/* ---------------------------------------------------------------- */
// Draw Start Picture
/* ---------------------------------------------------------------- */
/**
 * @description Swaps the homepage's start position <img> (Classic's art) for the start position drawn in the theme
 * @param  {[object]} img [the <img>, its class & alt text go to the canvas]
 * @param  {[string]} theme [a theme id, this device's by default]
 * @return {[object]} Promise [true once the canvas replaced img; false for Classic or if it couldn't be drawn (img stays)]
 */
export async function drawStartPicture(img, theme = readTheme()) {
	if (knownTheme(theme) == DEFAULT_THEME) { return false; } // AN UNLISTED ID WOULD ONLY REDRAW CLASSIC
	const canvas = document.createElement("canvas");
	try {
		await drawBoardPicture(canvas, START_PICTURE_GAME, theme);
	} catch (err) { console.log(err); return false; }
	canvas.className = img.className;
	canvas.id = img.id;
	canvas.setAttribute("role", "img");
	canvas.setAttribute("aria-label", img.alt.split(":")[0]); // THE ALT'S DETAILS DESCRIBE CLASSIC'S COLOURS
	img.replaceWith(canvas);
	return true;
}

/* ---------------------------------------------------------------- */
// Piece Images
/* ---------------------------------------------------------------- */
/**
 * @description The images for one piece, facing the way the game would draw it; facing rules are shared with facing.js.
 * @param  {[object]} piece [chess.js board() square: { square, type, color }]
 * @param  {[object]} chessInst [chess.js game, for the square's color]
 * @param  {[object]} lists [{ w: { piece, knight }, b: { piece, knight } } parsed w_piece, w_knight, b_piece, b_knight]
 * @param  {[string]} playerColor ['w' | 'b', the side at the bottom]
 * @return {[array]} images [image numbers: reflection, shadow, piece]
 */
function pieceImages(piece, chessInst, lists, playerColor) {
	const set = piece.color == "w" ? WHITE : BLACK;
	if (piece.type == "p") { return piece.color == playerColor ? set.pawnBack : set.pawnFront; }
	const options = { viewColor: playerColor, slide: null, landed: null };
	if (piece.type == "n") {
		const right = knightFacesRight(lists[piece.color].knight, piece.square, piece.color, options) ?? startsRight(piece.square, playerColor);
		return right ? set.knightRight : set.knightLeft;
	}
	const name = PIECE_NAMES[piece.type];
	const away = facesAway(lists[piece.color].piece, piece.square, piece.color, options) ?? (piece.color == playerColor);
	if (away) { return set[`${name}Back`]; }
	if (piece.type == "b") { return chessInst.squareColor(piece.square) == "dark" ? set.bishopDarkSq : set.bishopLightSq; }
	return set[`${name}Front`];
}

/* ---------------------------------------------------------------- */
// Load Sprite
/* ---------------------------------------------------------------- */
/**
 * @description Loads one of the game's images by its url. preloadImages() already asked for the same url, so it comes from the browser cache
 * @param  {[string]} url [the image's url in the theme]
 * @param  {[string]} fallback [Classic's url for the same image number]
 * @return {[object]} Promise [the loaded Image]
 */
function loadSprite(url, fallback) {
	if (!loaded[url]) {
		loaded[url] = new Promise(function (resolve, reject) {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error(`Couldn't load ${url}`));
			img.src = url;
		});
		if (fallback != url) { loaded[url] = loaded[url].catch(() => loadSprite(fallback, fallback)); } // A THEME MISSING A FILE DRAWS CLASSIC'S
	}
	return loaded[url];
}
