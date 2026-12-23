/*
 *  board.js  --  chess frontend
 *	Free Board
 *	The analysis board's moves (/analysis, #145): both sides are moved with chess.js on the line (freeboard/line.js), nothing is saved,
 *	& only a picked bot's reply is asked for (botReply). The replay's stepper (replay/index.js) shows the line's positions & steps through them. No page state: freeboard/index.js
 *	runs it on the page's modules, the tests on stubs
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { DEFAULT_POSITION } = require("chess.js"); // SAME VERSION AS THE SERVER
const { newLine, playMove, readInput, sans, startFen, isOver } = require("./line.js");
const { settle, lineTo } = require("./tree.js"); // THE SIDE LINES (#574)
const { treeRows } = require("./treeRows.js");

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

/**
 * @description The line under the "Play against" menu: what the picked bot is doing
 * @param  {[object]} state [{ kind: "idle" | "thinking" | "played" | "over" | "failed" | "waiting" (its side is to move & it wasn't asked), name: the bot's, null when the menu is Off,
 * side: the bot's "w" | "b" (only "idle" says it) }]
 * @param  {[function]} t [i18n]
 * @return {[string]} text ["thinking" has no dots: the page draws them]
 */
function botNoteText({ kind, name, side }, t) {
	if (!name) { return t("You move both sides."); }
	if (kind == "thinking") { return t("{name} is thinking", { name }); }
	if (kind == "played") { return t("Your move."); }
	if (kind == "over") { return t("Game over"); }
	if (kind == "failed") { return t("{name} couldn't move. Try again.", { name }); }
	if (kind == "waiting") { return t("{name} to move.", { name }); }
	return t(side == "w" ? "{name} plays White and replies to each of your moves." : "{name} plays Black and replies to each of your moves.", { name });
}

/**
 * @description The bot's button in the phone's peek sheet (movelist/peekSheet.js setAct): shown as the page's #analysisBotMove is
 * @param  {[object]} state [{ kind }: as botNoteText's]
 * @param  {[function]} t [i18n]
 * @return {[object]} { label, target: "analysisBotMove" }, null: no button
 */
function botAct({ kind }, t) {
	if (kind != "failed" && kind != "waiting") { return null; }
	return { label: kind == "failed" ? t("Try again") : t("Move now"), target: "analysisBotMove" };
}

/* ---------------------------------------------------------------- */
// Board
/* ---------------------------------------------------------------- */
/**
 * @description The free board on a page's modules
 * @param  {[object]} page [{ game, playMoveSound, refreshData, setMoves, startSteps(positions, index), setLine(positions, index),
 * onStep(handler), showPosition, countStartPieces, say(text): the load form's message, "" clears it, botLevel(): the "Play against" pick
 * (null: Off), userSide(): the "You play" pick "w" | "b" (read only while a bot is picked), askBot(fen, level), slide(move, onLanded),
 * dropSlide(), onBot(state): botNoteText's state without the name, { kind, side } }]
 * @return {[object]} { prepareFreeBoard, loadFreeBoard, startFreeBoard, currentLine, onLineChange, freeMove, playLineMove, showMove, loadText,
 * botChanged, botMoveNow, botToMove }
 */
function createFreeBoard({ game, playMoveSound, refreshData, setMoves, startSteps, setLine, onStep, showPosition, countStartPieces, say, botLevel = () => null, userSide = () => "w", askBot, slide, dropSlide = () => { }, onBot = () => { } }) {
	let line = newLine(); // { positions, index }, THE STANDARD START UNTIL prepareFreeBoard
	let bottom = "w"; // THE SIDE AT THE BOTTOM WHEN THE BOARD LOADS (prepareFreeBoard)
	const handlers = []; // onLineChange
	let thinking = false; // THE BOT'S REPLY IS BEING ASKED FOR OR IS SLIDING: THE BOARD IS LOCKED
	let quiet = false; // INSIDE quietly: stepped SAYS NOTHING
	const other = (side) => side == "w" ? "b" : "w";
	const turn = () => line.positions[line.index].fen.split(" ")[1]; // THE SIDE TO MOVE AT THE POSITION SHOWN
	const botSide = () => botLevel() === null ? null : other(userSide()); // "w" | "b": THE SIDE THE BOT PLAYS, THE ONE "You play" DIDN'T PICK. null: OFF
	const botsTurn = () => turn() == botSide(); // A BOT IS PICKED & ITS SIDE IS TO MOVE: ITS PIECES ARE LOCKED, EVEN MATED
	const botToMove = () => botsTurn() && !isOver(line); // ...& THE LINE ISN'T OVER: IT CAN BE ASKED
	const note = (kind) => onBot({ kind, side: botSide() }); // WHAT THE BOT IS DOING, FOR THE PAGE
	const rest = () => botToMove() ? "waiting" : "idle"; // WHAT THE NOTE SAYS WHEN NOTHING IS ASKED FOR

	/**
	 * @description Runs a step that is part of a move on the board or the bot's own: what the note says comes from there, not from stepped
	 * @param  {[function]} step
	 */
	function quietly(step) {
		quiet = true;
		step();
		quiet = false;
	}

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
	 * @description Who may pick up pieces. With a bot picked the player is the "You play" side & the board is locked on the bot's turn;
	 * Off, the side to move is "the player", so either side can be picked up. viewColor is apart: the board doesn't turn. Set for the
	 * position shown
	 */
	function setSides() {
		const bot = botSide();
		game.playerColor = bot ? userSide() : turn();
		game.opponentColor = bot || other(turn());
		game.opposingMove = botsTurn();
	}

	/**
	 * @description The stepper showed a position (replay/index.js onStep): it's the line's position now. A step back out of a side line puts
	 * the main moves after it: the stepper gets them & shows the same position again, which comes back here
	 * @param  {[number]} index
	 */
	function stepped(index) {
		const next = settle({ positions: line.positions, index });
		if (next.positions !== line.positions) { return useLine(next); }
		line = next;
		setSides();
		if (thinking) { // A STEP OR A LOAD MEANWHILE WINS: THE REPLY IS DROPPED (line IS A NEW OBJECT), setSides SET THE LOCK FOR THE POSITION SHOWN
			thinking = false;
			dropSlide(); // ITS SLIDE, IF IT HAD STARTED, NO LONGER LANDS HERE
			note(rest());
		} else if (!quiet && botSide()) { // A STEP OR A LOAD WITH A BOT PLAYING: ON ITS TURN IT WAITS TO BE ASKED (botMoveNow), IT NEVER MOVES ON ITS OWN
			note(rest());
		}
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
		setMoves(fields.moves, fields.start_params?.fen, treeRows(next));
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
		setSides();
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
	 * only steps forward, any other starts a side line. One that isn't legal puts the board back. A click or typed move's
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
	 * @description Plays the picked move on the line, or puts the board back. A move for the bot's side is refused: its pieces stay locked
	 * @param  {[object]} move [{ from, to, promotion? }]
	 */
	function play(move) {
		const next = !botsTurn() && playMove(line, move);
		if (!next) {
			game.opposingMove = botsTurn();
			return refreshData(game.response);
		}
		quietly(() => useLine(next));
		if (!botSide()) { return; }
		if (isOver(line)) { return note("over"); } // THE PLAYER MATED OR STALEMATED IT: THE NOTE STOPS SAYING "Your move."
		botReply(); // THE PLAYER'S MOVE ALWAYS LEAVES THE BOT'S SIDE TO MOVE: ITS OWN WAS REFUSED ABOVE
	}

	/**
	 * @description The note's button (Try again after a reply that failed, Move when a step or a load left the bot's side to move):
	 * the bot plays from the position shown. Nothing unless it's the bot's turn there
	 */
	function botMoveNow() {
		if (thinking || !botToMove()) { return; }
		botReply();
	}

	/**
	 * @description The picked bot's reply to the move just made on the board ("Play against", the server picks it as in an AI game:
	 * POST /bot-move). Only the position & the level are sent, nothing the engine panel shows. The board is locked until the reply has
	 * slid in & is played; a step, a load or another pick meanwhile drops it. Only called with the bot to move (botToMove): by play,
	 * after the player's move, or by botMoveNow
	 */
	async function botReply() {
		const level = botLevel();
		const at = line;
		const fen = at.positions[at.index].fen;
		game.opposingMove = true; // NOTHING IS PICKED UP UNTIL THE BOT HAS MOVED
		thinking = true;
		note("thinking");
		let answer;
		try { answer = await askBot(fen, level); } catch { } // A REQUEST THAT FAILS IS NO ANSWER
		if (line !== at) { return; } // ANOTHER POSITION MEANWHILE: stepped OR botChanged ALREADY SET THE LOCK FOR THE POSITION SHOWN
		if (game.stepSlide) { // A STEP IS SLIDING (BACK OR FORWARD WAS PRESSED): IT WINS, ITS LANDING UNLOCKS THE BOARD (stepped)
			thinking = false;
			return note(rest());
		}
		const move = answer?.status == 200 && answer.move && playMove(at, answer.move) ? answer.move : null;
		if (!move) { // NO ANSWER, TOO MANY REQUESTS OR A MOVE THAT ISN'T LEGAL THERE. NEVER ASKED AGAIN ON ITS OWN
			thinking = false;
			setSides();
			return note("failed");
		}
		slide(move, function () {
			if (line !== at) { return; }
			thinking = false; // BEFORE useLine: ITS STEP IS THE BOT'S OWN
			quietly(() => useLine(playMove(at, move)));
			note(isOver(line) ? "over" : "played"); // MATE OR STALEMATE: IT ISN'T THE PLAYER'S MOVE
		});
	}

	/**
	 * @description The "Play against" or "You play" menu changed: a reply on its way is dropped, the sides are set again for the position
	 * shown (locked if the bot's side is to move there) & the note says so
	 */
	function botChanged() {
		if (thinking) {
			thinking = false;
			dropSlide();
			quietly(() => setLine(line.positions, line.index)); // DRAWN AGAIN (A PIECE THAT WAS SLIDING GOES BACK); stepped MAKES line A NEW OBJECT, SO THE LATE ANSWER OR SLIDE IS FOR THE OLD ONE
		}
		setSides();
		note(rest());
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
	 * @description A move of a line that isn't the one shown was picked in the move list: its position, set at once
	 * @param  {[object]} position [one of the tree's, from treeRows]
	 */
	function showMove(position) {
		useLine(lineTo(line, position));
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
		showMove,
		loadText,
		botChanged,
		botMoveNow,
		botToMove,
	};
}

module.exports = { LOAD_MESSAGES, openableGame, analysisLink, botNoteText, botAct, createFreeBoard };
