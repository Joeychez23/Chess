/*
 *  index.js  --  chess frontend
 *	Free Board (#145)
 *	The analysis board (/analysis): freeboard/board.js on this page's modules. The replay's stepper steps its line, the board's own
 *	input moves either side (validateMove hands the move here) & the load form reads a pasted FEN or PGN.
 *	Nothing is saved; only a picked bot's reply is asked for (Play against)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { countStartPieces } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH
const { showPosition, playMoveSound, refreshData, startSlide, onReadOnlySlide } = require("../moves/index.js"); // DRAWS A POSITION, THE MOVE SOUND, PUTS THE BOARD BACK, SLIDES
const { botMove } = require("../validate/index.js"); // THE BOT'S REPLY (POST /bot-move)
const { botLevels } = require("../../pages/utils/index.js"); // THE LEVELS, EACH ONE A BOT (GET /levels, ONCE A PAGE)
const { setMoves, setPanelTitle } = require("../movelist/index.js"); // THE MOVE LIST PANEL & ITS HEAD
const { rememberOpen } = require("../movelist/folds.js"); // THE LOAD FOLD REMEMBERS OPEN OR CLOSED
const { startSteps, setLine, onStep } = require("../replay/index.js"); // THE STEPPER: BAR, KEYS & MOVE LIST CLICKS
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { createFreeBoard, botNoteText, botAct } = require("./board.js");
const { peekSheet } = require("../movelist/peekSheet.js"); // A PHONE'S PEEK SHOWS THE BOT'S BUTTON TOO: IT'S IN THE CLOSED SHEET

const panel = document.getElementById("analysisPanel"); // IN THE MOVE LIST PANEL, ABOVE THE ROWS
const loadBox = document.getElementById("analysisLoadBox"); // THE FOLD AT THE PANEL'S FOOT AROUND THE LOAD FORM
const loadForm = document.getElementById("analysisLoad");
const loadInput = document.getElementById("analysisInput");
const loadMessage = document.getElementById("analysisLoadMessage"); // WHY PASTED TEXT DIDN'T LOAD

const botBox = document.getElementById("analysisBot"); // "PLAY AGAINST": THE BOT THAT REPLIES TO EACH MOVE MADE ON THE BOARD
const botSelect = document.getElementById("analysisBotSelect"); // Off, THEN THE BOTS. NEVER SAVED: EVERY VISIT STARTS ON Off
const botNote = document.getElementById("analysisBotNote"); // WHAT THE BOT IS DOING
const botMoveBtn = document.getElementById("analysisBotMove"); // MAKES THE BOT PLAY: AFTER A REPLY THAT FAILED, OR WHEN A STEP LEFT ITS SIDE TO MOVE
const botNames = {}; // LEVEL -> THE BOT'S NAME, FOR THE NOTE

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
function slide(move, onLanded) { // shortcut: puzzle/index.js slide plus giving the landing back (a puzzle has no stepper), move both to moves/index.js when a third board needs it
	game.moveObj = { from: move.from, to: move.to, promotion: move.promotion };
	game.stepSlide = true; // IT LANDS ON THE HANDLER BELOW (moves/index.js landSlide)
	game.opposingMove = true; // NOTHING IS PICKED UP WHILE IT SLIDES
	giveBackLanding(); // NEVER KEEP A BOT'S OWN OLD HANDLER AS "THE STEPPER'S"
	stepLanding = onReadOnlySlide(function () {
		giveBackLanding();
		playMoveSound();
		setTimeout(function () {
			game.stepSlide = false;
			onLanded();
		});
	});
	startSlide(move.from, move.to);
}

/**
 * @description Writes what the bot is doing under the menu (board.js botNoteText), with the dots while it thinks
 * @param  {[object]} state [{ kind: "idle" | "thinking" | "played" | "over" | "failed" | "waiting" }]
 */
function onBot({ kind }) {
	botNote.textContent = botNoteText({ kind, name: botNames[botSelect.value] || null }, t);
	botNote.classList.toggle("busy", kind == "thinking");
	botNote.classList.toggle("failed", kind == "failed");
	const act = botAct({ kind }, t); // "Try again" OR "Move now" (board.js), NULL: NO BUTTON
	botMoveBtn.hidden = !act;
	if (act) { botMoveBtn.textContent = act.label; }
	peekSheet().setAct(act); // A PHONE'S PEEK SHOWS IT TOO: THE BUTTON ITSELF IS IN THE CLOSED SHEET
	if (kind == "failed") { peekSheet().say(botNote.textContent); } // THE NOTE IS HIDDEN IN THE CLOSED SHEET
	if (kind != "thinking") { return; }
	const dots = document.createElement("span");
	dots.className = "dots";
	dots.setAttribute("aria-hidden", "true");
	dots.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
	botNote.append(dots);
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
	botSelect.addEventListener("change", botChanged);
	botMoveBtn.addEventListener("click", botMoveNow);
	botBox.hidden = false;
	onBot({ kind: "idle" });
}

const { prepareFreeBoard, loadFreeBoard, startFreeBoard: startBoard, currentLine, onLineChange, freeMove, playLineMove, loadText, botChanged, botMoveNow } = createFreeBoard({
	game, playMoveSound, refreshData, setMoves, startSteps, setLine, onStep, showPosition, countStartPieces,
	say: function (text) { loadMessage.textContent = text ? t(text) : ""; },
	botLevel: function () { return botSelect.value ? Number(botSelect.value) : null; }, // null: Off
	askBot: function (fen, level) { return botMove(game.GAME_URL, fen, level); }, // ONLY THE POSITION & THE LEVEL: NOTHING THE ENGINE SHOWS
	slide,
	dropSlide: giveBackLanding,
	onBot,
});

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
	startBoard({ line });
	startBotMenu();
}


// Named one by one: a file that imports these by name only finds names it can read here
module.exports = { prepareFreeBoard, loadFreeBoard, startFreeBoard, currentLine, onLineChange, freeMove, playLineMove };
