/*
 *  index.js  --  chess frontend
 *	Puzzle Page's Board (#135, #136, #137)
 *	The puzzles page (/puzzles): puzzle/board.js on this page's modules, & its panel in the move list (#puzzlePanel): what to do now,
 *	the puzzle rating (a guest's solved & failed count), See the move, Next puzzle & the theme. The server checks every move
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { countStartPieces } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH
const { showPosition, playMoveSound, refreshData, startSlide, onReadOnlySlide } = require("../moves/index.js"); // DRAWS A POSITION, THE MOVE SOUND, PUTS THE BOARD BACK, SLIDES
const { setMoves, setPanelTitle } = require("../movelist/index.js"); // THE MOVE LIST PANEL & ITS TITLE
const { getNextPuzzle, sendPuzzleMove } = require("../validate/index.js");
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { createPuzzleBoard } = require("./board.js");
const { readProgress, addProgress } = require("./rules.js");
const { THEMES, puzzlesHref } = require("./themes.js"); // LICHESS'S THEME NAMES & THEIR LABELS, ALSO HOME'S PUZZLES BOX

const GUEST_TRIES = 3; // A GUEST ASKS AGAIN UP TO THIS MANY TIMES FOR A PUZZLE THEY HAVEN'T DONE

const panel = document.getElementById("puzzlePanel"); // IN THE MOVE LIST PANEL, ABOVE THE ROWS
const statusText = document.getElementById("puzzleStatus");
const ratingLabel = document.getElementById("puzzleRatingLabel"); // "Your puzzle rating", SHOWN ONLY WHEN RATED
const ratingValue = document.getElementById("puzzleRatingValue");
const ratingChange = document.getElementById("puzzleRatingChange");
const infoText = document.getElementById("puzzleInfo");
const showBtn = document.getElementById("puzzleShow");
const nextBtn = document.getElementById("puzzleNext");
const themeSelect = document.getElementById("puzzleTheme");
const sourceLink = document.getElementById("puzzleSource");

let current = null; // THE SERVER'S ANSWER FOR THE PUZZLE ON THE BOARD: { puzzle, rated, puzzle_rating }
let started = false; // THE PANEL'S LISTENERS ARE ADDED ONCE
let lastChange = null; // THE PUZZLE'S COUNTED RATING CHANGE, KEPT SHOWN UNTIL THE NEXT PUZZLE

const board = createPuzzleBoard({
	game, playMoveSound, refreshData, setMoves, showPosition, countStartPieces, slide, onState,
	send: function (ply, move) { return sendPuzzleMove(game.GAME_URL, current.puzzle.id, ply, move); }, // request() NEVER REJECTS: NO ANSWER IS undefined
});
const { loadPuzzleBoard, puzzleMove } = board;

/* ---------------------------------------------------------------- */
// Board
/* ---------------------------------------------------------------- */
/**
 * @description Slides a move like the replay's step forward (replay/index.js go): it lands on onReadOnlySlide, not as a move
 * @param  {[object]} move [{ from, to, promotion? }]
 * @param  {[function]} onLanded [called a tick after it lands, once its frame is drawn]
 */
function slide(move, onLanded) {
	game.moveObj = { from: move.from, to: move.to, promotion: move.promotion };
	game.stepSlide = true; // IT LANDS ON THE HANDLER BELOW (moves/index.js landSlide)
	game.opposingMove = true; // NOTHING IS PICKED UP WHILE IT SLIDES
	onReadOnlySlide(function () {
		playMoveSound();
		setTimeout(function () {
			game.stepSlide = false;
			onLanded();
		});
	});
	startSlide(move.from, move.to);
}

/**
 * @description The puzzle to load next, before renderCanvas or loadPuzzleBoard
 * @param  {[object]} answer [GET /puzzle/next's 200 answer: { puzzle, rated, puzzle_rating }]
 */
function preparePuzzle(answer) {
	current = answer;
	board.preparePuzzle(answer.puzzle);
}

/**
 * @description Shows the panel for the puzzle on the board, then plays the opponent's first move. The panel's listeners are added
 * the first time
 */
function startPuzzle() {
	if (!started) { startPanel(); }
	statusText.textContent = "";
	infoText.textContent = "";
	showBtn.hidden = true;
	nextBtn.hidden = true;
	sourceLink.hidden = true;
	lastChange = null;
	showRating(null);
	board.startPuzzle();
}

/**
 * @description The next puzzle's answer. A guest asks again, up to GUEST_TRIES more times, while it's one they've done
 * @param  {[string]} gameUrl [the chess routes]
 * @param  {[string]} theme [the page's ?theme=, "" for any]
 * @return {[object]} answer [GET /puzzle/next's, undefined when none]
 */
async function askPuzzle(gameUrl, theme) {
	let answer = await getNextPuzzle(gameUrl, theme);
	for (let i = 0; i < GUEST_TRIES && answer?.status == 200 && !answer.rated && readProgress(storage()).done.includes(answer.puzzle.id); i++) {
		answer = await getNextPuzzle(gameUrl, theme);
	}
	return answer;
}

/**
 * @description The browser's localStorage, or null where reading it throws (site data blocked): a guest then just has no counts
 * @return {[object]} storage
 */
function storage() {
	try { return window.localStorage; } catch { return null; }
}

/* ---------------------------------------------------------------- */
// Panel
/* ---------------------------------------------------------------- */
/**
 * @description What the panel says for the board's state
 * @param  {[object]} state [{ kind: "play" | "solved" | "failed" | "error", failed?, noBest?, status? }: puzzle/board.js onState]
 * @param  {[function]} t [the language's t]
 * @return {[string]} text
 */
function stateText(state, t) {
	if (state.kind === "play") { return t("Your move"); }
	if (state.kind === "solved") { return state.failed ? t("Puzzle finished") : t("Solved"); }
	if (state.kind === "failed") { return state.noBest ? t("Not the move. Try again.") : t("Not the move. Try again, or see the move."); }
	return state.status == 429 ? t("Too many requests. Wait a moment.") : t("The move couldn't be checked. Try again.");
}

/**
 * @description The board's state on the panel: its text, See the move, Next puzzle & what's shown once the puzzle is over
 * @param  {[object]} state [puzzle/board.js onState]
 */
function onState(state) {
	statusText.textContent = stateText(state, t);
	showBtn.hidden = state.kind !== "failed" || !!state.noBest;
	if (state.kind !== "solved" && state.kind !== "failed") { return; }
	nextBtn.hidden = false; // STAYS UNTIL THE NEXT PUZZLE: A FAILED ONE CAN BE LEFT
	infoText.textContent = t("Puzzle rating {rating}", { rating: current.puzzle.rating });
	if (/^https:\/\/lichess\.org\//.test(current.puzzle.url || "")) { // ONLY LICHESS'S OWN LINKS
		sourceLink.href = current.puzzle.url;
		sourceLink.hidden = false;
	}
	if (!current.rated) { addProgress(storage(), current.puzzle.id, state.kind === "solved"); } // COUNTED ONCE PER PUZZLE
	if (state.rating) { lastChange = state.rating; }
	showRating(lastChange);
	keepFocus();
	whenOver();
}

let whenOver = () => { }; // THE PAGE'S: A PHONE WITH NO ROOM FOR THE PANEL SHOWS THE RESULT IN THE MENU (pages/puzzles). NOT REQUIRED HERE: menu/index.js -> moves -> THIS FILE IS A CYCLE

/**
 * @description What runs each time a puzzle is solved or a move is wrong, after the panel shows it
 * @param  {[function]} handler
 */
function onPuzzleOver(handler) { whenOver = handler; }

/**
 * @description A focused button that just hid itself hands focus to the status, so the player stays in the panel & hears it
 */
function keepFocus() {
	if ((showBtn.hidden && document.activeElement === showBtn) || (nextBtn.hidden && document.activeElement === nextBtn)) { statusText.focus(); }
}

/**
 * @description What the rating line's three parts say
 * @param  {[object]} parts [{ rated, rating, provisional, diff (null: no counted result), solved, failed (a guest's count) }]
 * @return {[object]} { label: the "Your puzzle rating" label shows, value, change: signed, "" for none }
 */
function ratingParts({ rated, rating, provisional, diff, solved, failed }) {
	if (!rated) { return { label: false, value: t("Solved {solved} · Failed {failed}", { solved, failed }), change: "" }; }
	return { label: true, value: `${rating}${provisional ? "?" : ""}`, change: diff == null ? "" : `${diff >= 0 ? "+" : ""}${diff}` };
}

/**
 * @description The player's puzzle rating ("?" while provisional) & its change after a counted result, or a guest's count
 * @param  {[object]} change [{ before, after } after a counted result, else null]
 */
function showRating(change) {
	const say = function (el, text) { if (el.textContent !== text) { el.textContent = text; } }; // aria-live: THE SAME TEXT WRITTEN AGAIN IS READ AGAIN
	let parts;
	if (!current.rated) { parts = ratingParts({ rated: false, ...readProgress(storage()) }); }
	else if (!current.puzzle_rating) { parts = { label: false, value: "", change: "" }; }
	else {
		const summary = current.puzzle_rating;
		if (change) { summary.rating = Math.round(change.after); } // THE NEXT PUZZLE'S ANSWER BRINGS THE NEW provisional
		const diff = change ? Math.round(change.after) - Math.round(change.before) : null;
		parts = ratingParts({ rated: true, rating: summary.rating, provisional: summary.provisional, diff });
	}
	ratingLabel.hidden = !parts.label;
	say(ratingValue, parts.value);
	say(ratingChange, parts.change);
}

/**
 * @description The panel's buttons & theme list, once
 */
function startPanel() {
	started = true;
	panel.hidden = false;
	setPanelTitle(t("Puzzle"));
	const theme = new URLSearchParams(window.location.search).get("theme") || "";
	themeSelect.append(new Option(t("Any theme"), ""));
	for (const [name, label] of THEMES) { themeSelect.append(new Option(t(label), name)); }
	themeSelect.value = THEMES.some(function ([name]) { return name === theme; }) ? theme : "";
	themeSelect.addEventListener("change", function () {
		window.location.assign(puzzlesHref(themeSelect.value));
	});
	showBtn.addEventListener("click", function () { board.showBest(); });
	nextBtn.addEventListener("click", function () { nextPuzzle(theme); });
}

/**
 * @description Loads the next puzzle in place, no page load. A guest asks again while it's one they've done
 * @param  {[string]} theme [the page's ?theme=, "" for any]
 */
async function nextPuzzle(theme) {
	if (game.currSlide || game.stepSlide) { return; } // A MOVE STILL SLIDING WOULD LAND ON THE NEXT PUZZLE'S BOARD
	nextBtn.disabled = true;
	const answer = await askPuzzle(game.GAME_URL, theme);
	nextBtn.disabled = false;
	if (answer?.status != 200 || answer.serverError) {
		statusText.textContent = t("No puzzle could be loaded. Try again later.");
		return statusText.focus(); // A DISABLED BUTTON CAN LOSE FOCUS
	}
	preparePuzzle(answer);
	loadPuzzleBoard();
	setMoves([], answer.puzzle.fen); // THE LAST PUZZLE'S MOVES GO
	startPuzzle();
	statusText.focus(); // NEXT PUZZLE IS HIDDEN NOW
}


// Named one by one: a file that imports these by name only finds names it can read here
module.exports = { ratingParts, askPuzzle, preparePuzzle, loadPuzzleBoard, startPuzzle, puzzleMove, stateText, onPuzzleOver };
