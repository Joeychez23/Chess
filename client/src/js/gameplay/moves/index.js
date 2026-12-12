/*
 *  index.js  --  chess frontend
 *	Moves
 *	Loads the game from the server (setInitialData), sends the player's moves (validateMove) & finishes the AI's & a
 *	friend's once their slide lands (updateOpponentStateSlide). A friend's move arrives over the socket (the move event,
 *	checkOpponentMove). Both are in opponent.js.
 *	refreshData (board.js, with startSlide & the move sound) resets the board to a game from the server. The requests themselves are in gameplay/validate/index.js
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
// The game's shared state, the board that's drawn & the scratch board
const { game, chessInst, fillTiles } = require("../state/index.js");
const { validate, getGame, newGuestAiGame, getWatchGame } = require("../validate/index.js"); // Requests to the chess server (/api/chess)
const { playAi } = require("../ai/index.js");
const { giveAiTurn, aiTurnAfter } = require("../ai/turn.js"); // The AI's turn: now, or after a wait
const { setTiles, countStartPieces } = require("../utils/index.js");
const { showGameOver, syncDrawOffer } = require("../menu/offers.js");
const { showStatus, clearStatus, MESSAGE_TIME } = require("../status/index.js"); // The message area on the play page
const { noAnswer } = require("../status/answer.js"); // No usable answer: the network or a 5xx
const { t } = require("../../i18n/index.js"); // The player's language (i18n/es/game.json)
const { showBot, sayLine } = require("../bots/say.js"); // The AI's bot beside the board
const { setMoves, addMove, showOpening } = require("../movelist/index.js"); // The move list panel & the opening under it
const { clearPremove, canPremoveNow } = require("../premove/index.js"); // Throws the queued premove away (it requires this file only when it plays one)
const { carriedPick } = require("../premove/clicks.js");
const { trackMove } = require("./facing.js"); // Keeps the knight & piece lists in step with a move until the server's come back
// The move sound, resetting the board, a read-only board's position & its landing: shared with opponent.js & the boards that step a line
import { playMoveSound, refreshData, showPosition, facingLists, landReadOnly } from "./board.js";
import { setLastOpponentMove, updateOpponentStateSlide, checkOpponentMove } from "./opponent.js";

/* ---------------------------------------------------------------- */
// Set Initial Board Data
/* ---------------------------------------------------------------- */
/**
 * @description Sets initial data. Gets the game from the server & sets the player's color & the board.
 * Guests get a new AI game first if they don't have one. If it's the AI's turn its move is asked for here & slid in by
 * renderLoop()
 * @param  {[object]} loaded [the game when a takeback's answer already has it: a read right after the save could return the
 * old board. Left out = gets it from the server]
 * @return {[boolean]} false [the game couldn't be loaded]
 */
export async function setInitialData(loaded) {
	clearPremove(); // A new board (reload, restart, rematch, a takeback): never played into it
	game.premovePromotion = null; // & a premove's picker held for the old board
	if (!loaded && game.PLAYER_ID === game.GAME_ID && game.PLAYER_ID && game.GAME_ID) { // A guest (a guest's player id is their game id)
		game.response = await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID);
		if (!game.response?.game_board) { // No game yet: a new game against the AI
			game.response = await newGuestAiGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID);
		}
	}
	game.response = loaded || await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID);
	game.playerColor = game.response?.player_color || null;
	if (!loaded) { game.viewColor = game.playerColor; } // A new game starts from the player's side, a takeback stays flipped
	game.flipPending = false;
	setMoves(game.response?.moves, game.response?.start_params?.fen); // A new game (restart & rematch) starts the list over
	showOpening(game.response?.opening);
	if (game.response?.status == 200) {
		game.opponentColor = game.response?.opponent_color || false;
		chessInst.load(game.response.game_board); // The board to draw
		// A set position can start with fewer pieces, the missing ones weren't taken
		game.startPieceCount = countStartPieces(game.response.start_params?.fen);
		setLastOpponentMove();
		syncDrawOffer(game.response);
		game.annotations = []; // A new game (restart & rematch) starts without the old one's marks & arrows
		game.hint = null; // & its hint
		// A new game or a restart, not a reload mid-game or a takeback
		const isNewGame = !loaded && game.response.state != "CLOSED" && !game.response.moves?.length;
		// Not awaited, the game doesn't wait for the levels
		showBot(game.GAME_URL, game.response).then(() => { if (isNewGame) { sayLine("start"); } });
		if (game.response.state == "CLOSED") { // The game is over (checkmate, draw or forfeit)
			game.ai = game.response.ai;
			showGameOver(game.response, true); // Already over when it loaded, the bot doesn't speak
			return;
		}

		game.opposingMove = chessInst.turn() != game.playerColor; // The board is locked on the opponent's turn
		if (game.response.ai) {
			game.ai = true;
			if (game.opponentColor == chessInst.turn()) { // Play the AI's move
				try {
					// The server picks & saves the AI's move (renderLoop asks again, gets the same move & slides it in)
					game.moveObj = await playAi(game.GAME_URL, game.GAME_ID);
				} catch (err) { // renderLoop keeps asking, the game still opens
					console.log(err);
					showStatus("ai", t("The AI isn't answering. Trying again…"));
				}
				game.tiles = setTiles();
				giveAiTurn();
				return;
			}

		}
	} else {
		console.log(game.response?.message || "The game didn't load");
		showStatus("server", t("The game couldn't be loaded. Reload the page to try again."));
		return false;
	}
}

/* ---------------------------------------------------------------- */
// Read-Only Board
/* ---------------------------------------------------------------- */
/**
 * @description Loads the game for a board that only shows it (a replay, or a spectator's game from white's side, game.watching): the player's side at the bottom, the move list,
 * the opening & the bot, then the saved board with its facing & last move. The board stays locked, no move, AI or socket
 * request is made
 * @return {[boolean]} loaded [false: the game couldn't be loaded, the message area says so]
 */
export async function loadReadOnly() {
	game.response = game.watching ? await getWatchGame(game.GAME_URL, game.GAME_ID)
		: await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID);
	if (game.response?.status != 200) {
		console.log(game.response?.message || "The game didn't load");
		showStatus("server", t("The game couldn't be loaded. Reload the page to try again."));
		return false;
	}
	const response = game.response;
	game.playerColor = response.player_color;
	game.viewColor = response.player_color; // The player's side at the bottom, flip board still works
	game.opponentColor = response.opponent_color;
	game.ai = Boolean(response.ai);
	game.opposingMove = true; // Nothing can be picked up
	game.flipPending = false;
	// A set position can start with fewer pieces, the missing ones weren't taken
	game.startPieceCount = countStartPieces(response.start_params?.fen);
	game.gameOver = response.state == "CLOSED";
	game.result = game.gameOver ? { winner: response.winner, reason: response.reason } : null; // The 3D room's monitor shows it
	setMoves(response.moves, response.start_params?.fen);
	showOpening(response.opening);
	showBot(game.GAME_URL, response); // Not awaited, no line is said
	showPosition({
		fen: response.game_board,
		facing: facingLists(response),
		lastMove: response.prev_move?.length == 2 ? response.prev_move : null
	});
	return true;
}

/* ---------------------------------------------------------------- */
// Slide Landing
/* ---------------------------------------------------------------- */
/**
 * @description A slide landed (gameplay/draw): a read-only board's goes to its handler, the player's move is sent, the
 * opponent's is finished
 * @param  {[number]} index [tile that slid]
 */
export async function landSlide(index) {
	if (game.readOnly || game.stepSlide) { return landReadOnly(index); } // THE ANALYSIS BOARD'S STEPS LAND ON THE STEPPER TOO (board.js onReadOnlySlide)
	if (game.tiles[index].color == game.playerColor) { return updateUserStateSlide(index); }
	if (game.tiles[index].color == game.opponentColor) { return updateOpponentStateSlide(index); }
}

/* ---------------------------------------------------------------- */
// On User Slide Complete
/* ---------------------------------------------------------------- */
/**
 * @description Updates data for user slide completion, starts ai slide if ai is active. A pawn reaching the last rank opens
 * the promotion picker instead (the move is sent once a piece is picked in handleCanvasClick), any other move is sent now
 * @param  {[number]} index [tile that slid]
 */
export async function updateUserStateSlide(index) {
	try {
		game.tiles[index].xSlideTo = 0;
		game.tiles[index].ySlideTo = 0;
		if (game.moveObj.promotion && !game.moveObj.typed) { // Open the promotion picker (a typed move already chose its piece)
			game.currPromotion = true;
			game.refresh = true;
			return;
		}

		await validateMove();
		game.tiles[index].isSliding = null;
	} catch (err) {
		console.log(err);
		game.currSlide = false;
		return refreshData(game.response);
	}
}

/* ---------------------------------------------------------------- */
// Validates User Move
/* ---------------------------------------------------------------- */
/**
 * @description Validates user move post slide or drag/drop then starts ai slide. Plays the move sound, moves the piece on
 * the local board, knight list & piece list, sends the move (PUT) & loads the server's board. AI games give the AI its
 * turn half a second later, friend games wait for the socket. A move the server turns down goes back to revert & the
 * player is told (moveFailed)
 */
export async function validateMove() {
	if (game.puzzle) { return require("../puzzle/index.js").puzzleMove(); } // THE PUZZLES PAGE: CHECKED BY THE SERVER ON ITS OWN ROUTE, BEFORE THE FREE BOARD'S LINE
	if (game.freeBoard) { return require("../freeboard/index.js").freeMove(); } // THE ANALYSIS BOARD: PLAYED ON ITS LINE, NEVER SENT. REQUIRED HERE: freeboard REACHES THIS FILE
	try {
		playMoveSound();
		game.revert = { ...game.response }; // Go back to this if the server says no (a copy: the lists below change response)
		game.opposingMove = true; // Lock the board
		const moveObj = game.moveObj;
		const playedMove = chessInst.move(moveObj); // The local board first so it draws right away (throws if it's not legal)
		for (let i = 0; i < game.tiles.length; i++) { // Every piece down: a dropped promotion's pawn stays picked up until here
			game.tiles[i].isClicked = false;
			game.tiles[i].isMousedown = false;
			// The landing square keeps the tap's hover (touch never clears it), which drew the landed piece see through until the save came back
			game.tiles[i].isHovering = false;
		}
		game.clickedTile = false;
		game.mousedownTile = false;
		game.annotations = []; // Any move clears the marks & arrows
		game.hint = null; // & the hint
		trackMove(game.response, game.playerColor, moveObj, chessInst); // Keep the local knight & piece lists in step until the server's come back

		let moveResponse;
		game.moveSaving = true; // game.response still has the old board, flip board waits (handleFlip)
		try { // The server checks & saves the move (PUT)
			moveResponse = await validate(game.GAME_URL, game.GAME_ID, game.PLAYER_ID, [moveObj.from, moveObj.to], moveObj.promotion);
		} finally { // The next frame does a flip that waited (flipWhenDone)
			game.moveSaving = false;
			game.refresh = true;
		}
		if (moveResponse?.status != 200) { return moveFailed(moveResponse); } // Turned down or no answer: back to the old board

		chessInst.load(moveResponse.game_board); // The server's board
		game.response = moveResponse;
		syncDrawOffer(moveResponse); // This move ended any offer
		addMove(playedMove.san); // Only now: the server could have turned it down
		showOpening(game.response.opening);
		clearStatus("move");
		clearStatus("server");

		game.currSlide = false;
		if (game.response.state == "CLOSED") { // Checkmate or draw
			showGameOver(game.response);
			return;
		}

		const held = game.tiles.find((tile) => tile.isClicked)?.square; // A piece picked up during the save stays picked up (keepPick)
		if (game.ai) {
			game.tiles = await setTiles();
			game.clickedTile = false; // A piece picked up or dragged during the save was on the old tiles
			game.mousedownTile = false;
			game.refresh = true;
			keepPick(held);
			game.aiTimer = aiTurnAfter(500); // The AI moves half a second later (renderLoop)
			return;
		}
		else { // A friend game: the socket says when they move
			const response = refreshData(game.response);
			keepPick(held);
			return response;
		}
	} catch (err) {
		console.log(err);
		clearPremove(); // Queued on top of a move that never went through
		game.opposingMove = false;
		game.mousedownTile = false;
		game.clickedTile = false;
		return refreshData(game.revert);
	}
}

/**
 * @description The piece the player picked up while their move saved is picked up again on the new tiles, when a premove can be queued
 * @param  {[string]} held [the held piece's square on the old tiles, or none]
 */
function keepPick(held) {
	// shortcut: only a clicked piece is carried, a drag in progress (mousedownTile) is still dropped; carry it too if players report it
	fillTiles(); // The new tiles get their squares on a draw
	const tile = carriedPick({ tiles: game.tiles, square: held, playerColor: game.playerColor, canPremove: canPremoveNow() }); // Asked after the replacement: the old slid tile still slides
	if (!tile) { return; }
	tile.isClicked = true;
	game.clickedTile = tile;
	game.refresh = true;
}

/**
 * @description The server turned a move down or didn't answer: says so & goes back to the board from before the move,
 * ready for the next try, then checks the server's game in case this board is behind it
 * @param  {[object]} response [from validate/index.js]
 * @return {[object]} the old game
 */
function moveFailed(response) {
	console.log(response?.message || "Move failed: no answer from the server");
	if (noAnswer(response)) { // Stays until a request works
		showStatus("server", t("The server isn't answering. The board was reset. Try your move again."));
	}
	else { showStatus("move", t("That move wasn't accepted. The board was reset."), MESSAGE_TIME); }
	game.response = game.revert; // The failed answer has no board
	clearPremove(); // Queued on top of the move that was turned down
	game.opposingMove = false;
	game.mousedownTile = false;
	game.clickedTile = false;
	const reset = refreshData(game.revert);
	checkOpponentMove(); // A lost answer may hide a saved move, & a refusal can mean this board is behind the server's: catch up on its game (#640)
	return reset;
}

/* ---------------------------------------------------------------- */
// Revert Unfinished Move
/* ---------------------------------------------------------------- */
/**
 * @description The menu is opening: a move that isn't finished goes back to the last server board. That's a picked up or
 * dragged piece, an open promotion picker or the player's pawn sliding to the last rank (no piece is chosen yet). In a
 * Chess Cards game the card being played goes down.
 * Any other slide of the player's lands & is sent, the click committed it. A move already sent & the opponent's slides stay.
 * On the opponent's turn a piece picked up for a premove or a premove's open picker goes down & the board stays locked (a queued
 * premove stays).
 * !NOTE: opposingMove is also true during the player's own slide, so the sliding piece's color says whose slide it is
 */
export function revertUnfinishedMove() {
	if (game.readOnly || game.stepSlide) { return; } // Nothing of the player's is unfinished, a replay's (or the analysis board's) step lands as it is
	// A Chess Cards game: the card being played goes down (& its promotion cards go back).
	// Required here, not at the top: flow.js reaches the menu, which requires this file
	if (game.cardGame) { return require("../cards/flow.js").putDown(); }
	if (chessInst.turn() !== game.playerColor) { return putDownPremove(); }
	// The turn check: a move being saved isn't the player's turn (validateMove puts its piece down too)
	const heldPiece = !game.opposingMove && (game.clickedTile || game.mousedownTile);
	const promotionSlide = game.currSlide && game.moveObj.promotion && !game.moveObj.typed
		&& game.tiles.some(function (tile) { return tile.isSliding && tile.color == game.playerColor; });
	if (!heldPiece && !game.currPromotion && !promotionSlide) { return; }
	game.opposingMove = false; // Still the player's turn
	refreshData(game.response);
}

/**
 * @description The opponent's turn: a piece held for a premove goes back to its square & a premove's open picker closes. Not
 * refreshData: the opponent's move may be sliding in, & the board stays locked
 */
function putDownPremove() {
	if (!game.clickedTile && !game.mousedownTile && !game.currPromotion) { return; }
	for (let i = 0; i < game.tiles.length; i++) {
		game.tiles[i].isClicked = false;
		game.tiles[i].isMousedown = false;
	}
	game.clickedTile = false;
	game.mousedownTile = false;
	game.currPromotion = false;
	game.premovePromotion = null; // The picker it was held for closed
	game.refresh = true;
}
