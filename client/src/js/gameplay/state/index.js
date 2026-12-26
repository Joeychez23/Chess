/*
 *  index.js  --  chess frontend
 *	Game State
 *	The game's shared state, one object every gameplay file reads & changes (game.tiles, game.moveObj, ...),
 *	plus the canvas & the two chess.js boards. renderCanvas (gameplay/index.js) fills in the game's settings
 *	(GAME_ID, GAME_URL, ...) when a game opens, everything else starts at the values below
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { Chess } = require("chess.js"); // RULES, LEGAL MOVES & FEN (SAME VERSION AS THE SERVER)
const { setTiles, countStartPieces } = require("../utils/index.js"); // NEW ARRAY OF 64 BLANK TILE STATES, HOW MANY PIECES EACH SIDE STARTED WITH

export const canvas = document.createElement("canvas"); // THE WHOLE GAME IS DRAWN ON THIS
export const ctx = canvas.getContext("2d"); // EVERYTHING IS DRAWN WITH THIS
export const chessInst = new Chess(); // THE BOARD THAT'S DRAWN, LOADED FROM THE SERVER'S FEN
export const validateState = new Chess(); // SCRATCH BOARD, TESTS A MOVE WITHOUT CHANGING chessInst
export const EVAL_BAR_ROOM = 20; // THE EVALUATION BAR & ITS GAP NEXT TO THE BOARD (PX)
export const OVERRIDE_REMOTE_ONLY = false; // TRUE TURNS ON REMOTE-ONLY MODE (ARROW KEYS & ENTER) & THE MOUSE TOGETHER, FOR TESTING

/* ---------------------------------------------------------------- */
// Frames
/* ---------------------------------------------------------------- */
let drawFrame = null; // THE RENDER LOOP, null UNTIL THE GAME STARTS & AFTER IT'S LEFT
let frameRequest = null; // THE FRAME ALREADY ASKED FOR, SO THERE'S ONLY EVER ONE

/**
 * @description Asks the browser for one frame, when it's ready to show it (not at all while the tab is hidden: the frame
 * comes when the tab is shown again). Nothing is asked for when nothing changed, so an idle board does no work
 */
export function requestFrame() {
	if (frameRequest !== null || !drawFrame) { return; }
	frameRequest = requestAnimationFrame(function () {
		frameRequest = null;
		if (drawFrame) { drawFrame(); }
	});
}

/**
 * @description Starts the render loop, it's called for each frame requestFrame() asks for
 * @param  {[function]} renderLoop [draws one frame]
 */
export function startFrames(renderLoop) {
	drawFrame = renderLoop;
	requestFrame();
}

/**
 * @description Stops the render loop, leaving the game
 */
export function stopFrames() {
	drawFrame = null;
	if (frameRequest !== null) { cancelAnimationFrame(frameRequest); frameRequest = null; }
}

let refresh = true; // game.refresh
let currSlide = false; // game.currSlide
let restartSlide = null; // game.restartSlide

/* ---------------------------------------------------------------- */
// Game
/* ---------------------------------------------------------------- */
/**
 * @description Everything more than one part of the game uses. A value that's only used in one place stays a let there
 */
export const game = {
	// GAME & SERVER
	GAME_ID: undefined, // CHANGES WHEN AN AI GAME RESTARTS OR A FRIEND GAME REMATCHES
	GAME_URL: undefined, // CHESS API, "/api/chess" (SET BY renderCanvas)
	PLAYER_ID: undefined, // THIS PLAYER (A GUEST'S PLAYER ID IS THEIR GAME ID)
	REMOTE_ONLY_CONDITIONAL: undefined, // REMOTE-ONLY MODE CONTROLS INSTEAD OF THE MOUSE
	USERNAME: null, // THE SIGNED IN PLAYER'S USERNAME, null FOR A GUEST OR BEFORE ONE IS PICKED (THE 3D MONITOR'S TERMINAL SHOWS IT)
	SIGNED_IN: undefined, // A SIGNED IN PLAYER (NOT A GUEST): RESTART CHANGES THE URL, EXIT LOGS OUT
	readOnly: false, // A BOARD THAT ONLY SHOWS THE GAME (A REPLAY, #100): NO PIECE IS PICKED UP, NO MOVE, AI OR SOCKET (SET BY renderCanvas)
	freeBoard: false, // THE ANALYSIS BOARD (/analysis, #145): BOTH SIDES MOVE WITH chess.js ON ITS LINE (gameplay/freeboard), NO MOVE, AI OR SOCKET REQUEST (SET BY renderCanvas)
	puzzle: false, // THE PUZZLES PAGE (/puzzles, #135): A FREE BOARD WHOSE MOVES THE SERVER CHECKS (gameplay/puzzle) (SET BY renderCanvas)
	stepSlide: false, // THE STEPPER'S SLIDE (replay/index.js go): IT LANDS ON THE STEPPER, NOT AS A MOVE
	cardGame: null, // A CHESS CARDS GAME: { startColor } (Restart keeps it), cards/flow.js RUNS IT & NO CHESS ROUTE GETS ITS ID BUT FORFEIT. NULL IN A CHESS GAME (SET BY renderCanvas)
	moveAudio: undefined, // MOVE SOUND (MADE IN renderCanvas)
	soundOn: true, // THE PLAYER'S SOUND BUTTON, SAVED IN localStorage (SET BY loadSound, CHANGED BY handleSound IN gameplay/menu/index.js)
	response: undefined, // LATEST GAME FROM THE SERVER { game_board, w_knight, b_knight, w_piece, b_piece, player_color, state, ... }
	revert: undefined, // GAME TO GO BACK TO IF A MOVE FAILS
	playerColor: undefined, // 'w' OR 'b'
	viewColor: undefined, // 'w' OR 'b', THE SIDE AT THE BOTTOM OF THE SCREEN: THE PLAYER'S UNTIL THEY PRESS FLIP BOARD (BLACK FLIPS THE BOARD)
	flipPending: false, // FLIP BOARD WAS PRESSED DURING A SLIDE OR A MOVE'S SAVE, THE BOARD FLIPS WHEN IT'S DONE (renderLoop)
	moveSaving: false, // THE PLAYER'S MOVE IS BEING SENT, game.response DOESN'T HAVE IT YET (validateMove)
	opponentColor: undefined, // 'w' OR 'b'
	ai: undefined, // TRUE IN AI GAMES
	aiTurn: false, // TRUE WHEN THE RENDER LOOP SHOULD ASK THE SERVER FOR THE AI'S MOVE
	aiTimer: null, // THE TIMER THAT SETS aiTurn, A TAKEBACK STOPS IT
	moveObj: [null, null], // MOVE BEING PLAYED { from, to, promotion }, THE AI'S ALSO HAS response
	lastOpponentMove: null, // [from, to] OF THE OPPONENT'S LAST MOVE, HIGHLIGHTED BY drawLastMove(), null UNTIL THEY'VE MOVED
	hint: null, // [from, to] OF THE HINT, HIGHLIGHTED BY drawHint() UNTIL THE NEXT MOVE, null WITHOUT ONE
	engineArrow: null, // [from, to] OF THE ENGINE'S BEST MOVE: THE ANALYSIS BOARD'S (freeboard/enginePanel.js, OR ITS LINE UNDER THE POINTER) OR A REPLAY'S REVIEW (replay/index.js), DRAWN BY drawAnnotations() (3D: syncArrow3D(), THE FLAT ARROW), NOT ONE OF THE PLAYER'S annotations
	keyboardTile: null, // { x, y } SCREEN COLUMN & ROW OF REMOTE-ONLY MODE'S SELECT BOX, null BEFORE A KEY IS PRESSED OR WHILE IT'S ON THE MENU BUTTON. THE 3D BOARD RINGS IT (#431)
	traysOnly: false, // 3D IS ON: THE 2D CANVAS LIES OVER THE 3D BOARD & DRAWS ONLY THE TAKEN PIECE TRAYS (gameplay/renderer)
	cards3D: false, // THE 3D ROOM HAS ITS DECK & CARDS: THEY ARE THE PROMOTION PICKER
	cardFocus: null, // THE KEYBOARD'S PROMOTION CARD (INDEX IN queen, rook, bishop, knight ORDER), null FOR NONE
	evalBarShown: false, // THE EVALUATION BAR IS ON SCREEN, THE MOVE LIST MAKES ROOM FOR IT (gameplay/analysis/index.js)
	premove: null, // THE MOVE QUEUED WHILE THE OPPONENT IS TO MOVE (#82): { from, to, promotion } IN BOARD SQUARES, null FOR NONE (gameplay/premove)
	premovePromotion: null, // A PREMOVE'S PAWN MOVE WHILE ITS PROMOTION PICKER IS OPEN: { from, to }, QUEUED WITH THE PIECE THAT'S PICKED (input/keys.js choosePromotion), null OTHERWISE
	annotations: [], // THE PLAYER'S RIGHT-CLICK MARKS & ARROWS { from, to } IN BOARD SQUARES (from == to IS A MARK), DRAWN BY drawAnnotations()
	tiles: setTiles(), // 64 TILE STATES IN SCREEN ORDER (ROW * 8 + COLUMN), FILLED WITH THE PIECE ON EACH SQUARE WHILE DRAWING
	startPieceCount: countStartPieces(), // { w, b } PIECES EACH SIDE STARTED WITH (THE STANDARD SET, OR A SET POSITION'S, setInitialData())
	gameOver: false, // THE SERVER CLOSED THE GAME (CHECKMATE, DRAW OR FORFEIT)
	offline: false, // THE FRIEND GAME'S SOCKET LOST ITS CONNECTION, THE 3D MONITOR SHOWS ITS STILL TEST CARD UNTIL IT'S BACK
	result: null, // ITS RESULT { winner, reason } (showGameOver), THE 3D ROOM'S MONITOR SHOWS IT
	boardReset: false, // TRUE WHILE A NEW BOARD LOADS & ITS PIECES SLIDE HOME (RESTART & REMATCH), STOPS THE NORMAL FRAMES (THE OLD BOARD STAYS ON SCREEN)
	get restartSlide() { return restartSlide; }, // PIECES SLIDING HOME AFTER RESTART & REMATCH: { pieces, startTime } (startRestartSlide)
	set restartSlide(value) { restartSlide = value; if (value) { requestFrame(); } },
	drawScreen: undefined, // DRAWS ONE FRAME, SET BY handleInitialData() FOR THE PLAYER'S COLOR
	get refresh() { return refresh; }, // TRUE DRAWS A FRAME: SETTING IT ASKS THE BROWSER FOR ONE
	set refresh(value) { refresh = value; if (value) { requestFrame(); } },

	// BOARD SIZE (SET BY renderBoard() EVERY FRAME)
	cw: undefined, // CANVAS WIDTH (CSS PIXELS)
	ch: undefined, // CANVAS HEIGHT (CSS PIXELS)
	tileWidth: undefined, // WIDTH OF ONE SQUARE
	tileHeight: undefined, // HEIGHT OF ONE SQUARE
	xBoardOff: undefined, // LEFT OF THE SQUARES (SCREEN COLUMN 0)
	yBoardOff: undefined, // TOP OF THE SQUARES (SCREEN ROW 0)
	xPieceOffset: undefined, // Width of the tile proportionality to the board width (PIECE IMAGES ARE THIS MUCH WIDER THAN A SQUARE, THEY OVERHANG IT)
	yPieceOffset: undefined, // Height of the tile proportionality to the board height (PIECES ARE TALLER THAN A SQUARE)
	widthGreater: undefined, // WIDE SCREEN: TAKEN PIECES GO TO THE RIGHT OF THE BOARD
	portraitBoard: false, // TALL SCREEN (MOBILE)

	// INPUT & THE SELECTED PIECE
	tileX: undefined, // SCREEN COLUMN UNDER THE MOUSE (0 - 7 ON THE BOARD)
	tileY: undefined, // SCREEN ROW UNDER THE MOUSE (0 - 7 ON THE BOARD)
	clickedTile: false, // TILE PICKED UP BY A CLICK (OR A FINISHED DRAG)
	mousedownTile: false, // TILE BEING DRAGGED
	mouseDownTime: null, // WHEN THE FIRST FRAME OF A HELD PIECE WAS DRAWN, null UNTIL THEN (DRAG_HOLD_MS IN gameplay/draw)
	menuToggled: false, // MENU IS OPEN
	opposingMove: false, // TRUE WHILE IT'S NOT THE PLAYER'S TURN, LOCKS THE BOARD
	currPromotion: false, // TRUE WHILE THE PLAYER PICKS THEIR PROMOTION PIECE
	availableMovesData: { piece: null, square: null }, // PIECE & SQUARE availableMoves IS FOR, SO THE MOVES ARE ONLY FOUND ONCE

	// SLIDES
	get currSlide() { return currSlide; }, // TRUE WHILE A PIECE SLIDES TO ITS NEW SQUARE, THE RENDER LOOP KEEPS ASKING FOR FRAMES
	set currSlide(value) { currSlide = value; if (value) { requestFrame(); } },
	slideStart: false, // FIRST FRAME OF A SLIDE, A KNIGHT STOPS FOR 100MS BEFORE ITS HOP
	knightHop: 0, // HOW HIGH A HOPPING KNIGHT IS: 0 ON THE BOARD, 1 AT THE TOP (HALF A SQUARE UP), SET BY handleKnightHop()
	reduceMotion: false, // THE DEVICE ASKS FOR LESS MOTION: PIECES ARE SET WITHOUT SLIDING OR HOPPING (SET & KEPT UP TO DATE BY renderCanvas)

	// TAKEN PIECES
	wPieceCount: { king: 0, queen: 0, bishop: 0, knight: 0, rook: 0, pawn: 0 }, // WHITE PIECES DRAWN THIS FRAME, TAKEN PIECES = START COUNT - THIS
	bPieceCount: { king: 0, queen: 0, bishop: 0, knight: 0, rook: 0, pawn: 0 }, // BLACK PIECES DRAWN THIS FRAME
	wTakenPieces: undefined, // WHITE PIECES THAT WERE TAKEN [{ color, type, x, y }]
	bTakenPieces: undefined, // BLACK PIECES THAT WERE TAKEN

	// WHITE PIECE IMAGES BEING DRAWN (IMAGE NUMBERS, gameplay/sprites/index.js), SET BEFORE EACH DRAW BY setPieceSprites, setKnightSide & handlePawnDirection (draw/pieceSprites.js)
	wKingImg: undefined, // KING IMAGE BEING DRAWN, SET TO THE FRONT OR BACK ONE BEFORE EACH DRAW (setPieceSprites)
	wQueenImg: undefined, // SET WITH wKingImg
	wBishopBlackSqImg: undefined, // SET WITH wKingImg
	wBishopWhiteSqImg: undefined, // SET WITH wKingImg
	wKnightImg: undefined, // KNIGHT IMAGE BEING DRAWN, SET TO THE RIGHT OR LEFT ONE BEFORE EACH DRAW (BOTH WHITE KNIGHTS SHARE IT)
	wRookImg: undefined, // SET WITH wKingImg
	wPawnImg: undefined, // PAWN IMAGE BEING DRAWN, SET TO THE FRONT OR BACK ONE BEFORE EACH DRAW (handlePawnDirection)
	wKingShdw: undefined, // SET WITH wKingImg
	wQueenShdw: undefined, // SET WITH wKingImg
	wBishopShdw: undefined, // SET WITH wKingImg
	wKnightShdw: undefined, // SET WITH wKnightImg
	wRookShdw: undefined, // SET WITH wKingImg
	wPawnShdw: undefined, // SET WITH wPawnImg
	wKingRefl: undefined, // SET WITH wKingImg
	wQueenRefl: undefined, // SET WITH wKingImg
	wBishopRefl: undefined, // SET WITH wKingImg
	wKnightRefl: undefined, // SET WITH wKnightImg
	wRookRefl: undefined, // SET WITH wKingImg
	wPawnRefl: undefined, // SET WITH wPawnImg

	// BLACK PIECE IMAGES BEING DRAWN
	bKingImg: undefined, // KING IMAGE BEING DRAWN, SET TO THE FRONT OR BACK ONE BEFORE EACH DRAW (setPieceSprites)
	bQueenImg: undefined, // SET WITH bKingImg
	bBishopBlackSqImg: undefined, // SET WITH bKingImg
	bBishopWhiteSqImg: undefined, // SET WITH bKingImg
	bKnightImg: undefined, // KNIGHT IMAGE BEING DRAWN, SET TO THE RIGHT OR LEFT ONE BEFORE EACH DRAW (BOTH BLACK KNIGHTS SHARE IT)
	bRookImg: undefined, // SET WITH bKingImg
	bPawnImg: undefined, // PAWN IMAGE BEING DRAWN, SET TO THE FRONT OR BACK ONE BEFORE EACH DRAW (handlePawnDirection)
	bKingShdw: undefined, // SET WITH bKingImg
	bQueenShdw: undefined, // SET WITH bKingImg
	bBishopShdw: undefined, // SET WITH bKingImg
	bKnightShdw: undefined, // SET WITH bKnightImg
	bRookShdw: undefined, // SET WITH bKingImg
	bPawnShdw: undefined, // SET WITH bPawnImg
	bKingRefl: undefined, // SET WITH bKingImg
	bQueenRefl: undefined, // SET WITH bKingImg
	bBishopRefl: undefined, // SET WITH bKingImg
	bKnightRefl: undefined, // SET WITH bKnightImg
	bRookRefl: undefined, // SET WITH bKingImg
	bPawnRefl: undefined, // SET WITH bPawnImg
}

/**
 * @description Draws a frame when the tiles are blank, so a slide can find its piece. A hidden tab draws no frames (requestFrame) & only drawing fills them
 */
export function fillTiles() {
	if (!game.tiles.some(function (tile) { return tile.square; })) { game.drawScreen(); }
}
