/*
 *  board.js  --  chess frontend
 *	Board
 *	What every board's moves share: starting a slide, the move sound & resetting the board to a game from the server. The player's
 *	moves (moves/index.js), the opponent's (moves/opponent.js), the queued premove & the read-only boards use them. The boards that
 *	step through a line (the replay, the analysis board, the puzzles, a spectator's) also draw any position here, slide a step &
 *	set where its slide lands. Requires only the shared state & utils, so any of those files can require it at the top
 *
 */

const { game, chessInst, fillTiles } = require("../state/index.js"); // The game's shared state, the board that's drawn
const { setTiles, squareToTile } = require("../utils/index.js");

/* ---------------------------------------------------------------- */
// Slides
/* ---------------------------------------------------------------- */
/**
 * @description Starts the piece on one square sliding to another (the AI's & a friend's moves, the replay's steps both
 * ways). Any other slide stops. The render loop moves it (stepSlide) & landSlide() (moves/index.js) finishes it
 * @param  {[string]} from [the square the piece is on, "e2"]
 * @param  {[string]} to [where it slides, "e4"]
 */
export function startSlide(from, to) {
	fillTiles();
	for (let i = 0; i < game.tiles.length; i++) {
		const tile = game.tiles[i];
		if (tile.square == from) {
			game.slideStart = true;
			tile.isSliding = true;
			const { x, y } = squareToTile(to, game.viewColor); // The screen column & row of to
			tile.xSlideTo = x;
			tile.ySlideTo = y;
			tile.xDiff = 0; // Pixels moved so far
			tile.yDiff = 0;
			tile.slideStartTime = null; // Its clock starts on its first frame (stepSlide)
		} else if (tile.isSliding) { // Stop any other slide
			tile.isSliding = false;
			tile.xDiff = 0;
			tile.yDiff = 0;
		}
	}
	game.currSlide = true;
	game.refresh = true;
}

/**
 * @description Slides a step on a board that steps through a line (the replay both ways, the analysis board's bot, the puzzle's
 * opponent): it lands on onReadOnlySlide's handler, not as a move (moves/index.js landSlide)
 * @param  {[object]} moveObj [{ from, to, promotion? } or a step back's { from, to, face }, kept as game.moveObj while it slides]
 */
export function slideStep(moveObj) {
	game.moveObj = moveObj;
	game.stepSlide = true; // IT LANDS ON THE STEPPER'S HANDLER, NOT AS A MOVE
	game.opposingMove = true; // NOTHING IS PICKED UP WHILE IT SLIDES
	return startSlide(moveObj.from, moveObj.to);
}

let readOnlyLanded = null; // The replay's landing (onReadOnlySlide)

/**
 * @description What finishes a slide on a read-only board or the analysis board's step (the replay's stepper), instead of sending or saving a move
 * @param  {[function]} handler [handler(index), index = the tile that slid]
 * @return {[function]} before [the handler it replaces, null when there was none]
 */
export function onReadOnlySlide(handler) {
	const before = readOnlyLanded;
	readOnlyLanded = handler;
	return before; // THE ANALYSIS BOARD'S BOT BORROWS THE LANDING FOR ONE SLIDE & GIVES IT BACK (freeboard/index.js slide)
}

/**
 * @description A read-only board's slide (or a step) landed: its handler finishes it (moves/index.js landSlide)
 * @param  {[number]} index [tile that slid]
 */
export function landReadOnly(index) {
	return readOnlyLanded?.(index);
}

/* ---------------------------------------------------------------- */
// Positions
/* ---------------------------------------------------------------- */
/**
 * @description The facing lists of a game from the server (JSON strings) as arrays
 * @param  {[object]} response [game from the server]
 * @return {[object]} facing [{ w_knight, b_knight, w_piece, b_piece } arrays of { from, to }]
 */
export function facingLists(response) {
	return {
		w_knight: JSON.parse(response.w_knight),
		b_knight: JSON.parse(response.b_knight),
		w_piece: JSON.parse(response.w_piece),
		b_piece: JSON.parse(response.b_piece)
	};
}

/**
 * @description Draws any position on the board (a replay's step): its board, which way each piece faces & the last
 * move's highlight. The 2D board reads the facing from game.response, the 3D board follows chessInst & the same lists
 * @param  {[object]} position [{ fen, facing: { w_knight, b_knight, w_piece, b_piece } arrays of { from, to },
 * lastMove: [from, to] or null }]
 */
export function showPosition({ fen, facing, lastMove }) {
	game.response = {
		...game.response,
		game_board: fen,
		w_knight: JSON.stringify(facing.w_knight),
		b_knight: JSON.stringify(facing.b_knight),
		w_piece: JSON.stringify(facing.w_piece),
		b_piece: JSON.stringify(facing.b_piece),
	};
	game.lastOpponentMove = lastMove || null; // The last move's highlight (2D & 3D), either side's on a read-only board
	game.annotations = [];
	game.hint = null;
	refreshData(game.response);
}

/* ---------------------------------------------------------------- */
// Move Sound
/* ---------------------------------------------------------------- */
/**
 * @description Plays the move sound, unless the player turned sound off in the menu
 */
export function playMoveSound() {
	if (!game.soundOn) { return; }
	game.moveAudio.load();
	game.moveAudio.play().catch((err) => { console.log(err) });
}

/* ---------------------------------------------------------------- */
// Move In Flight
/* ---------------------------------------------------------------- */
/**
 * @description Is a piece sliding or the player's move saving? Its tile's place in tiles is held by the code finishing the move
 * & game.response doesn't have a move that's saving, so the board can't flip until it's done
 */
export function moveInFlight() {
	return game.moveSaving || game.currSlide || game.tiles.some(function (tile) { return tile.isSliding; });
}

/* ---------------------------------------------------------------- */
// Refresh Game Data
/* ---------------------------------------------------------------- */
/**
 * @description Refreshes data based on passed in response. Loads its board, clears every tile (selection, drag, slide),
 * closes the promotion picker & draws the next frame. The menu stays as it is, moves still land while it's open
 * @param  {[object]} response [game from the server]
 * @return {[object]} response
 */
export function refreshData(response) {
	try { chessInst.load(response.game_board); }
	catch (err) { console.log(err); } // A board that won't load (a malformed FEN): the old one stays, everything below is still cleared
	game.tiles = setTiles(); // A new tile array, the old one is dropped
	game.clickedTile = false;
	game.mousedownTile = false;
	game.currPromotion = false;
	game.premovePromotion = null; // The picker it was held for closed
	game.currSlide = false;
	game.slideStart = false;
	game.refresh = true;
	game.availableMovesData = { piece: null, square: null }
	return response;
}
