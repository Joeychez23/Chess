/*
 *  board.js  --  chess frontend
 *	Free Board
 *	The analysis board's moves (/analysis, #145): both sides are moved with chess.js on the line (freeboard/line.js), nothing is sent or
 *	saved. The replay's stepper (replay/index.js) shows the line's positions & steps through them. No page state: freeboard/index.js
 *	runs it on the page's modules, the tests on stubs
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { DEFAULT_POSITION } = require("chess.js"); // SAME VERSION AS THE SERVER
const { newLine, playMove, readInput, sans, startFen } = require("./line.js");

// WHY PASTED TEXT DIDN'T LOAD, BY readInput's error (EACH HAS ITS SPANISH IN i18n/es/game.json)
const LOAD_MESSAGES = {
	invalid: "That isn't a FEN or PGN this board can load.",
	empty: "Paste a FEN or a PGN first.",
	tooLong: "That's too long to load.",
};

/* ---------------------------------------------------------------- */
// Rules
/* ---------------------------------------------------------------- */
/**
 * @description Can a game read from the server be opened on the analysis board? Only a finished one: a game still going is never
 * analysed (the server redirects it first, this is the second guard)
 * @param  {[object]} response [the game from validate(), undefined when there was no answer]
 * @return {[boolean]}
 */
function openableGame(response) {
	return response?.status == 200 && response.state == "CLOSED";
}

/**
 * @description The analysis board's link to a game at a position (the replay bar's Analyze)
 * @param  {[string]} gameId
 * @param  {[number]} ply [the position, 0 = the start]
 * @return {[string]} path ["/analysis/abc?ply=3"]
 */
function analysisLink(gameId, ply) {
	return `/analysis/${encodeURIComponent(gameId)}?ply=${ply}`;
}

/* ---------------------------------------------------------------- */
// Board
/* ---------------------------------------------------------------- */
/**
 * @description The free board on a page's modules
 * @param  {[object]} page [{ game, playMoveSound, refreshData, setMoves, startSteps(positions, index), setLine(positions, index),
 * onStep(handler), showPosition, countStartPieces, say(text): the load form's message, "" clears it }]
 * @return {[object]} { prepareFreeBoard, loadFreeBoard, startFreeBoard, currentLine, onLineChange, freeMove, playLineMove, loadText }
 */
function createFreeBoard({ game, playMoveSound, refreshData, setMoves, startSteps, setLine, onStep, showPosition, countStartPieces, say }) {
	let line = newLine(); // { positions, index }, THE STANDARD START UNTIL prepareFreeBoard
	let bottom = "w"; // THE SIDE AT THE BOTTOM WHEN THE BOARD LOADS (prepareFreeBoard)
	const handlers = []; // onLineChange

	/**
	 * @description The line's moves & start, as a game from the server has them
	 * @param  {[object]} next [the line]
	 * @return {[object]} { moves, start_params } [start_params left out at the standard start]
	 */
	function lineFields(next) {
		const fen = startFen(next);
		return { moves: sans(next), start_params: fen === DEFAULT_POSITION ? undefined : { fen } };
	}

	/**
	 * @description The side to move is "the player", so either side can be picked up. viewColor is apart: the board doesn't turn
	 * @param  {[string]} fen [the position shown]
	 */
	function sideToMove(fen) {
		const turn = fen.split(" ")[1];
		game.playerColor = turn;
		game.opponentColor = turn == "w" ? "b" : "w";
		game.opposingMove = false;
	}

	/**
	 * @description The stepper showed a position (replay/index.js onStep): it's the line's position now
	 * @param  {[number]} index
	 * @param  {[object]} position [line.positions[index]]
	 */
	function stepped(index, position) {
		line = { positions: line.positions, index };
		sideToMove(position.fen);
		for (const handler of handlers) { handler(line); }
	}

	/**
	 * @description Puts a line on the board: its moves in the list & the game, then its position through the stepper
	 * @param  {[object]} next [the line]
	 * @param  {[function]} put [setLine, or startSteps the first time]
	 */
	function useLine(next, put = setLine) {
		line = next;
		const fields = lineFields(next);
		game.response = { ...game.response, ...fields };
		game.startPieceCount = countStartPieces(fields.start_params?.fen); // A SET POSITION CAN START WITH FEWER PIECES, THE MISSING ONES WEREN'T TAKEN
		setMoves(fields.moves, fields.start_params?.fen);
		put(next.positions, next.index);
	}

	/**
	 * @description The line & the side at the bottom the board loads with, before renderCanvas: startGame draws from them at once
	 * @param  {[object]} options [{ line, viewColor: "w" | "b" (a game the player had as black: "b") }]
	 */
	function prepareFreeBoard({ line: start, viewColor = "w" }) {
		line = start;
		bottom = viewColor;
	}

	/**
	 * @description Loads the board for startGame (gameplay/index.js) instead of a game from the server: the prepared side at the
	 * bottom, the line's position. No request, no socket
	 * @return {[boolean]} true [always loads]
	 */
	function loadFreeBoard() {
		const here = line.positions[line.index];
		game.response = { status: 200, state: "OPEN", ai: false, clock: null, ...lineFields(line) };
		game.ai = false;
		game.gameOver = false;
		game.result = null;
		game.viewColor = bottom; // FLIP BOARD STILL TURNS IT, A LOAD KEEPS IT
		game.flipPending = false;
		game.startPieceCount = countStartPieces(game.response.start_params?.fen);
		sideToMove(here.fen);
		showPosition({ fen: here.fen, facing: here.facing, lastMove: here.move ? [here.move.from, here.move.to] : null });
		return true;
	}

	/**
	 * @description Starts the board on a line once the game has started: the stepper's bar, keys & move list clicks
	 * @param  {[object]} options [{ line }]
	 */
	function startFreeBoard({ line: start }) {
		onStep(stepped);
		useLine(start, startSteps);
	}

	/**
	 * @description The move picked on the board (validateMove hands it over): played on the line, never sent. The move already next
	 * only steps forward, any other drops the moves after it. One that isn't legal puts the board back. A click or typed move's
	 * slide lands halfway through drawing a frame (gameplay/draw), so it's played a tick later, once that frame is done (like the
	 * replay's landStep): played now, the rest of the frame would draw the old board on the new tiles & no new frame would come
	 */
	function freeMove() {
		playMoveSound();
		const move = game.moveObj;
		if (!game.currSlide) { return play(move); }
		game.opposingMove = true; // NOTHING IS PICKED UP UNTIL IT'S PLAYED
		const at = line;
		setTimeout(function () {
			if (line === at) { play(move); } // A LOAD OR A STEP MEANWHILE WINS
		});
	}

	/**
	 * @description Plays the picked move on the line, or puts the board back
	 * @param  {[object]} move [{ from, to, promotion? }]
	 */
	function play(move) {
		const next = playMove(line, move);
		if (!next) {
			game.opposingMove = false;
			return refreshData(game.response);
		}
		useLine(next);
	}

	/**
	 * @description Plays a move on the line without a slide (the engine panel's line)
	 * @param  {[object]} move [{ from, to, promotion? }]
	 * @return {[boolean]} played [false: not legal at the position shown, nothing changed]
	 */
	function playLineMove(move) {
		const next = playMove(line, move);
		if (!next) { return false; }
		playMoveSound();
		useLine(next);
		return true;
	}

	/**
	 * @description Pasted FEN or PGN: a new line at its last position, or the line stays & the message says why
	 * @param  {[string]} text
	 * @return {[boolean]} loaded
	 */
	function loadText(text) {
		const read = readInput(text);
		if (read.error) {
			say(LOAD_MESSAGES[read.error]);
			return false;
		}
		say("");
		useLine(read.line);
		return true;
	}

	return {
		prepareFreeBoard,
		loadFreeBoard,
		startFreeBoard,
		currentLine: function () { return line; },
		onLineChange: function (handler) { handlers.push(handler); },
		freeMove,
		playLineMove,
		loadText,
	};
}

module.exports = { LOAD_MESSAGES, openableGame, analysisLink, createFreeBoard };
