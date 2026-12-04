/*
 *  index.js  --  chess frontend
 *	Free Board (#145)
 *	The analysis board (/analysis): freeboard/board.js on this page's modules. The replay's stepper steps its line, the board's own
 *	input moves either side (validateMove hands the move here) & the load form reads a pasted FEN or PGN. Nothing is sent or saved
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { countStartPieces } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH
const { showPosition, playMoveSound, refreshData } = require("../moves/index.js"); // DRAWS A POSITION, THE MOVE SOUND, PUTS THE BOARD BACK
const { setMoves, setPanelTitle } = require("../movelist/index.js"); // THE MOVE LIST PANEL & ITS HEAD
const { rememberOpen } = require("../movelist/folds.js"); // THE LOAD FOLD REMEMBERS OPEN OR CLOSED
const { startSteps, setLine, onStep } = require("../replay/index.js"); // THE STEPPER: BAR, KEYS & MOVE LIST CLICKS
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { createFreeBoard } = require("./board.js");

const panel = document.getElementById("analysisPanel"); // IN THE MOVE LIST PANEL, ABOVE THE ROWS
const loadBox = document.getElementById("analysisLoadBox"); // THE FOLD AT THE PANEL'S FOOT AROUND THE LOAD FORM
const loadForm = document.getElementById("analysisLoad");
const loadInput = document.getElementById("analysisInput");
const loadMessage = document.getElementById("analysisLoadMessage"); // WHY PASTED TEXT DIDN'T LOAD

const { prepareFreeBoard, loadFreeBoard, startFreeBoard: startBoard, currentLine, onLineChange, freeMove, playLineMove, loadText } = createFreeBoard({
	game, playMoveSound, refreshData, setMoves, startSteps, setLine, onStep, showPosition, countStartPieces,
	say: function (text) { loadMessage.textContent = text ? t(text) : ""; },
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
}


// Named one by one: a file that imports these by name only finds names it can read here
module.exports = { prepareFreeBoard, loadFreeBoard, startFreeBoard, currentLine, onLineChange, freeMove, playLineMove };
