/*
 *  board.js  --  chess frontend
 *	Puzzle Board
 *	The puzzle page's moves (/puzzles, #135): the opponent's first move slides in, each move of the player's is played on the line
 *	(freeboard/line.js) & sent, the server's answer slides its reply, solves, fails or puts the move back. No page state: the page
 *	runs it on its modules, the tests on stubs
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { newLine, playMove, sans, startFen } = require("../freeboard/line.js");
const { fromUci, playerColor } = require("./rules.js");

const FIRST_MOVE_DELAY = 500; // MS BEFORE THE OPPONENT'S FIRST MOVE SLIDES, SO THE PUZZLE IS SEEN FIRST

/* ---------------------------------------------------------------- */
// Board
/* ---------------------------------------------------------------- */
/**
 * @description The puzzle board on a page's modules
 * @param  {[object]} page [{ game, playMoveSound, refreshData, setMoves, showPosition, countStartPieces, slide(move, onLanded),
 * send(ply, move): Promise of the server's answer (undefined when none), onState(state), wait = setTimeout }]
 * @return {[object]} { preparePuzzle, loadPuzzleBoard, startPuzzle, puzzleMove, showBest }
 */
function createPuzzleBoard({ game, playMoveSound, refreshData, setMoves, showPosition, countStartPieces, slide, send, onState, wait = setTimeout }) {
	let puzzle = null;
	let line = null; // { positions, index }, A NEW OBJECT ON EVERY CHANGE: A LATE ANSWER OR SLIDE COMPARES IT
	let player = "w";
	let best = null; // THE LISTED MOVE (UCI) AFTER A WRONG ONE, FOR showBest
	let failed = false;
	let checking = false; // A MOVE IS WITH THE SERVER: THE NEXT ONE WAITS FOR ITS ANSWER

	/**
	 * @description Puts a line on the board: its moves in the list & the game, its position drawn
	 * @param  {[object]} next [the line]
	 */
	function show(next) {
		line = next;
		const here = next.positions[next.index];
		game.response = { ...game.response, moves: sans(next) };
		setMoves(sans(next), startFen(next));
		showPosition({ fen: here.fen, facing: here.facing, lastMove: here.move ? [here.move.from, here.move.to] : null });
	}

	/**
	 * @description Slides a move of the opponent's, then plays it & hands the board to the player
	 * @param  {[string]} uci
	 */
	function opponentMove(uci) {
		const at = line;
		const move = fromUci(uci);
		slide(move, function () {
			if (line !== at) { return; } // ANOTHER PUZZLE MEANWHILE
			show(playMove(line, move));
			game.opposingMove = false;
			onState({ kind: "play" });
		});
	}

	/**
	 * @description The puzzle to load next, before renderCanvas: startGame draws from it at once
	 * @param  {[object]} next [the server's puzzle: { id, fen, first, ... }]
	 */
	function preparePuzzle(next) {
		puzzle = next;
		line = newLine(next.fen);
		player = playerColor(next.fen);
		best = null;
		failed = false;
		checking = false;
	}

	/**
	 * @description Loads the board for startGame (gameplay/index.js) instead of a game from the server: the player's side at the
	 * bottom, the puzzle's position, locked until the first move. No request, no socket
	 * @return {[boolean]} true [always loads]
	 */
	function loadPuzzleBoard() {
		const here = line.positions[line.index];
		game.response = { status: 200, state: "OPEN", ai: false, clock: null, moves: [], start_params: { fen: puzzle.fen } };
		game.ai = false;
		game.gameOver = false;
		game.result = null;
		game.playerColor = player;
		game.opponentColor = player == "w" ? "b" : "w";
		game.viewColor = player;
		game.flipPending = false;
		game.startPieceCount = countStartPieces(puzzle.fen);
		game.opposingMove = true;
		showPosition({ fen: here.fen, facing: here.facing, lastMove: null });
		return true;
	}

	/**
	 * @description Plays the opponent's first move once the board has been seen
	 */
	function startPuzzle() {
		const at = line;
		wait(function () {
			if (line === at) { opponentMove(puzzle.first); }
		}, FIRST_MOVE_DELAY);
	}

	/**
	 * @description The move picked on the board (validateMove hands it over). A slide's move is played a tick later, once its
	 * frame is drawn (as freeMove does)
	 */
	function puzzleMove() {
		if (checking) { return refreshData(game.response); } // THE BOARD IS LOCKED THEN, THIS IS THE SECOND GUARD
		playMoveSound();
		const move = game.moveObj;
		if (!game.currSlide) { return play(move); }
		game.opposingMove = true;
		const at = line;
		wait(function () {
			if (line === at) { play(move); }
		});
	}

	/**
	 * @description Plays the player's move: shown at once & sent, the answer decides what's next. One that isn't legal puts the
	 * board back & is never sent
	 * @param  {[object]} move [{ from, to, promotion? }]
	 */
	async function play(move) {
		const before = line;
		const next = playMove(before, move);
		if (!next) {
			game.opposingMove = false;
			return refreshData(game.response);
		}
		game.opposingMove = true;
		show(next);
		checking = true;
		let answer;
		try { answer = await send(before.index, move); } catch { } // A send THAT FAILS IS NO ANSWER
		if (line !== next) { return; } // ANOTHER PUZZLE MEANWHILE: THE ANSWER IS THE OLD ONE'S
		checking = false;

		const reply = answer?.correct && answer.reply ? fromUci(String(answer.reply)) : null;
		const unusable = answer?.correct && (reply ? !playMove(next, reply) : !answer.done); // A REPLY THAT CAN'T BE PLAYED, OR NEITHER A REPLY NOR THE END
		if (answer?.status != 200 || answer.serverError || unusable) { // NOT AN ANSWER ON THE MOVE: IT CAN BE TRIED AGAIN
			show(before);
			game.opposingMove = false;
			return onState({ kind: "error", status: unusable ? undefined : answer?.status });
		}
		if (!answer.correct) {
			show(before);
			game.opposingMove = false;
			best = answer.best;
			const noBest = best ? {} : { noBest: true }; // A GUEST ISN'T SENT THE MOVE
			failed = true; // A LATER SOLVE SAYS "Puzzle finished"
			return onState({ kind: "failed", ...noBest });
		}
		best = null;
		if (reply) { return opponentMove(answer.reply); }
		onState(failed ? { kind: "solved", failed: true } : { kind: "solved" });
	}

	/**
	 * @description Plays the right move as the player's: the solution's move for the position on the board, else the one listed after a wrong move
	 * @param  {[array]} solution [optional, the puzzle's moves (UCI), the opponent's first move at 0]
	 */
	function showBest(solution) {
		const uci = solution ? solution[line.index] : best;
		if (!uci || game.opposingMove) { return; }
		failed = true; // A SHOWN MOVE ISN'T THE PLAYER'S SOLVE: THE END READS "Puzzle finished"
		play(fromUci(uci));
	}

	return { preparePuzzle, loadPuzzleBoard, startPuzzle, puzzleMove, showBest };
}

module.exports = { createPuzzleBoard };
