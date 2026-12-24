/*
 *  index.js  --  chess frontend
 *	Layout
 *	Sizes the canvas & the board to the window (large, medium & small boards on wide screens, portrait on phones),
 *	draws the table, board & coordinates under the pieces & works out the squares the rest of the game draws on
 *	(game.xBoardOff, game.tileWidth, ...). Redraws the game when the window is resized
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game, canvas, ctx } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE CANVAS
const { images } = require("../images/index.js"); // THE LOADED IMAGES BY IMAGE NUMBER
const { tableShdw, boardImg, boardShdw, rawBoardImg } = require("../sprites/index.js"); // IMAGE NUMBERS
const { placeMoveList, boardBeside } = require("../movelist/index.js"); // MOVES THE MOVE LIST PANEL TO THE FREE SPACE NEXT TO THE BOARD, & WHERE THE BOARD LEAVES IT ROOM
const { placeEvalBar } = require("../analysis/index.js"); // PUTS THE EVALUATION BAR BESIDE THE BOARD
const { placeClocks } = require("../clock/index.js"); // PUTS THE CHESS CLOCKS ABOVE & BELOW THE BOARD
const { drawBoard } = require("../renderer/index.js"); // DRAWS THE BOARD THAT'S ON (2D OR 3D)
const renderer = require("../renderer/index.js"); // 2D OR 3D, READ AT CALL TIME
const { boardMode, boardLeftRects, propSpots, sheetBoard, PEEK } = require("./boardLeft.js"); // THE 2D LANDSCAPE LAYOUTS: THE BOARD ON THE LEFT & THE PANEL IN THE REST, OR THE BOARD CENTRED & THE PANEL AS THE PEEK SHEET
const { placeTableProps } = require("./tableProps.js"); // THE CANDLE, THE DECK & THE COFFEE ON AN ULTRAWIDE'S SPARE TABLE

const xBoardShadowRatio = 0.985; // NUDGES THE SQUARES RIGHT A LITTLE TO LINE UP WITH THE BOARD IMAGE
const COORD_BORDER_RATIO = 0.285; // SQUARES FROM THE BOARD'S EDGE TO THE MIDDLE OF THE BAND BETWEEN THE BORDER'S GOLD LINES

let bw; // WIDTH OF THE 64 SQUARES (BOARD WITHOUT ITS WOOD BORDER)
let bh; // HEIGHT OF THE 64 SQUARES
let boardWidth; // BOARD IMAGE WIDTH (WITH THE WOOD BORDER)
let boardHeight; // BOARD IMAGE HEIGHT
let xBoardStart; // LEFT OF THE BOARD IMAGE
let yBoardStart; // TOP OF THE BOARD IMAGE

const insetProbe = document.createElement("div"); // ITS PADDING IS THE SAFE AREA (NOTCH, ROUNDED CORNERS, HOME BAR), READ BY safeArea()
insetProbe.style.cssText = "position: fixed; visibility: hidden; pointer-events: none; padding: calc(env(safe-area-inset-top, 0px) + var(--bar-top, 0px)) env(safe-area-inset-right, 0px) calc(env(safe-area-inset-bottom, 0px) + var(--replay-bar-height, 0px) + var(--bar-bottom, 0px) + var(--panel-peek, 0px)) env(safe-area-inset-left, 0px)"; // THE TOP ALSO LEAVES THE BOARD PAGES' BAR & THE BOTTOM THE REPLAY BAR'S STRIP, THE PHONE'S TAB BAR & THE PEEK SHEET (css/nav.css --bar-top & --bar-bottom, css/peekSheet.css --panel-peek, 0 IN 3D)
document.body.appendChild(insetProbe);

let coffeeStartTime = Date.now(); // CLOCK OF THE COFFEE STEAM ANIMATION
let renderCoffeeImg = false; // THE SCREEN IS WIDE ENOUGH FOR THE TABLE PROPS
let mode = "classic"; // THE PAGE'S LAYOUT (pickMode): "classic", "left" OR "sheet"
let modeFor = null; // THE WINDOW SIZE, VIEW & REPLAY BAR THE MODE WAS PICKED FOR

// DEPRECATED: THE OLD TABLE PROPS (COFFEE, CARDS, CANDLE). KEPT BUT NOT SHOWN: tableProps.js HAS THE ONES ON THE PAGE (#634). DON'T BUILD ON THEM
// TABLE PROPS: img2 = IMAGE, shdw = SHADOW, img = STEAM ANIMATION FRAMES (EMPTY, SO NO STEAM)
// !NOTE: THE PROPS ARE NEVER GIVEN A SIZE (A SMALL BOARD SETS IT TO 0), SO THEY DRAW AT 0 x 0 (HIDDEN) RIGHT NOW
let coffeeObj = { img: [], img2: 52, shdw: 53, x: null, y: null, width: null, height: null }
let deckObj = { img: [], img2: 54, shdw: 55, x: null, y: null, width: null, height: null }
let candleObj = { img: [], img2: 56, shdw: 57, x: null, y: null, width: null, height: null }


/* ---------------------------------------------------------------- */
// Draw Board / Set Variables Accordingly
/* ---------------------------------------------------------------- */
/**
 * @description Initializes draw data which sets positions onto the board. Sizes the canvas to the window, picks the
 * board size for the screen shape (large, medium, small or portrait), sizes the menu, draws the table shadow & board,
 * then works out the squares (bw, bh, xBoardOff, yBoardOff, tileWidth, tileHeight). Resets the piece counts for the frame
 * @return {[object]} { clickX, clickY } [pixel position of the square under the mouse, from the board's top left]
 */
export function renderBoard() {
	game.cw = window.innerWidth;
	game.ch = window.innerHeight;
	const layout = pickMode(renderer.currentView() == renderer.VIEWS.THREE_D); // BEFORE safeArea(): ITS CLASSES (boardLeft, boardSheet & peekFallback'S --panel-peek) ARE ON WHEN THE SAFE AREA IS READ. THE TOP BAR STAYS, THE SAFE AREA STARTS UNDER IT (--bar-top)
	const safe = safeArea(); // THE BOARD, ITS TRAYS & THE PROMOTION PICKER FIT & CENTER IN HERE, THE TABLE STILL FILLS THE SCREEN
	if (layout == "left" && document.body.classList.contains("stepsInPanel")) { safe.bottom -= parseFloat(getComputedStyle(document.body).getPropertyValue("--replay-bar-height")) || 0; } // THE STEP BAR SITS IN THE PANEL (layout/dock.js): ITS STRIP UNDER THE BOARD IS THE BOARD'S. pickMode STILL COUNTS IT, SO DOCKING CAN'T FLIP THE MODE
	const cw = game.cw - safe.left - safe.right;
	const ch = game.ch - safe.top - safe.bottom;
	const dpr = Math.min(window.devicePixelRatio || 1, 2); // RENDER AT DEVICE RESOLUTION (CAPPED) SO THE BOARD IS SHARP ON HIGH DPI / MOBILE SCREENS
	canvas.width = Math.round(game.cw * dpr);
	canvas.height = Math.round(game.ch * dpr);
	canvas.style.width = `${game.cw}px`;
	canvas.style.height = `${game.ch}px`;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // ALL DRAWING STAYS IN CSS PIXELS
	game.portraitBoard = cw < ch;
	const rects = layout == "left" ? boardLeftRects(safe.left, safe.top, cw, ch) : null; // THE BOARD ON THE LEFT: NO SIZE LADDER, NO boardBeside
	const board = rects ? rects.board : layout == "sheet" ? sheetBoard(safe.left, safe.top, cw, ch + PEEK) : null; // THE SHEET'S BOARD IS SIZED IN THE AREA WITH THE PEEK'S ROOM, IT LEAVES THE PEEK FREE ITSELF
	if (board) {
		game.portraitBoard = false;
		game.widthGreater = layout == "left"; // NEITHER DRAWS TRAYS ON THE TABLE (draw/taken.js): THE PANEL'S ROWS HOLD THE TAKEN PIECES
		renderCoffeeImg = false;
	}
	let boardPadding = 1.4; // SCREEN SIZE / BOARD SIZE, BIGGER = SMALLER BOARD
	boardWidth = cw / boardPadding;
	boardHeight = (9 * (cw / boardPadding)) / 11; // THE BOARD IMAGE IS 11:9 (WIDE)
	// THE MENU IS SIZED BY CSS (css/nav.css)

	let widthOverHeight, smBoard = false;
	if (canvas.width && !board) { // ASPECT RATIO OF BOARD WITH MARBLE IF CANVAS WIDTH > HEIGHT
		if (cw > ch * (boardPadding - 0.2)) { // LANDSCAPE: THE HEIGHT SIZES THE BOARD
			widthOverHeight = true;
			boardPadding = cw * .5875 > ch ? 1.2 : cw > ch * (boardPadding + 0.215) ? 1.25 : 1.4; // LARGE, MEDIUM OR SMALL BOARD
			smBoard = boardPadding === 1.4;
			renderCoffeeImg = !smBoard;
			game.widthGreater = !smBoard;
			boardHeight = ch / boardPadding;
			boardWidth = (11 * (ch / boardPadding)) / 9;
		} else { // NARROW: THE WIDTH SIZES THE BOARD, TAKEN PIECES GO ABOVE & BELOW IT
			renderCoffeeImg = false;
			game.widthGreater = false;
			if (game.portraitBoard) { // PORTRAIT (MOBILE) BOARD: FILL THE WIDTH, LEAVING HEIGHT FOR THE TAKEN PIECE ROWS ABOVE & BELOW
				boardWidth = Math.min(cw * 0.98, ch * 0.8);
				boardHeight = (9 * boardWidth) / 11;
			}
		}
	}

	xBoardStart = safe.left + (cw - boardWidth) / 2; // DIFFERENCE OF THE X AXIS MARBLE EDGES OF THE BOARD TO JUST THE BOARD
	if (board) {
		({ x: xBoardStart, width: boardWidth, height: boardHeight } = board);
	} else if (!game.portraitBoard) { // FROM 1000PX WIDE THE BOARD MOVES LEFT (& MAYBE SHRINKS) SO THE SIDE PANEL KEEPS ITS COLUMN ON THE RIGHT
		({ x: xBoardStart, width: boardWidth } = boardBeside(safe.left, cw, boardWidth, game.evalBarShown, game.widthGreater));
		boardHeight = (9 * boardWidth) / 11; // THE BOARD IMAGE IS 11:9 (WIDE)
	}
	yBoardStart = safe.top + (ch - boardHeight) / 2; // DIFFERENCE OF THE Y AXIS MARBLE EDGES OF THE BOARD TO JUST THE BOARD

	ctx.drawImage(images[tableShdw].image, 0, 0, game.cw, game.ch); // RENDER TABLE SHDW
	ctx.drawImage(images[boardShdw].image, xBoardStart, yBoardStart, boardWidth, boardHeight); // RENDER BOARD SHADOW
	ctx.drawImage(images[boardImg].image, xBoardStart, yBoardStart, boardWidth, boardHeight); // RENDER BOARD

	bw = (boardWidth - (boardWidth * (images[boardImg].image.naturalWidth - images[rawBoardImg].image.naturalWidth) / images[boardImg].image.naturalWidth)) // THE WIDTH OF THE CHESS BOARD NO MARBLE
	bh = (boardHeight - (boardHeight * (images[boardImg].image.naturalHeight - images[rawBoardImg].image.naturalHeight) / images[boardImg].image.naturalHeight)) // THE HEIGHT OF THE CHESS BOARD NO MARBLE
	game.xBoardOff = xBoardStart + (boardWidth - (bw * xBoardShadowRatio)) / 2; // WHERE THE FIRST TILE OF THE CHESS BOARD STARTS X (FROM THE BOARD, WHICH ISN'T ALWAYS CENTRED)
	game.yBoardOff = safe.top + (ch - bh) / 2; // WHERE THE FIRST TILE OF THE CHESS BOARD STARTS Y
	game.tileWidth = bw / 8;
	game.tileHeight = bh / 8;
	drawCoordinates();

	game.xPieceOffset = bw / 5.75; // PIECE IMAGES ARE A SQUARE PLUS THIS, CENTERED ON THE SQUARE
	game.yPieceOffset = bh / 4.25;
	placeMoveList(xBoardStart + boardWidth, yBoardStart, boardHeight, rects?.panel); // THE PANEL GOES ON THE BOARD'S RIGHT
	placeEvalBar(xBoardStart, yBoardStart, boardHeight, rects?.evalLeft);
	placeClocks(xBoardStart, yBoardStart, boardHeight, boardWidth);
	placeTableProps(rects && propSpots(rects, safe.left, cw, game.tileWidth)); // null IN EVERY OTHER LAYOUT: THEY GO

	const onBoard = (tile) => Math.min(Math.max(tile, 0), 7); // A DRAGGED PIECE STAYS ON THE BOARD: THE EDGE SQUARE NEAREST THE MOUSE
	let clickX = onBoard(game.tileX) * game.tileWidth; // SQUARE UNDER THE MOUSE IN PIXELS
	let clickY = onBoard(game.tileY) * game.tileHeight;
	game.wPieceCount = { king: 0, queen: 0, bishop: 0, knight: 0, rook: 0, pawn: 0 }; // OBJECT STORE OF THE PIECES ON THE BOARD FOR WHITE, COUNTED AS THEY'RE DRAWN (TAKEN = START COUNT - THIS)
	game.bPieceCount = { king: 0, queen: 0, bishop: 0, knight: 0, rook: 0, pawn: 0 }; // OBJECT STORE OF THE PIECES ON THE BOARD FOR BLACK

	if (widthOverHeight) {
		/* Board Extras */
		// !NOTE: THE COFFEE, CARDS & CANDLE ARE NEVER GIVEN A SIZE, SO THEY DRAW AT 0 x 0 (HIDDEN)
		candleObj.y = (yBoardStart);
		if (smBoard) { // SMALL BOARD: NO ROOM FOR THE PROPS
			coffeeObj.height = 0;
			coffeeObj.width = 0;
			deckObj.height = 0;
			deckObj.width = 0;
			candleObj.height = 0;
			candleObj.width = 0;
		}
	}

	if (renderCoffeeImg) { // DEPRECATED (coffeeObj): TABLE PROPS ON WIDE SCREENS
		renderCoffee();
		ctx.drawImage(images[deckObj.shdw].image, deckObj.x, deckObj.y, deckObj.width, deckObj.height);
		ctx.drawImage(images[deckObj.img2].image, deckObj.x, deckObj.y, deckObj.width, deckObj.height);
		ctx.drawImage(images[candleObj.shdw].image, candleObj.x, candleObj.y, candleObj.width, candleObj.height);
		ctx.drawImage(images[candleObj.img2].image, candleObj.x, candleObj.y, candleObj.width, candleObj.height);
	}
	return { clickX, clickY }
}

/**
 * @description Picks the page's layout (layout/boardLeft.js boardMode) & sets its body classes: boardLeft, or boardSheet with peekFallback
 * (its --panel-peek makes placeMoveList turn the panel into the peek sheet). Decided from the safe area with the peek's room added back, so
 * the sheet doesn't decide itself. renderBoard() runs every frame: only the window size, the view & the replay bar change the mode
 * @param  {[boolean]} is3D [the 3D board is on]
 * @return {[string]} "classic", "left" or "sheet"
 */
function pickMode(is3D) {
	is3D ||= document.body.classList.contains("wants3D"); // THE 3D BOARD IS STILL LOADING: ITS PAGE NEVER TAKES A 2D LAYOUT FOR THOSE FRAMES
	const style = getComputedStyle(document.body);
	const key = `${game.cw},${game.ch},${is3D},${style.getPropertyValue("--replay-bar-height")},${style.getPropertyValue("--bar-top")},${style.getPropertyValue("--bar-bottom")},${document.body.classList.contains("panelPeek")},${document.body.classList.contains("wants3D")}`; // ALL THAT CHANGES THE USABLE AREA OR THE ANSWER
	if (key == modeFor) { return mode; }
	modeFor = key;
	const safe = safeArea();
	const peek = parseFloat(style.getPropertyValue("--panel-peek")) || 0; // THE PROBE TOOK IT OFF THE BOTTOM
	const wasSheet = mode == "sheet";
	mode = boardMode(game.cw - safe.left - safe.right, game.ch - safe.top - safe.bottom + peek, is3D, document.body.classList.contains("panelPeek"));
	document.body.classList.toggle("boardLeft", mode != "classic"); // BOTH NEW LAYOUTS: THE CLOCKS & THE TAKEN PIECES ARE DOCKED, THE PICKER IS ON THE BOARD (css/boardLeft.css, layout/dock.js). boardSheet MARKS THE SHEET ONE
	document.body.classList.toggle("boardSheet", mode == "sheet");
	if (mode == "sheet") { document.body.classList.add("peekFallback"); } // THE LAYOUT OWNS IT IN SHEET MODE
	else if (wasSheet) { document.body.classList.remove("peekFallback"); } // THE CLASSIC LAYOUT'S placeMoveList ADDS IT AGAIN ITSELF WHEN IT FINDS NO ROOM
	return mode;
}

/**
 * @description The safe area's insets, 0 on screens without a notch or rounded corners (& browsers without env())
 * @return {[object]} { top, right, bottom, left } [CSS pixels]
 */
function safeArea() {
	const style = getComputedStyle(insetProbe);
	const px = (side) => parseFloat(style[`padding${side}`]) || 0;
	return { top: px("Top"), right: px("Right"), bottom: px("Bottom"), left: px("Left") };
}

/* ---------------------------------------------------------------- */
// Board Coordinates
/* ---------------------------------------------------------------- */
/**
 * @description Draws a - h along the bottom & 1 - 8 up the left of the wood border, centered on their files & ranks,
 * reversed when viewing from black's side. Sized from the squares, so it fits every board renderBoard() picks
 */
function drawCoordinates() {
	const flipped = game.viewColor == 'b';
	const fileY = game.yBoardOff + game.tileHeight * (8 + COORD_BORDER_RATIO);
	const rankX = game.xBoardOff - game.tileWidth * COORD_BORDER_RATIO;
	ctx.font = `400 ${game.tileHeight * 0.3}px "Ortica Linear", Georgia, serif`;
	ctx.fillStyle = "#d9b27a"; // THE BOARD'S GOLD INLAY
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	for (let i = 0; i < 8; i++) {
		ctx.fillText(String.fromCharCode(97 + (flipped ? 7 - i : i)), game.xBoardOff + (i + 0.5) * game.tileWidth, fileY);
		ctx.fillText(flipped ? i + 1 : 8 - i, rankX, game.yBoardOff + (i + 0.5) * game.tileHeight);
	}
}

/* ---------------------------------------------------------------- */
// Render Coffee
/* ---------------------------------------------------------------- */
/**
 * @deprecated the old table props, kept but not shown (coffeeObj)
 * @description Renders steaming coffee to the table. Draws the cup & its shadow, the steam frames (coffeeObj.img) are empty
 * so there's no steam right now
 */
async function renderCoffee() {
	const coffeeAnimateTime = 2000; // 2 SEC TO SHOW EVERY STEAM FRAME
	const eachCoffeeImgTime = coffeeAnimateTime / coffeeObj.img.length // TIME PER FRAME
	const currCoffeeImgIndex = Math.floor(((Date.now() - coffeeStartTime) % coffeeAnimateTime) / eachCoffeeImgTime); // THE STEAM FRAME FOR NOW
	ctx.drawImage(images[coffeeObj.shdw].image, coffeeObj.x, coffeeObj.y, coffeeObj.width, coffeeObj.height);
	ctx.drawImage(images[coffeeObj.img2].image, coffeeObj.x, coffeeObj.y, coffeeObj.width, coffeeObj.height);
	if (currCoffeeImgIndex == coffeeObj.img.length - 1) { coffeeStartTime = Date.now(); } // LAST FRAME: START THE STEAM OVER
};


/* ---------------------------------------------------------------- */
// Resize Window
/* ---------------------------------------------------------------- */
/**
 * @description Redraws the game at the new window size (renderBoard() resizes everything from the window, the 3D board follows its container)
 */
export function handleWindowResize() {
	if (game.boardReset) { return; } // LOADING: THE OLD BOARD STAYS, SLIDING HOME: drawRestartSlide() DRAWS THE NEW SIZE NEXT FRAME
	game.refresh = true;
	try {
		drawBoard();
		game.refresh = false;
	} catch (err) { console.log(err); }
};
