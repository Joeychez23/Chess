// taken.js -- the taken-piece trays beside the board
const { game, canvas, ctx, EVAL_BAR_ROOM } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE CANVAS, THE EVAL BAR'S ROOM BESIDE THE BOARD
const { countStartPieces, materialDiff, squareToTile } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH, WHO'S AHEAD IN MATERIAL, A SQUARE'S SCREEN COLUMN & ROW
const { images } = require("../images/index.js"); // THE LOADED IMAGES BY IMAGE NUMBER
const {
	wFrontKingImg, wFrontQueenImg, wFrontBishopBlackSqImg, wRightKnightImg, wFrontRookImg, wFrontPawnImg, // WHITE IMAGES
	wFrontKingShdw, wFrontQueenShdw, wFrontBishopShdw, wRightKnightShdw, wFrontRookShdw, wFrontPawnShdw, // WHITE SHADOW
	bFrontKingImg, bFrontQueenImg, bFrontBishopWhiteSqImg, bRightKnightImg, bFrontRookImg, bFrontPawnImg, // BLACK IMAGES
	bFrontKingShdw, bFrontQueenShdw, bFrontBishopShdw, bRightKnightShdw, bFrontRookShdw, bFrontPawnShdw // BLACK SHADOW
} = require("../sprites/index.js"); // IMAGE NUMBERS, images[number].image IS THE IMAGE
const { trayNudge } = require("../animate/index.js"); // HOW FAR THE BOTTOM TRAY SITS DOWN
const { pickerRowShift } = require("../input/pickerHit.js"); // HOW MANY ROWS THE PROMOTION PICKER MOVES DOWN TO CLEAR THE MENU BUTTON
const WIDE_TRAY = -2; // A WIDE SCREEN'S TRAY COLUMN NEXT TO THE BOARD, ITS ROWS RUN OUT TO -4 (THE SIDE PANEL HAS THE BOARD'S RIGHT)

const trayImages = { // [SHADOW, PIECE] FOR EACH COLOR & TYPE, FRONTS ONLY, TRAY KNIGHTS ALWAYS FACE RIGHT
	w: { k: [wFrontKingShdw, wFrontKingImg], q: [wFrontQueenShdw, wFrontQueenImg], b: [wFrontBishopShdw, wFrontBishopBlackSqImg], n: [wRightKnightShdw, wRightKnightImg], r: [wFrontRookShdw, wFrontRookImg], p: [wFrontPawnShdw, wFrontPawnImg] },
	b: { k: [bFrontKingShdw, bFrontKingImg], q: [bFrontQueenShdw, bFrontQueenImg], b: [bFrontBishopShdw, bFrontBishopWhiteSqImg], n: [bRightKnightShdw, bRightKnightImg], r: [bFrontRookShdw, bFrontRookImg], p: [bFrontPawnShdw, bFrontPawnImg] }
};

let xPos; // TAKEN PIECE TRAY COLUMN (renderTakenPieces)
let yPos; // TAKEN PIECE TRAY ROW

/* ---------------------------------------------------------------- */
// Tray Image URL
/* ---------------------------------------------------------------- */
/**
 * @description The src of the image a tray draws for a piece (the piece, not its shadow): the panel's player rows show the taken
 * pieces in the board-on-the-left layout (movelist/players.js)
 * @param  {[object]} piece [{ color, type }]
 * @return {[string]} url ["" for an unknown piece]
 */
export function trayImageUrl(piece) {
	const imgArr = trayImages[piece.color]?.[piece.type];
	return imgArr ? images[imgArr[1]].image.src : "";
}

/* ---------------------------------------------------------------- */
// Set Taken Pieces Array
/* ---------------------------------------------------------------- */
/**
 * @description Sets Object array with all taken pieces of one color: the starting count of each piece minus the ones drawn
 * on the board this frame (wPieceCount / bPieceCount). Pawns aren't listed. While promoting it lists one queen, bishop,
 * knight & rook instead, the promotion picker
 * @param  {[string]} paramColor ['w' | 'b']
 * @return {[array]} takenArr [{ color, type }]
 */
export function setTakenPieceArr(paramColor) { // DRAW ALL TAKEN PIECES
	let takenArr = new Array();
	let currPieces; // HOW MANY OF EACH ARE ON THE BOARD
	if (game.currPromotion) { currPieces = { king: 1, queen: 0, bishop: 1, knight: 1, rook: 1, pawn: 8 } } // SETS TAKEN PIECES ARRAY TO ONLY CONTAIN ONE OF EACH UNIQUE PIECE THAT ISN'T A KING
	else { if (paramColor == "w") { currPieces = game.wPieceCount } else if (paramColor == "b") { currPieces = game.bPieceCount } }

	/**
	 * @description Adds (maxCount - amountOnBoard) pieces of one type to takenArr
	 */
	function countToObj(amountOnBoard, type, maxCount) {
		let takenCount;
		takenCount = maxCount - amountOnBoard;
		for (let i = 1; i < takenCount + 1; i++) { takenArr[takenArr.length] = { color: paramColor, type: type } }
	}

	const startCount = game.currPromotion ? countStartPieces().w : game.startPieceCount[paramColor]; // HOW MANY STARTED, THE PROMOTION PICKER USES THE STANDARD SET (ONE OF EACH)
	countToObj(currPieces.king, "k", startCount.king);
	countToObj(currPieces.queen, "q", startCount.queen);
	countToObj(currPieces.bishop, "b", startCount.bishop);
	countToObj(currPieces.knight, "n", startCount.knight);
	countToObj(currPieces.rook, "r", startCount.rook);

	return takenArr;
}

/* ---------------------------------------------------------------- */
// Renders Taken Pieces
/* ---------------------------------------------------------------- */
/**
 * @description Draw a single taken piece, for each piece in a tray next to the board, in squares off the board:
 * to the right on wide screens (3 to a row), above & below it otherwise. While promoting this is the promotion picker
 * & the piece under the mouse is see through. Tray knights always face right
 * @param  {[array]} takenPieces [from setTakenPieceArr(), each one gets its tray square (x, y) so it can be clicked]
 * @param  {[string]} paramColor [the color that took them, its tray is on its side of the board]
 * @param {[array]} board [the drawn board, for the material lead]
 */
export function renderTakenPieces(takenPieces, paramColor, board) {
	/* ---------------------------------------------------------------- */
	// Draw taken pieces
	/* ---------------------------------------------------------------- */
	const boardLeft = document.body.classList.contains("boardLeft"); // THE BOARD-ON-THE-LEFT LAYOUT: THE PANEL'S PLAYER ROWS SHOW THE TAKEN PIECES, THE PICKER IS ON THE BOARD
	if (boardLeft && !game.currPromotion) { return; } // NO TRAYS & NO +N ON THE TABLE
	const shift = game.widthGreater && game.evalBarShown && !game.currPromotion ? -EVAL_BAR_ROOM : 0; // THE WIDE TRAYS MAKE WAY FOR THE EVAL BAR ON THE BOARD'S LEFT (THE PICKER STAYS ON ITS SQUARES, THEY'RE CLICKED)
	/**
	 * @description Draws taken piece images to canvas (shadow & piece, no reflection) at xPos, yPos
	 * @param  {[object]} takenPiece [{ color, type, x, y }]
	 * @param  {[array]} imgArr [image numbers: shadow, piece]
	 */
	function drawTakenPiece(takenPiece, imgArr) {
		for (let i = 0; i < imgArr.length; i++) { // DRAW TAKEN PIECE IMAGES
			if (((takenPiece.x === game.tileX && takenPiece.y === game.tileY && (takenPiece.color == game.playerColor || !takenPiece.color))) && game.currPromotion) { ctx.globalAlpha = 0.8; } // HOVERED PROMOTION CHOICE
			ctx.drawImage(images[imgArr[i]].image, xPos * game.tileWidth + game.xBoardOff + shift - game.xPieceOffset / 2, (yPos + trayNudge(yPos)) * game.tileHeight + game.yBoardOff - game.yPieceOffset / 2, game.tileWidth + game.xPieceOffset, game.tileHeight + game.yPieceOffset);
			if (((takenPiece.x === game.tileX && takenPiece.y === game.tileY && (takenPiece.color == game.playerColor || !takenPiece.color))) && game.currPromotion) { ctx.globalAlpha = 1; }
		}
	}

	if (game.widthGreater) { // WIDE SCREEN: TRAYS TO THE LEFT OF THE BOARD (COLUMNS -2 TO -4, THE SIDE PANEL IS ON THE RIGHT), THE PLAYER'S AT THE BOTTOM (ROW 6), THE OPPONENT'S AT THE TOP (ROW -1)
		if (game.viewColor == 'w') {
			if (paramColor == "w") { xPos = WIDE_TRAY; yPos = 6; }
			else { xPos = WIDE_TRAY; yPos = -1; }
		} else if (game.viewColor == 'b') {
			if (paramColor == "w") { xPos = WIDE_TRAY; yPos = -1; }
			else { xPos = WIDE_TRAY; yPos = 6; }
		}
	} else { // NARROW SCREEN: ONE ROW BELOW THE BOARD (ROW 9) FOR THE PLAYER, ONE ABOVE (ROW -2) FOR THE OPPONENT
		const xStart = game.portraitBoard ? 0 : -1; // PORTRAIT BOARD FILLS THE WIDTH, SO KEEP TAKEN PIECES ON SCREEN
		if (game.viewColor == 'w') {
			if (paramColor == "w") { xPos = xStart; yPos = 9; }
			else { xPos = xStart; yPos = -2; }
		} else if (game.viewColor == 'b') {
			if (paramColor == "w") { xPos = xStart; yPos = -2; }
			else { xPos = xStart; yPos = 9; }
		}
	}

	let pickerStep = 0; // ON THE BOARD: THE PICKER'S NEXT ROW, DOWN THE BOARD FROM THE PROMOTION SQUARE
	if (game.currPromotion && boardLeft) { // THE PROMOTION PICKER ON THE BOARD: A COLUMN FROM THE PROMOTION SQUARE, QUEEN FIRST, OVER A VEIL SO IT READS AGAINST THE POSITION
		({ x: xPos, y: yPos } = squareToTile((game.premovePromotion || game.moveObj).to, game.viewColor)); // A PREMOVE'S PICKER IS FOR ITS OWN PAWN (input/keys.js holdPremovePromotion)
		pickerStep = yPos === 7 ? -1 : 1; // THE FAR EDGE (THE BOARD VIEWED FROM THE OTHER SIDE) RUNS UP
		ctx.fillStyle = "#000"; // WHAT THE VEIL FALLS BACK TO IF THE CANVAS REFUSES THE TOKEN'S VALUE (IT KEEPS THE LAST fillStyle THEN)
		ctx.fillStyle = getComputedStyle(document.body).getPropertyValue("--walnut").trim(); // THE THEME'S WALNUT (DESIGN.md VEIL)
		ctx.globalAlpha = 0.72;
		ctx.fillRect(game.xBoardOff, game.yBoardOff, 8 * game.tileWidth, 8 * game.tileHeight); // THE 64 SQUARES ONLY
		ctx.globalAlpha = 1;
	} else if (game.currPromotion) { // THE PROMOTION PICKER: ONE ROW (A PIECE A ROW DOWN COVERS THE BASE OF THE ONE ABOVE IT), CLEAR OF THE MENU BUTTON
		if (game.widthGreater) { xPos = WIDE_TRAY - 2; } // FOUR FROM THE TRAY'S FAR COLUMN (-4) TO -1, BESIDE THE BOARD: FURTHER OUT THEY RUN OFF A WIDE SCREEN
		const rect = canvas.getBoundingClientRect();
		const button = document.getElementById("optBtn")?.getBoundingClientRect(); // ALL 0 WHILE IT'S HIDDEN
		const metrics = { tileWidth: game.tileWidth, tileHeight: game.tileHeight, xBoardOff: game.xBoardOff, yBoardOff: game.yBoardOff, xPieceOffset: game.xPieceOffset, yPieceOffset: game.yPieceOffset, nudge: trayNudge };
		const onCanvas = button?.width ? { left: button.left - rect.left, top: button.top - rect.top, right: button.right - rect.left, bottom: button.bottom - rect.top } : null;
		yPos += pickerRowShift(xPos, yPos, takenPieces.length, metrics, onCanvas); // THE DRAWN ART CLEARS IT, NOT JUST THE SQUARES
	}

	for (let i = 0; i < takenPieces.length; i++) {
		takenPieces[i].x = xPos; // ITS TRAY SQUARE, SO IT CAN BE CLICKED (THE PROMOTION PICKER)
		takenPieces[i].y = yPos;
		const imgArr = takenPieces[i].color && trayImages[takenPieces[i].color]?.[takenPieces[i].type];
		if (!imgArr) { continue; } // NO COLOR OR UNKNOWN TYPE: NOT DRAWN & TAKES NO SQUARE
		drawTakenPiece(takenPieces[i], imgArr);
		if (pickerStep) { yPos += pickerStep; continue; }
		const wideTray = game.widthGreater && !game.currPromotion;
		xPos += wideTray ? -1 : 1; // THE WIDE TRAY FILLS OUTWARD FROM THE BOARD, RIGHT TO LEFT
		if (wideTray && xPos == WIDE_TRAY - 3) { yPos += 1; xPos = WIDE_TRAY; } // WIDE SCREEN: 3 TO A ROW
	}

	const lead = (paramColor == 'w' ? 1 : -1) * materialDiff(board);
	if (lead > 0 && !game.currPromotion) { // +N IN THE TRAY'S NEXT FREE SQUARE, THE PROMOTION PICKER HAS NO COUNT
		ctx.font = `600 ${game.tileHeight * 0.45}px Archivo, "Helvetica Neue", Arial, sans-serif`;
		ctx.fillStyle = "#d9b27a"; // SAME GOLD AS THE BOARD COORDINATES
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(`+${lead}`, (xPos + 0.5) * game.tileWidth + game.xBoardOff + shift, (yPos + trayNudge(yPos) + 0.5) * game.tileHeight + game.yBoardOff);
	}
}
