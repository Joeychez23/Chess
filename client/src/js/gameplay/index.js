/*
 *  index.js  --  chess frontend
 *	Gameplay
 *	Starts a game on the play page: renderCanvas() sets up the canvas & starts the game once its images are in, startGame()
 *	loads it, joins a friend game's socket room, starts the render loop & adds the listeners & renderLoop() draws a frame when
 *	something changed (or asks the server for the AI's move). The rest of the game is in the files next to this one:
 *	state (the shared game object), images & sprites (loading & image numbers), layout (board size), draw (each frame),
 *	animate (knight hop, slide home), input (mouse, touch, remote-only mode), moves (server moves & the socket's), menu (menu & game over),
 *	status (the message area for refused moves & connection problems), movelist (the panel of the game's moves), movebox (typed moves),
 *	analysis (the hint & the evaluation bar), monitor (the 3D room's monitor: its data, actions & what it hides).
 *	Moves are checked locally with chess.js, then saved by the chess server (validate/index.js)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
// The game's shared state (game.tiles, game.moveObj, ...), the canvas & the chess.js boards
const { game, canvas, chessInst, validateState, startFrames, requestFrame, OVERRIDE_REMOTE_ONLY } = require("./state/index.js");
const { playAi } = require("./ai/index.js"); // Asks the server for the AI's move
const { giveAiTurn } = require("./ai/turn.js"); // & its turn again after no answer
// What the AI's bot says about its move & the face the 3D room's monitor makes at it
const { momentFor } = require("./bots/index.js");
const { sayLine } = require("./bots/say.js"); // & says it beside the board
const { imageProgress } = require("./images/index.js"); // How many of the game's images have loaded (0 - 1)
const { tableBackground } = require("./themes/index.js"); // The theme's table behind the board, over Classic's
const { handleWindowResize } = require("./layout/index.js");
const { handleInitialData } = require("./draw/index.js");
const { setUpBar } = require("./menu/boardBar.js"); // The board pages' bar, a member's or a guest's links, & what the menu keeps beside it
const { setTakenPieceArr } = require("./draw/taken.js"); // The taken piece trays
const { drawRestartSlide } = require("./animate/index.js"); // One frame of the pieces sliding home after restart & rematch
const {
	handleCanvasClick, handleMouseMove, handleMouseDown, handleMouseUp,
	handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel, handleHandKey
} = require("./input/index.js");
const { handleKeyPress, handleCardKey, handleEscapeKey } = require("./input/keys.js"); // The keyboard & remote-only mode
const { setInitialData, loadReadOnly } = require("./moves/index.js"); // Loads the game from the server (to play, or read-only)
const { startSlide } = require("./moves/board.js"); // Slides the AI's move in
const { dropPremovePicker } = require("./premove/clicks.js"); // Closes a premove's open promotion picker when the AI's move starts to slide in
const { startCards } = require("./cards/flow.js"); // A Chess Cards game runs there instead
const { getCardsGame } = require("./cards/api.js"); // & loads from the card routes
const { listenersFor } = require("./input/modes.js"); // Which listeners go on: the mouse, remote-only mode or the read-only board
const { loadFreeBoard } = require("./freeboard/index.js"); // The analysis board loads its line instead of a game
const { loadPuzzleBoard } = require("./puzzle/index.js"); // & the puzzles page its puzzle
const {
	addMenuListeners, handleResume, handleSound, loadSound, loadView, watchViewWords, showView, handleView, handleResetView, handleFlip, flipWhenDone,
	handleDownloadPgn, handleHint, handleTakeback, handleDeclineTakeback, handleOfferDraw, handleDeclineDraw, handleRestart,
	handleCancelRematch, handleLeave, handleExit, socketHandlers, showReadOnlyMenu, handleWatchLink
} = require("./menu/index.js"); // The menu buttons' handlers & the friend game socket's handlers
const { joinGame } = require("../socket/index.js"); // Friend games: the server pushes moves, forfeits & rematches
const { showStatus, showRetry, clearStatus, MESSAGE_TIME } = require("./status/index.js"); // The message area on the play page
const { t } = require("../i18n/index.js"); // The player's language (i18n/es/game.json)
const { loadMoveList, addMoveListListeners } = require("./movelist/index.js");
const { addMoveBoxListeners } = require("./movebox/index.js"); // The box for typed moves
const { loadEvalBar, handleEvalBar } = require("./analysis/index.js");
const { startMonitor } = require("./monitor/index.js"); // The 3D room's monitor: its data, actions & hide rules
// Picks the 2D canvas or the 3D board, the only place that knows which is on
const { drawBoard, VIEWS, addBoardListener, stopMotion3D, whenDrawn3D, can3D } = require("./renderer/index.js");
// Switches mid-game (the 3D board is downloaded the first time, its own "three" chunk)
export { setView, currentView, VIEWS } from "./renderer/index.js";
const main = document.querySelector("#main"); // The canvas is added here
const optBtn = document.getElementById("optBtn"); // Menu button (3 lines, top right), opens the menu
const optResumeBtn = document.getElementById("optResume");
const optSoundBtn = document.getElementById("optSound");
const optFlipBtn = document.getElementById("optFlip");
const optPgnBtn = document.getElementById("optPgn");
const optRestartBtn = document.getElementById("optRestart"); // Forfeit, then restart (AI games) or rematch (friend games)
const optHomepageBtn = document.getElementById("optHome");
const optSettingsBtn = document.getElementById("optSettings");
const optExitBtn = document.getElementById("optExit");
let aiThinking = false; // True while the server picks the AI's move

/* ---------------------------------------------------------------- */
// Render Canvas
/* ---------------------------------------------------------------- */
/**
 * @description Starts a game: adds the canvas to main & starts the game (startGame) once the images are loaded.
 * The rest of the game is in the files next to this one (see the top of this file), the state they share is game (gameplay/state/index.js)
 * @param  {[object]} playerData [{ GAME_URL, GAME_ID, PLAYER_ID, REMOTE_ONLY_CONDITIONAL, SIGNED_IN, VIEW, READ_ONLY,
 * WATCH, CARD_GAME, FREE_BOARD, PUZZLE }. REMOTE_ONLY_CONDITIONAL = remote-only mode's controls instead of the mouse. VIEW = VIEWS.THREE_D to start
 * on the 3D board (left out: the player's saved view, loadView). READ_ONLY = a board that only shows the game (a replay):
 * no piece is picked up, no move or AI request is sent & no socket is opened. WATCH = a spectator's read-only board (/watch/:gameId,
 * watch/index.js opens its socket). CARD_GAME = a Chess Cards game's
 * { startColor }: cards/flow.js plays it, not chess.js. FREE_BOARD = the analysis board: both sides move on its line (gameplay/freeboard),
 * no move, AI or socket request. PUZZLE (with FREE_BOARD) = the puzzles page: its moves go to gameplay/puzzle, which the server checks]
 * @return {[Promise<object|false>]} [the game (game.response) once it's started, false when it couldn't be loaded]
 */
export async function renderCanvas(playerData) {
	game.GAME_URL = playerData.GAME_URL; // The game's constants
	game.PLAYER_ID = playerData.PLAYER_ID;
	game.REMOTE_ONLY_CONDITIONAL = playerData.REMOTE_ONLY_CONDITIONAL;
	game.USERNAME = playerData.USERNAME || null; // The signed in player's username (null: a guest, or none picked yet), the 3D monitor's terminal names them by it
	game.SIGNED_IN = playerData.SIGNED_IN; // A signed in player (not a guest): restart changes the URL, exit logs out
	game.GAME_ID = playerData.GAME_ID; // Changes when an AI game restarts or a friend game rematches
	game.readOnly = Boolean(playerData.READ_ONLY); // A replay: the board only shows the game
	game.watching = Boolean(playerData.WATCH); // A spectator (#104): read-only too, the game comes from the watch route
	game.cardGame = playerData.CARD_GAME || null; // Chess Cards: the card routes & cards/flow.js, not the chess ones
	game.freeBoard = Boolean(playerData.FREE_BOARD); // The analysis board: nothing is sent
	game.puzzle = Boolean(playerData.PUZZLE); // The puzzles page: a free board whose moves the server checks

	optBtn.style.display = "flex";

	canvas.id = "canvas";

	game.cw = (canvas.width = window.innerWidth); // Canvas width (CSS pixels)
	game.ch = (canvas.height = window.innerHeight); // Canvas height (CSS pixels)
	game.moveAudio = new Audio(`${process.env.CHESS_ASSETS_URL}/audio/piece-jump.mp4`); // The move sound
	loadSound(); // The player's saved sound on / off
	loadMoveList(); // The player's saved move list open / collapsed
	loadEvalBar(); // The player's saved evaluation bar on / off

	dressCanvas();


	/* ---------------------------------------------------------------- */
	// Check Image Loaded
	/* ---------------------------------------------------------------- */
	/**
	 * @description If all images are loaded start game. Checks every 100ms (Home already loaded them, so they come from the browser cache)
	 */
	return new Promise(function (resolve) {
		const startGameCheck = setInterval(async function () {
			if (imageProgress() == 1) { // Every image preloadImages() started is in (the play page starts them before renderCanvas)
				clearInterval(startGameCheck); // Before the await, or it would start the game again every 100ms while it loads
				resolve(await startGame(playerData.VIEW || loadView())); // The player's saved view, 2D by default (3D once they pick it, not on a phone or tablet)
			}
		}, 100);
	});
}

// The table behind the board, & the canvas added to main
function dressCanvas() {
	canvas.style.backgroundRepeat = "repeat-y"; // The table behind the board
	canvas.style.backgroundImage = tableBackground(`${process.env.CHESS_ASSETS_URL}/images/board/table.webp`);
	canvas.style.backgroundSize = "cover";
	canvas.style.backgroundPosition = "center";
	main.append(canvas);
}

/* ---------------------------------------------------------------- */
// Start Game
/* ---------------------------------------------------------------- */
/**
 * @description Starts the render loop. Loads the game, joins a friend game's socket room, adds the canvas
 * to main, draws with renderLoop() when something changes & adds the event listeners (their handlers are in gameplay/input & gameplay/menu)
 * @param  {[string]} view [VIEWS.THREE_D puts up the 3D board once the game is in, anything else stays on the 2D canvas]
 * @return {[object|false]} [the game (game.response), false when it couldn't be loaded]
 */
async function startGame(view) {
	watchViewWords(); // Not in loadView: a view the page picked (a review's 2D, a card game's 3D) skips it
	game.wTakenPieces = setTakenPieceArr("b");
	game.bTakenPieces = setTakenPieceArr("w");

	game.cw = 0; // Set by renderBoard()
	game.ch = 0;

	const loaded = game.puzzle ? loadPuzzleBoard()
		: game.freeBoard ? loadFreeBoard()
		: game.readOnly ? await loadReadOnly()
		: game.cardGame ? startCards(await getCardsGame(game.GAME_URL, game.GAME_ID))
		: await setInitialData() !== false;
	// In 2D the bar (& under 800px its 4 tabs) holds the pages, the menu keeps only what the tabs have no room for; in 3D there is no bar & the menu keeps them all
	const narrow = window.matchMedia("(max-width: 799px)");
	let threeD = false; // The 3D board is on: no bar there, the menu keeps every page
	const showGoTo = () => setUpBar({ signedIn: !!game.SIGNED_IN, username: game.USERNAME, threeD, narrow: narrow.matches }, document, t);
	showGoTo(); // A game that couldn't load gets the visitor's bar too
	if (view === VIEWS.THREE_D) { document.body.classList.add("wants3D"); } // Laid out as 3D (no bar, css/nav.css) until its board is up: a slow load never shows the 2D bar first
	if (!loaded) { // Couldn't load: no game to draw or play, only its message (setInitialData) on the table
		optBtn.style.display = "none"; // Its listener is added below, a reload starts again
		document.documentElement.classList.remove("loadingPage"); // loadingPage hides the message (play.html)
		return false;
	}
	handleInitialData();
	if (game.readOnly) { showReadOnlyMenu(game.response); } // The result & what a board that only shows the game offers
	if (!game.readOnly && !game.freeBoard && !game.ai && game.response?.status == 200) { // A friend game
		joinGame(game.GAME_ID, game.PLAYER_ID, socketHandlers); // The server pushes moves, forfeits & rematches (server/socket.js)
	}
	if (!game.gameOver && !game.readOnly && !game.freeBoard) { optRestartBtn.textContent = t("Forfeit"); } // play.html says Restart, what a game that's over offers


	dressCanvas(); // Again: the theme's table (tableBackground) may have changed while the game loaded

	const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)"); // The device's reduce motion setting
	game.reduceMotion = reduceMotionQuery.matches;
	reduceMotionQuery.addEventListener("change", function (e) { // Changed during a game: the next frame uses it
		game.reduceMotion = e.matches;
		if (e.matches) { stopMotion3D(); } // A 3D camera turn or piece slide already going lands at once
	});

	if (view === VIEWS.THREE_D) { fadeInOn3D(); } // Falls back to 2D itself when 3D can't load
	startFrames(renderLoop); // The render loop: frames only come while something changes & the tab is shown
	// Shown again: a slide catches up to the time (stepSlide) & a canvas the browser may have thrown away is redrawn
	document.addEventListener("visibilitychange", function () { if (!document.hidden) { game.refresh = true; } });
	document.fonts?.load('16px "Ortica Linear"').then(function () { game.refresh = true; }, function () {}); // The canvas labels drawn in the fallback face get Ortica (css/nav.css)

	// Event listeners. addBoardListener puts the board's on the 2D canvas & the 3D board. The board's handlers are in
	// gameplay/input/index.js, handleWindowResize in gameplay/layout/index.js, the menu's in gameplay/menu/index.js
	const listeners = listenersFor({
		readOnly: game.readOnly,
		watching: game.watching,
		remoteOnly: game.REMOTE_ONLY_CONDITIONAL,
		override: OVERRIDE_REMOTE_ONLY,
		cards: Boolean(game.cardGame),
		freeBoard: game.freeBoard
	});
	window.addEventListener("resize", handleWindowResize);
	if (!game.readOnly) { window.addEventListener("keydown", handleEscapeKey); } // Escape cancels a queued premove. Before handleKeyPress, which marks every key it sees
	if (listeners.remoteKeys) { window.addEventListener("keydown", handleKeyPress) }
	// A Chess Cards game: the arrows, Enter & Escape play from the hand (cards/flow.js)
	if (game.cardGame) { window.addEventListener("keydown", handleHandKey, true); }
	// The arrows & Enter pick a promotion card, on every device. In the capture phase, before the page's nav & handleKeyPress
	// (which calls it too, but never sees a key it handled). No removeEventListener: none of the game's window listeners have one
	if (!game.readOnly) { window.addEventListener("keydown", handleCardKey, true); }
	if (listeners.pointer) {
		addBoardListener("click", handleCanvasClick);
		addBoardListener("mousemove", handleMouseMove);
		addBoardListener("mousedown", handleMouseDown);
		addBoardListener("mouseup", handleMouseUp);
		addBoardListener("contextmenu", function (e) { e.preventDefault(); }); // The right button draws marks & arrows
		addBoardListener("touchstart", handleTouchStart, { passive: false });
		addBoardListener("touchmove", handleTouchMove, { passive: false });
		addBoardListener("touchend", handleTouchEnd, { passive: false });
		addBoardListener("touchcancel", handleTouchCancel, { passive: false });
	}
	// The menu button, a click away (the board: handleCanvasClick, read-only: the page's click) & Escape
	if (listeners.menu) { addMenuListeners(); }
	optResumeBtn.addEventListener("click", handleResume);
	optSoundBtn.addEventListener("click", handleSound);
	optFlipBtn.addEventListener("click", handleFlip);
	document.getElementById("optView").addEventListener("click", handleView);
	document.getElementById("optResetView").addEventListener("click", handleResetView);
	// Remote-only mode can't reach it, a remote-only device has nowhere to save a file
	if (listeners.pgn) { optPgnBtn.addEventListener("click", handleDownloadPgn); }
	else { optPgnBtn.parentElement.hidden = true; }
	const optWatchLinkBtn = document.getElementById("optWatchLink"); // A PLAYER'S FRIEND GAME THAT CAN BE WATCHED: ITS /watch LINK
	optWatchLinkBtn.parentElement.hidden = !(game.response?.watchable && !game.readOnly);
	optWatchLinkBtn.addEventListener("click", handleWatchLink);
	if (listeners.gameActions) {
		document.getElementById("optHint").addEventListener("click", handleHint);
		document.getElementById("optEvalBar").addEventListener("click", handleEvalBar);
		document.getElementById("optTakeback").addEventListener("click", handleTakeback);
		document.getElementById("optDraw").addEventListener("click", handleOfferDraw);
		optRestartBtn.addEventListener("click", handleRestart);
		document.getElementById("optCancelRematch").addEventListener("click", handleCancelRematch);
	}
	if (listeners.prompts) {
		document.getElementById("takebackAccept").addEventListener("click", handleTakeback); // The same press accepts
		document.getElementById("takebackDecline").addEventListener("click", handleDeclineTakeback);
		document.getElementById("drawAccept").addEventListener("click", handleOfferDraw); // The same press accepts
		document.getElementById("drawDecline").addEventListener("click", handleDeclineDraw);
	}
	if (game.freeBoard) { // The analysis board isn't a game: nothing to hint, take back, offer, restart, replay, save or watch. Its view can still be switched (2D or 3D)
		for (const id of ["optHint", "optTakeback", "optDraw", "optRestart", "optReplay", "optPgn", "optWatchLink"]) {
			document.getElementById(id).parentElement.hidden = true;
		}
	}
	optHomepageBtn.addEventListener("click", handleLeave);
	document.getElementById("optAnalysis").addEventListener("click", handleLeave);
	optSettingsBtn.addEventListener("click", handleLeave);
	const leaderboard = document.getElementById("optLeaderboard");
	leaderboard.addEventListener("click", handleLeave);
	// The board pages' bar (siteBar.js boardBar; css/nav.css hides it in 3D): a member's or a guest's links, each leaving like the menu's
	for (const link of document.querySelector(".boardBar").querySelectorAll("a")) { link.addEventListener("click", handleLeave); } // Its links are shown for the visitor above (setUpBar)
	narrow.addEventListener("change", showGoTo);
	const bar = document.querySelector(".boardBar");
	document.addEventListener("boardview", function (e) { // Each time the view is set (menu/index.js setViewWords)
		threeD = e.detail === VIEWS.THREE_D;
		const waited = document.body.classList.contains("wants3D");
		document.body.classList.remove("wants3D"); // The 3D board is up (#board3D keeps the bar away now), or it fell back to 2D
		if (threeD) { bar.setAttribute("role", "none"); } else { bar.removeAttribute("role"); } // In 3D it holds only the menu button: not a banner landmark
		showGoTo();
		if (waited && !threeD) { handleWindowResize(); } // 3D couldn't load: the bar is here after all, the board is laid out again under it
	});
	// Leaves like Home: a rematch request is cancelled, the socket closed
	document.getElementById("optReplay").addEventListener("click", handleLeave);
	document.getElementById("optReview").addEventListener("click", handleLeave); // ITS OWN href, /replay/:gameId?review=1
	optExitBtn.addEventListener("click", handleExit);
	if (listeners.moveList) { addMoveListListeners(); } // The toggle & its keys
	// On in remote-only mode too, a keyboard can still type. Remote-only mode can't reach the menu's Type a move, it only
	// works with the / key there
	if (listeners.moveBox) { addMoveBoxListeners(); }
	// Remote-only mode too (the remote reaches the menu's Monitor item). Still before the 3D board mounts: show3D waits for
	// its chunk first
	startMonitor();
	return game.response;
}

/* ################################################################ */
/* ################################################################ */
// Core Render Loop
/* ################################################################ */
/* ################################################################ */

/**
 * @description Asks the server for the AI's move & starts its slide. While the server picks the move renderLoop only draws what the
 * player does (a premove), it never asks for a second move
 */
async function startAiSlide() {
	aiThinking = true;
	try {
		game.revert = game.response; // Go back to this if the AI's move fails
		game.moveObj = await playAi(game.GAME_URL, game.GAME_ID); // The server picks & saves the AI's move

		validateState.load(game.response.game_board); // Check the move on the scratch board (throws if it's not legal)
		const played = validateState.move(game.moveObj);
		sayLine(momentFor(played, validateState, game.playerColor == "w" ? "b" : "w")); // A capture, check or mate
		clearStatus("ai");
		dropPremovePicker(game); // A premove's open picker closes so the slide draws & lands (Decision 4)
		startSlide(game.moveObj.from, game.moveObj.to); // Stops any other slide
		game.aiTurn = false;
	} catch (err) {
		console.log(err);
		game.aiTurn = false; // playAi already tried again: wait before asking again, not a new request every frame
		showRetry("ai", t("The AI isn't answering. Trying again…"), function () {
			if (game.ai && !game.gameOver && chessInst.turn() != game.playerColor) { giveAiTurn(); } // Still its turn (not restarted since)
			else { clearStatus("ai"); }
		});
	} finally { aiThinking = false; }
}

/**
 * @description A game that opens on 3D: the page stays hidden (loadingPage) until the 3D board is up & its first frame with the
 * squares is drawn, so it fades in on a whole board, never an empty one. 3D that can't start shows 2D at once (setView
 * falls back). 3D still not drawn after FADE_WAIT_MS of the page being seen: the page fades in on 2D & says why, the next
 * load tries 3D again
 */
const FADE_WAIT_MS = 8000; // Like the home page's wait (showPageWhenDrawn)
let holdFade = false; // True while fadeInOn3D waits, renderLoop doesn't fade in
function fadeInOn3D() {
	holdFade = true;
	let timer = null;
	const release = function () {
		if (!holdFade) { return; }
		holdFade = false;
		clearTimeout(timer);
		document.removeEventListener("visibilitychange", startTimer);
		game.refresh = true; // The next frame fades in (renderLoop)
		requestFrame();
	};
	function startTimer() { // Only counts while the page is seen: a tab opened in the background draws nothing
		if (document.hidden) {
			document.addEventListener("visibilitychange", startTimer, { once: true });
			return;
		}
		timer = setTimeout(function () {
			if (!holdFade) { return; }
			// A card game has no 2D table (hands, piles, prompts): it waits for 3D, with the page shown meanwhile
			if (game.cardGame) {
				showStatus("view", t("The 3D board is still loading."));
				return release();
			}
			showStatus("view", t("3D board took too long to load. Showing 2D."), MESSAGE_TIME);
			showView(VIEWS.TWO_D); // After the 3D switch still going: a board that comes up late is taken down before it's seen
			release(); // Nothing on 3D yet: the 2D canvas is the board that's drawn
		}, FADE_WAIT_MS);
	}
	startTimer();
	showView(VIEWS.THREE_D).then(function (on) {
		// A touch-first device (Home's start is off there too): said, not a board that can't be played. Any other failure
		// (no WebGL, a download) keeps the renderer's own line
		if (on !== VIEWS.THREE_D && game.cardGame && !can3D()) {
			showStatus("view", t("Chess Cards needs 3D, which this device can't show."));
		}
		// Drawn: the "still loading" line goes
		return on === VIEWS.THREE_D ? whenDrawn3D().then(function () { if (game.cardGame) { clearStatus("view"); } }) : null;
	}).then(release, release);
}

/**
 * @description Runs for each frame the browser gives it (requestFrame). On the AI's turn it asks the server for the AI's move
 * & starts its slide, otherwise it draws a frame when something changed (refresh) or a piece is sliding (currSlide).
 * Asks for the next frame only while there's more to draw, setting refresh, currSlide or restartSlide starts it again
 */
async function renderLoop() {
	if (aiThinking) { // The server is picking the AI's move (startAiSlide asks for the next frame when it's done)
		// Only what the player does meanwhile is drawn: a piece picked up for a premove, its squares & the queued premove's highlight (#82)
		if (game.refresh && !game.boardReset && !game.restartSlide) {
			drawBoard();
			game.refresh = false;
		}
		return;
	}
	try {
		if (game.restartSlide) { // Restart & rematch: the pieces slide home
			drawRestartSlide();
		} else if ((game.refresh || game.currSlide) && !game.boardReset) {
			// The AI's turn (never on a read-only board, & Card Guy's turns are cards/flow.js's)
			if (game.ai && !game.readOnly && !game.cardGame && chessInst.turn() != game.playerColor && game.aiTurn) {
				await startAiSlide();
			} else {
				flipWhenDone(); // Flip board was pressed during the slide or save that just ended
				drawBoard(); // One frame (2D or 3D)
				// The first frame is drawn: fade into the game (play.html), does nothing after that. 3D at load: fadeInOn3D
				if (!holdFade) { document.documentElement.classList.remove("loadingPage"); }
				game.refresh = false;
			}
		}
	} catch (err) { console.log(err); }
	if (game.restartSlide || ((game.refresh || game.currSlide) && !game.boardReset)) { requestFrame(); }
}
