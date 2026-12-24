/*
 *  index.js  --  chess frontend
 *	Free Board (#145)
 *	The analysis board (/analysis): freeboard/board.js on this page's modules. The replay's stepper steps its line, the board's own
 *	input moves either side (validateMove hands the move here), the load form reads a pasted FEN or PGN & its other buttons give them back.
 *	Nothing is saved; only a picked bot's reply is asked for (Play against). With a bot picked, "You play" picks the player's side: the bot
 *	plays the other, & the engine panel hides its lines on the bot's turn (botTurn, onBotChange)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { countStartPieces, savePgn } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH, A PGN AS A FILE
const { showPosition, playMoveSound, refreshData, slideStep, onReadOnlySlide } = require("../moves/board.js"); // DRAWS A POSITION, THE MOVE SOUND, PUTS THE BOARD BACK, SLIDES
const { botMove } = require("../validate/index.js"); // THE BOT'S REPLY (POST /bot-move)
const { botLevels } = require("../../pages/utils/index.js"); // THE LEVELS, EACH ONE A BOT (GET /levels, ONCE A PAGE)
const { setMoves, setPanelTitle, onSideSelect } = require("../movelist/index.js"); // THE MOVE LIST PANEL, ITS HEAD & A CLICK ON A SIDE LINE
const { rememberOpen } = require("../movelist/folds.js"); // THE LOAD FOLD REMEMBERS OPEN OR CLOSED
const { startSteps, setLine, onStep } = require("../replay/index.js"); // THE STEPPER: BAR, KEYS & MOVE LIST CLICKS
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { createFreeBoard, botNoteText, botAct } = require("./board.js");
const { linePgn } = require("./line.js");
const { peekSheet } = require("../movelist/peekSheet.js"); // A PHONE'S PEEK SHOWS THE BOT'S BUTTON TOO: IT'S IN THE CLOSED SHEET

const panel = document.getElementById("analysisPanel"); // IN THE MOVE LIST PANEL, ABOVE THE ROWS
const loadBox = document.getElementById("analysisLoadBox"); // THE FOLD AT THE PANEL'S FOOT AROUND THE LOAD FORM
const loadForm = document.getElementById("analysisLoad");
const loadInput = document.getElementById("analysisInput");
const loadMessage = document.getElementById("analysisLoadMessage"); // WHY PASTED TEXT DIDN'T LOAD, OR THAT A COPY WORKED

const botBox = document.getElementById("analysisBot"); // "PLAY AGAINST": THE BOT THAT REPLIES TO EACH MOVE MADE ON THE BOARD
const botSelect = document.getElementById("analysisBotSelect"); // Off, THEN THE BOTS. NEVER SAVED: EVERY VISIT STARTS ON Off
const botNote = document.getElementById("analysisBotNote"); // WHAT THE BOT IS DOING
const botMoveBtn = document.getElementById("analysisBotMove"); // MAKES THE BOT PLAY: AFTER A REPLY THAT FAILED, OR WHEN A STEP LEFT ITS SIDE TO MOVE
const sideField = document.getElementById("analysisSideField"); // "YOU PLAY": SHOWN WHILE A BOT IS PICKED
const sideSelect = document.getElementById("analysisSideSelect"); // w OR b: THE PLAYER'S SIDE, THE BOT PLAYS THE OTHER. NEVER SAVED
const botNames = {}; // LEVEL -> THE BOT'S NAME, FOR THE NOTE
const changeHandlers = []; // onBotChange: TOLD EACH TIME THE BOT'S STATE CHANGES

let stepLanding = null; // THE STEPPER'S LANDING (replay/index.js landStep) WHILE THE BOT'S SLIDE HAS ITS PLACE: moves/index.js KEEPS ONE

/**
 * @description Gives the slide's landing back to the stepper: when the bot's slide lands, or is dropped (a step, a load, another
 * pick). Kept past that, the stepper's next slide would land on the bot's old handler & never finish
 */
function giveBackLanding() {
	if (!stepLanding) { return; }
	onReadOnlySlide(stepLanding);
	stepLanding = null;
}

/**
 * @description Slides the bot's reply like the replay's step forward: it lands on onReadOnlySlide, not as a move
 * @param  {[object]} move [{ from, to, promotion? }]
 * @param  {[function]} onLanded [called a tick after it lands, once its frame is drawn]
 */
function slide(move, onLanded) { // puzzle/index.js slide plus giving the landing back (a puzzle has no stepper)
	giveBackLanding(); // NEVER KEEP A BOT'S OWN OLD HANDLER AS "THE STEPPER'S"
	// IT LANDS HERE (moves/index.js landSlide), NOT AS A MOVE
	stepLanding = onReadOnlySlide(function () {
		giveBackLanding();
		playMoveSound();
		setTimeout(function () {
			game.stepSlide = false;
			onLanded();
		});
	});
	slideStep({ from: move.from, to: move.to, promotion: move.promotion });
}

/**
 * @description Writes what the bot is doing under the menu (board.js botNoteText), with the dots while it thinks, then tells onBotChange's handlers
 * @param  {[object]} state [{ kind: "idle" | "thinking" | "played" | "over" | "failed" | "waiting", side: the bot's "w" | "b", from the board (none on startBotMenu's first note: the menu is on Off, no bot is named) }]
 */
function onBot({ kind, side }) {
	botNote.textContent = botNoteText({ kind, name: botNames[botSelect.value] || null, side }, t);
	botNote.classList.toggle("busy", kind == "thinking");
	botNote.classList.toggle("failed", kind == "failed");
	const act = botAct({ kind }, t); // "Try again" OR "Move now" (board.js), NULL: NO BUTTON
	botMoveBtn.hidden = !act;
	if (act) { botMoveBtn.textContent = act.label; }
	peekSheet().setAct(act); // A PHONE'S PEEK SHOWS IT TOO: THE BUTTON ITSELF IS IN THE CLOSED SHEET
	if (kind == "failed") { peekSheet().say(botNote.textContent); } // THE NOTE IS HIDDEN IN THE CLOSED SHEET
	if (kind == "thinking") {
		const dots = document.createElement("span");
		dots.className = "dots";
		dots.setAttribute("aria-hidden", "true");
		dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
		botNote.append(dots);
	}
	for (const handler of changeHandlers) { handler(); }
}

/**
 * @description Runs a handler each time the bot's state changes (onBot): a pick, a side, a step, a reply
 * @param  {[function]} handler [called with nothing: it asks botTurn]
 */
function onBotChange(handler) {
	changeHandlers.push(handler);
}

/**
 * @description The bot menu changed: picked from Off, "You play" starts on the side at the bottom (Flip Board after that doesn't change it).
 * "You play" shows only while a bot is picked
 */
function pickChanged() {
	if (botSelect.value && sideField.hidden) { sideSelect.value = game.viewColor; }
	sideField.hidden = !botSelect.value;
	botChanged();
}

/**
 * @description Fills the menu with the bots & shows it. No levels (the request failed): it stays hidden, the board is as before
 */
async function startBotMenu() {
	const response = await botLevels(game.GAME_URL);
	if (!response) { return; }
	for (const level of response.levels) {
		botNames[level.level] = level.name;
		botSelect.append(new Option(`${level.name} · ${level.elo} Elo`, level.level)); // AS HOME'S LEVEL DROPDOWN (pages/utils loadLevels). NONE IS SELECTED: Off STAYS
	}
	botSelect.addEventListener("change", pickChanged);
	sideSelect.addEventListener("change", botChanged); // THE BOARD DROPS A REPLY ON ITS WAY & TAKES THE NEW SIDE
	botMoveBtn.addEventListener("click", botMoveNow);
	botBox.hidden = false;
	onBot({ kind: "idle" });
}

const { prepareFreeBoard, loadFreeBoard, startFreeBoard: startBoard, currentLine, onLineChange, freeMove, playLineMove, showMove, loadText, botChanged, botMoveNow, botToMove } = createFreeBoard({
	game, playMoveSound, refreshData, setMoves, startSteps, setLine, onStep, showPosition, countStartPieces,
	say: function (text) { loadMessage.textContent = text ? t(text) : ""; },
	botLevel: function () { return botSelect.value ? Number(botSelect.value) : null; }, // null: Off
	userSide: function () { return sideSelect.value; }, // "w" OR "b", READ ONLY WHILE A BOT IS PICKED
	askBot: function (fen, level) { return botMove(game.GAME_URL, fen, level); }, // ONLY THE POSITION & THE LEVEL: NOTHING THE ENGINE SHOWS
	slide,
	dropSlide: giveBackLanding,
	onBot,
});

/** The bot's name while its side is to move & the line isn't over, else null (THE ENGINE PANEL HIDES ITS LINES THEN) */
const botTurn = () => botToMove() ? botNames[botSelect.value] : null;

const pgn = () => linePgn(currentLine(), location.origin);

/**
 * @description Copies text & says so beside the buttons. Where the browser won't, the text is put in the load box, selected, to copy by hand
 * @param  {[string]} text
 * @param  {[string]} done [the message, translated]
 */
async function copy(text, done) {
	try {
		await navigator.clipboard.writeText(text);
		loadMessage.textContent = done;
	} catch {
		loadInput.value = text;
		loadInput.select();
		loadMessage.textContent = t("Couldn't copy. It's selected in the box so you can copy it by hand.");
	}
}

/**
 * @description Starts the board on a line once renderCanvas has started the game (pages/analysis/index.js), & the load form
 * @param  {[object]} options [{ line }: freeboard/line.js]
 */
function startFreeBoard({ line }) {
	panel.hidden = false;
	setPanelTitle(t("Analysis"));
	loadBox.hidden = false;
	rememberOpen(loadBox, "FOLD_LOAD");
	loadForm.addEventListener("submit", function (e) {
		e.preventDefault();
		if (loadText(loadInput.value)) { loadInput.value = ""; }
	});
	document.getElementById("analysisCopyFen").addEventListener("click", function () {
		const { positions, index } = currentLine();
		copy(positions[index].fen, t("FEN copied"));
	});
	document.getElementById("analysisCopyPgn").addEventListener("click", function () { copy(pgn(), t("PGN copied")); });
	document.getElementById("analysisSavePgn").addEventListener("click", function () { savePgn({ pgn: pgn(), filename: "analysis.pgn" }); });
	onSideSelect(showMove);
	startBoard({ line });
	startBotMenu();
}


// Named one by one: a file that imports these by name only finds names it can read here
module.exports = { prepareFreeBoard, loadFreeBoard, startFreeBoard, currentLine, onLineChange, freeMove, playLineMove, botTurn, onBotChange };
