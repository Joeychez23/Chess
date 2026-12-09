/*
 *  index.js  --  chess frontend
 *	Clocks
 *	The two chess clocks of a friend game with a time control (#127), on the play page & the watch page: the time left from each game the server
 *	sends, counted down between them, placed beside the board by renderBoard(). The player's own clock beeps once when it drops under 10 seconds,
 *	& a clock that sat at 0 for 2 seconds with no "game-over" loads the game (the read closes it on the server)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const renderer = require("../renderer/index.js"); // 2D OR 3D, READ AT CALL TIME SO A LOAD CYCLE CAN'T HAND BACK A HALF-BUILT MODULE
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { LOW_TIME_MS, clockText, liveClocks, stoppedClock, isLow } = require("./rules.js"); // PURE, NO DOM
const { showStatus, clearStatus } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE: A MATCHED ONLINE GAME'S FIRST-MOVE WARNING
const { syncDock } = require("../layout/dock.js"); // BOARD ON THE LEFT: THE CLOCKS, PROMPTS & STATUS LINES MOVE INTO THE SIDE PANEL
const { syncPlayers } = require("../movelist/players.js"); // & ITS PLAYER ROWS FOLLOW A FLIP & THE TAKEN PIECES

const TICK = 100; // REDRAW EVERY (ms), TENTHS SHOW UNDER 10 SECONDS
const FLAG_WAIT = 2000; // A RUNNING CLOCK AT 0 THIS LONG (ms) WITH NO "game-over": LOAD THE GAME
const GAP = 6; // px BETWEEN A CLOCK & THE BOARD
const clockTop = document.getElementById("clockTop"); // THE SIDE AT THE TOP OF THE BOARD
const clockBottom = document.getElementById("clockBottom"); // game.viewColor's CLOCK
const clockTopName = document.getElementById("clockTopName"); // THE NAME BY THE TOP CLOCK, "Bob 1480?"
const clockBottomName = document.getElementById("clockBottomName"); // THE NAME BY THE BOTTOM CLOCK

let synced = null; // { clock, at: performance.now() } OF THE LATEST GAME, null WITHOUT A CLOCK
let ticker = null;
let zeroSince = null; // WHEN THE RUNNING CLOCK FIRST SHOWED 0 FOR THIS clock
let flagAsked = false; // THE GAME WAS LOADED FOR THIS clock'S 0
let lastOwn = null; // THE PLAYER'S OWN CLOCK LAST TICK, THE BEEP IS ON CROSSING LOW_TIME_MS
let audio = null; // THE BEEP'S AudioContext, MADE ON THE FIRST BEEP
let placedFor = null;
let clockNames = { top: "", bottom: "" }; // setClockNames', AS THE UNFLIPPED BOARD SHOWS THEM

/* ---------------------------------------------------------------- */
// Sync
/* ---------------------------------------------------------------- */
/**
 * @description Brings the clocks up to date with a game from the server & keeps them ticking. A game without a clock (untimed) hides them,
 * a finished game's (running: null) shows its final times, stopped
 * @param  {[object]} response [game from the server]
 */
export function syncClocks(response) {
	syncFirstMove(response);
	if (game.gameOver && response?.clock?.running) { return stopClocks(); } // A READ FROM BEFORE THE END: THE CLOCKS STAY WHERE THEY STOPPED
	clearInterval(ticker);
	ticker = null;
	zeroSince = null;
	flagAsked = false;
	if (!response?.clock) {
		synced = null;
		lastOwn = null;
		for (const el of [clockTop, clockBottom, clockTopName, clockBottomName]) { el.hidden = true; }
		return;
	}
	synced = { clock: response.clock, at: performance.now() };
	for (const el of [clockTop, clockBottom, clockTopName, clockBottomName]) { el.hidden = false; }
	drawClocks();
	if (response.clock.running) { ticker = setInterval(drawClocks, TICK); } // A STOPPED CLOCK HAS NOTHING TO REDRAW
}

/**
 * @description A matched online game waiting on the player's first move says so (static: the server aborts it, the clock doesn't count it).
 * Every game from the server comes through syncClocks, so the player's move, the opponent's & the end (stopClocks) clear it
 * @param  {[object]} response [game from the server, abort_ms: ms the side to move has left for its first move | null]
 */
function syncFirstMove(response) {
	const myTurn = response?.game_board?.split(" ")[1] == game.playerColor; // THE FEN'S SIDE TO MOVE, A MOVE'S RESPONSE HAS NO player_color
	if (!game.watching && typeof response?.abort_ms == "number" && myTurn) { showStatus("abort", t("Make your first move within 30 seconds or the game is aborted.")); }
	else { clearStatus("abort"); }
}

/**
 * @description The game ended: the clocks stop where they are & stay on screen, whichever of the socket's "game-over" & the read's game
 * comes first (the read's final times replace these when it's second)
 */
export function stopClocks() {
	if (synced) { syncClocks({ clock: stoppedClock(synced.clock, performance.now() - synced.at) }); }
}

/**
 * @description One tick: both clocks' text & classes, the beep & the out of time read
 */
function drawClocks() {
	const { clock, at } = synced;
	const now = performance.now();
	const live = liveClocks(clock, now - at);
	const bottom = game.viewColor || "w";
	const top = bottom == "w" ? "b" : "w";
	drawOne(clockTop, live[top], clock.running == top);
	drawOne(clockBottom, live[bottom], clock.running == bottom);
	if (!game.watching) { beepOnLow(live[game.playerColor], clock.running == game.playerColor); }
	if (!clock.running || live[clock.running] > 0) { zeroSince = null; return; }
	zeroSince ??= now;
	if (!game.watching && !flagAsked && now - zeroSince >= FLAG_WAIT) { // A SPECTATOR'S PAGE HEARS THE SERVER'S "game-over" (watch/index.js)
		flagAsked = true;
		require("../moves/opponent.js").checkOpponentMove(); // AT CALL TIME: opponent.js LOADS menu/offers.js, WHICH LOADS THIS FILE
	}
}

/**
 * @description One clock's text (only when it changed) & its running & low classes
 * @param  {[object]} el [#clockTop or #clockBottom]
 * @param  {[number]} ms [time left]
 * @param  {[boolean]} running [its side is to move]
 */
function drawOne(el, ms, running) {
	const text = clockText(ms);
	if (el.textContent != text) { el.textContent = text; }
	el.classList.toggle("clockRunning", running);
	el.classList.toggle("clockLow", isLow(ms));
}

/**
 * @description One beep each time the player's own running clock drops under LOW_TIME_MS, with the menu's Sound on
 * @param  {[number]} ms [the player's time left]
 * @param  {[boolean]} running [the player is to move]
 */
function beepOnLow(ms, running) {
	const crossed = running && lastOwn !== null && lastOwn >= LOW_TIME_MS && ms < LOW_TIME_MS;
	lastOwn = ms;
	if (!crossed || !game.soundOn) { return; }
	try {
		audio ??= new AudioContext();
		const tone = audio.createOscillator();
		const gain = audio.createGain();
		tone.frequency.value = 880;
		gain.gain.value = 0.1;
		tone.connect(gain).connect(audio.destination);
		tone.start();
		tone.stop(audio.currentTime + 0.12);
	} catch (err) { console.log("The low time beep didn't play", err); } // NO WebAudio: THE TENTHS & COLOUR STILL SHOW IT
}

/* ---------------------------------------------------------------- */
// Names
/* ---------------------------------------------------------------- */
/**
 * @description A caption by each clock, "Bob 1480?" & "You 1520?". Given as the unflipped board shows them (bottom: the player's side,
 * a spectator's white), so Flip Board takes each name with its own clock
 * @param  {[object]} names [{ top, bottom }, "" for none]
 */
export function setClockNames({ top, bottom }) {
	clockNames = { top, bottom };
	drawNames();
}

/**
 * @description Puts each name by its own clock, swapped while the board is flipped
 */
function drawNames() {
	const flipped = (game.viewColor || "w") != (game.playerColor || "w");
	clockTopName.textContent = (flipped ? clockNames.bottom : clockNames.top) || "";
	clockBottomName.textContent = (flipped ? clockNames.top : clockNames.bottom) || "";
}

/* ---------------------------------------------------------------- */
// Place
/* ---------------------------------------------------------------- */
/**
 * @description Puts the clocks beside the board, renderBoard() calls this every frame so it only does the work when something changed.
 * 2D: right edges on the board's right edge, just above & below it. 3D: the right screen edge, around the middle (css/style.css .clock3d)
 * @param  {[number]} xBoardStart [left of the board image]
 * @param  {[number]} yBoardStart [top of the board image]
 * @param  {[number]} boardHeight [height of the board image]
 * @param  {[number]} boardWidth [width of the board image]
 */
export function placeClocks(xBoardStart, yBoardStart, boardHeight, boardWidth) {
	syncDock(); // BEFORE THE CHECK BELOW: THE LAYOUT CAN START OR END WITHOUT THE PLACE CHANGING
	syncPlayers();
	const view = renderer.currentView();
	const boardLeft = document.body.classList.contains("boardLeft"); // DOCKED IN THE SIDE PANEL: NO PLACE OF THEIR OWN (css/boardLeft.css)
	const place = `${xBoardStart},${yBoardStart},${boardHeight},${boardWidth},${game.viewColor},${game.playerColor},${game.watching},${view},${game.cw},${game.ch},${boardLeft}`;
	if (place == placedFor) { return; }
	placedFor = place;
	const bottomWhite = (game.viewColor || "w") == "w";
	if (game.watching) {
		clockTop.setAttribute("aria-label", bottomWhite ? t("Black's clock") : t("White's clock"));
		clockBottom.setAttribute("aria-label", bottomWhite ? t("White's clock") : t("Black's clock"));
	} else { // FLIP BOARD PUTS THE OPPONENT'S CLOCK AT THE BOTTOM
		const mineBottom = game.viewColor == game.playerColor;
		clockTop.setAttribute("aria-label", mineBottom ? t("Their clock") : t("Your clock"));
		clockBottom.setAttribute("aria-label", mineBottom ? t("Your clock") : t("Their clock"));
	}
	const in3D = view == renderer.VIEWS.THREE_D;
	const unplaced = in3D || boardLeft; // NO INLINE PLACE: 3D'S IS style.css .clock3d, THE PANEL'S IS ITS SLOT
	for (const el of [clockTop, clockBottom]) {
		el.classList.toggle("clock3d", in3D);
		el.style.right = unplaced ? "" : `${game.cw - xBoardStart - boardWidth}px`;
	}
	clockTop.style.bottom = unplaced ? "" : `${game.ch - yBoardStart + GAP}px`;
	clockBottom.style.top = unplaced ? "" : `${yBoardStart + boardHeight + GAP}px`;
	for (const el of [clockTopName, clockBottomName]) { // THE BOARD'S LEFT EDGE, LEVEL WITH ITS CLOCK. 3D: ABOVE & BELOW THE CLOCKS (style.css). THE PANEL HIDES THEM
		el.classList.toggle("clock3d", in3D);
		el.style.left = unplaced ? "" : `${xBoardStart}px`;
	}
	clockTopName.style.bottom = clockTop.style.bottom;
	clockBottomName.style.top = clockBottom.style.top;
	drawNames();
	if (synced) { drawClocks(); } // A FLIP SWAPS THE SIDES: A STOPPED CLOCK HAS NO TICKER TO REDRAW ITS TEXT
}
