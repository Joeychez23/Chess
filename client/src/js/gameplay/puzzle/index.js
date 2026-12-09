/*
 *  index.js  --  chess frontend
 *	Puzzle Page's Board (#135, #136, #137)
 *	The puzzles page (/puzzles): puzzle/board.js on this page's modules, & its panel in the move list (#puzzlePanel). Two modes: a
 *	gauntlet (signed in: the server decides each box, its boxes, Retry, See the move, Next, Forfeit, then the result card) &
 *	unlimited (anyone, nothing recorded), with the mode tabs & the form that starts either. The server checks every move
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { countStartPieces } = require("../utils/index.js"); // HOW MANY PIECES EACH SIDE STARTED WITH
const { showPosition, playMoveSound, refreshData, startSlide, onReadOnlySlide } = require("../moves/index.js"); // DRAWS A POSITION, THE MOVE SOUND, PUTS THE BOARD BACK, SLIDES
const draw = require("../draw/index.js"); // NEW drawScreen FOR THE SIDE AT THE BOTTOM. NOT DESTRUCTURED: IT REACHES moves/index.js, WHICH REACHES THIS FILE
const { setMoves, setPanelTitle } = require("../movelist/index.js"); // THE MOVE LIST PANEL & ITS TITLE
const { peekSheet } = require("../movelist/peekSheet.js"); // THE PHONE'S PEEK SHEET: ITS LINE & BUTTON
const { getNextPuzzle, sendPuzzleMove, startGauntlet, sendGauntletMove, gauntletAction, cardAction } = require("../validate/index.js");
const { t, tm } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json), tm: A SERVER MESSAGE
const { confirmPress } = require("../../pages/utils/confirm.js"); // FORFEIT ASKS "Are you sure?" FIRST
const { createPuzzleBoard } = require("./board.js");
const { playerColor } = require("./rules.js");
const { THEMES, puzzlesHref } = require("./themes.js"); // LICHESS'S THEME NAMES & THEIR LABELS, ALSO HOME'S PUZZLES BOX
const { DEFAULT_MIN, LENGTHS, rangeParam, readRangeParam, cardLine, practiceAnswer } = require("./gauntlet.js");
const { drawBoxes, drawCard, fillRangeSelect, fillLengthSelect } = require("./card.js");

const PANEL_IDS = ["gauntletHead", "gauntletBoxes", "puzzleStatus", "puzzleInfo", "puzzleShow", "puzzleRetry", "puzzleNext", "gauntletForfeit",
	"puzzleSource", "gauntletShowNote", "gauntletCard", "puzzleMode", "modeGauntlet", "puzzleForm", "puzzleLength", "puzzleStart", "gauntletSignIn",
	"gauntletResume"]; // WHAT panelView SHOWS OR HIDES

const el = (id) => document.getElementById(id);
const panel = el("puzzlePanel"); // IN THE MOVE LIST PANEL, ABOVE THE ROWS
const statusText = el("puzzleStatus");
const infoText = el("puzzleInfo");
const showBtn = el("puzzleShow");
const retryBtn = el("puzzleRetry");
const nextBtn = el("puzzleNext");
const forfeitBtn = el("gauntletForfeit");
const sourceLink = el("puzzleSource");
const countText = el("gauntletCount");
const lineText = el("gauntletLine");
const boxList = el("gauntletBoxes");
const cardBody = el("gauntletResult"); // THE CARD'S <article>, card.js FILLS IT
const saveBtn = el("gauntletSave");
const featureBtn = el("gauntletFeature");
const newBtn = el("gauntletNew");
const modeTabs = { gauntlet: el("modeGauntlet"), unlimited: el("modeUnlimited") };
const form = el("puzzleForm");
const rangeSelect = el("puzzleRange");
const lengthSelect = el("puzzleLength");
const themeSelect = el("puzzleTheme");
const startBtn = el("puzzleStart");
const note = el("gauntletNote");

let current = null; // THE PUZZLE ON THE BOARD: { mode: "gauntlet" | "unlimited", puzzle, gauntlet, solution (once the box is decided), open (unlimited: getGauntlet's answer at load) }
let card = null; // THE FINISHED GAUNTLET'S CARD, SHOWN INSTEAD OF THE PUZZLE
let over = false; // UNLIMITED: THE PUZZLE ON THE BOARD WAS SOLVED OR A MOVE WAS WRONG
let tab = null; // THE FORM'S MODE TAB, null UNTIL panelView PICKS ONE
let started = false; // THE PANEL'S LISTENERS ARE ADDED ONCE
let settings = { theme: "", range: rangeParam(DEFAULT_MIN) }; // THE PAGE'S ?theme= & ?range=, UNLIMITED'S NEXT PUZZLE ASKS FOR THE SAME

const board = createPuzzleBoard({
	game, playMoveSound, refreshData, setMoves, showPosition, countStartPieces, slide, onState,
	send: function (ply, move) { // request() NEVER REJECTS: NO ANSWER IS undefined
		if (current.mode === "unlimited") { return sendPuzzleMove(game.GAME_URL, current.puzzle.id, ply, move); }
		if (current.gauntlet.decided) { return Promise.resolve(practiceAnswer(current.solution, ply, move)); } // PRACTICE: NOTHING IS SENT
		return sendGauntletMove(game.GAME_URL, ply, move).then(onGauntletAnswer);
	},
});
const { loadPuzzleBoard } = board;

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
 * @param  {[object]} answer [GET /puzzle/next's 200 answer { puzzle }, or the gauntlet's { gauntlet, puzzle, solution? }]
 * @param  {[string]} mode ["gauntlet" | "unlimited"]
 * @param  {[object]} open [unlimited: getGauntlet's answer at load, {} when none came; null when not asked (a guest)]
 */
function preparePuzzle(answer, mode = "unlimited", open = null) {
	current = { mode, puzzle: answer.puzzle, gauntlet: answer.gauntlet || null, solution: answer.solution || null, open };
	card = null;
	board.preparePuzzle(answer.puzzle);
}

/**
 * @description Loads the prepared puzzle on a board that's already up (Next & Retry): startGame isn't run again, so drawScreen is
 * rebuilt here. Without it the board stayed drawn from the last puzzle's side while the slide used the new one
 */
function loadInPlace() {
	loadPuzzleBoard();
	draw.handleInitialData();
}

/**
 * @description Shows the panel for the puzzle on the board, then plays the opponent's first move. The panel's listeners are added
 * the first time
 */
function startPuzzle() {
	if (!started) { startPanel(); }
	statusText.textContent = "";
	over = false;
	render();
	board.startPuzzle();
}

/**
 * @description The picked move, unless the card shows: the run is over, the move is put back & nothing is sent
 */
function puzzleMove() {
	if (card) { return refreshData(game.response); }
	board.puzzleMove();
}

/**
 * @description What getGauntlet's answer at load says for unlimited's panel
 * @param  {[object]} answer [current.open]
 * @return {[object]} { open: a gauntlet waits, lost: it waits but its puzzle can't be read (only Forfeit is left), unknown: it couldn't be checked }
 */
function waiting(answer) {
	if (!answer || (answer.status == 404 && answer.message === "No open gauntlet")) { return {}; }
	if (answer.status == 200 && !answer.serverError) { return { open: true }; }
	if (answer.status == 404 && answer.message === "Puzzle not found") { return { open: true, lost: true }; }
	return { unknown: true }; // NO ANSWER, 429, 503: THE NOTE SAYS SO. START STAYS, ITS 409 BRINGS AN OPEN ONE
}

/**
 * @description A gauntlet answer from a page another tab overtook: it decided the box, moved on or ended the run
 * @param  {[object]} answer [a move's, See the move's, Next's or Forfeit's]
 * @return {[boolean]} stale [the page reloads to show the run as the server has it]
 */
function stale(answer) {
	return answer?.status == 409 || (answer?.status == 404 && ["No open gauntlet", "Puzzle not found"].includes(answer.message)); // A GONE PUZZLE RELOADS INTO THE FORFEIT-ONLY PANEL
}

/**
 * @description A gauntlet move's answer: one that decides the box keeps its solution & link & redraws the boxes. A page another
 * tab overtook reloads
 * @param  {[object]} answer [POST /gauntlet/move's]
 * @return {[object]} answer [for the board]
 */
function onGauntletAnswer(answer) {
	if (stale(answer)) { window.location.reload(); }
	if (answer?.status == 200 && answer.box) { decide(answer); }
	return answer;
}

/**
 * @description The current box is decided: its solution, the Lichess link & the gauntlet with the box's result
 * @param  {[object]} answer [{ solution, url, gauntlet }]
 */
function decide({ solution, url, gauntlet }) {
	current.solution = solution;
	current.puzzle = { ...current.puzzle, url };
	current.gauntlet = gauntlet;
	render();
}

/* ---------------------------------------------------------------- */
// Panel
/* ---------------------------------------------------------------- */
/**
 * @description What the panel says for the board's state
 * @param  {[object]} state [{ kind: "play" | "solved" | "failed" | "error", failed?, noBest?, status? }: puzzle/board.js onState]
 * @param  {[function]} t [the language's t]
 * @param  {[string]} mode ["gauntlet": the box line below says what a wrong move cost]
 * @return {[string]} text
 */
function stateText(state, t, mode) {
	if (state.kind === "play") { return t("Your move"); }
	if (state.kind === "solved") { return state.failed ? t("Puzzle finished") : t("Solved"); }
	if (state.kind === "failed" && mode === "gauntlet") { return t("Not the move"); }
	if (state.kind === "failed") { return state.noBest ? t("Not the move. Try again.") : t("Not the move. Try again, or see the move."); }
	return state.status == 429 ? t("Too many requests. Wait a moment.") : t("The move couldn't be checked. Try again.");
}

/**
 * @description What the panel shows for a mode, no DOM
 * @param  {[object]} state [{ mode: "gauntlet" | "unlimited" | "card", signedIn, tab: "gauntlet" | "unlimited" (the form's, unlimited
 * only), open (a gauntlet waits), lost (it waits but its puzzle can't be read: Forfeit instead of Resume), decided, box (the current box's result), last (the last box), over (unlimited: solved or failed) }]
 * @return {[object]} { show: { id: true }, every id of PANEL_IDS not in it is hidden; tab: the form's tab; start, next: the buttons' English }
 */
function panelView({ mode, signedIn = false, tab = null, open = false, lost = false, decided = false, box, last = false, over = false }) {
	const show = {};
	const on = (...ids) => { for (const id of ids) { show[id] = true; } };
	if (open || (tab !== "gauntlet" && tab !== "unlimited")) { tab = signedIn && !open ? "gauntlet" : "unlimited"; } // A GAUNTLET WAITS: ONLY UNLIMITED CAN START
	const view = { show, tab, start: tab === "gauntlet" ? "Start gauntlet" : "Play", next: last ? "Finish" : "Next puzzle" };
	if (mode === "card") {
		on("gauntletCard");
		return view;
	}
	on("puzzleStatus", "puzzleInfo");
	if (mode === "gauntlet") {
		on("gauntletHead", "gauntletBoxes", "puzzleShow", "gauntletForfeit");
		if (decided) { on("puzzleNext", "puzzleSource"); } else { on("gauntletShowNote"); } // THE SERVER SENDS NO LINK BEFORE THE BOX IS DECIDED
		if (decided && box === "missed") { on("puzzleRetry"); }
		return view;
	}
	on("puzzleMode", "puzzleForm");
	if (!open) { on("modeGauntlet"); }
	if (open) { on(lost ? "gauntletForfeit" : "gauntletResume"); }
	if (tab === "gauntlet") { on("puzzleLength", signedIn ? "puzzleStart" : "gauntletSignIn"); } else { on("puzzleStart"); }
	if (over) { on("puzzleNext", "puzzleSource"); }
	return view;
}

/**
 * @description The puzzle's line in the phone's peek sheet, no DOM
 * @param  {[object]} state [{ show: panelView's, status, info, count: the texts on the page, labels: { id: a button's text }, t }]
 * @return {[object]} { title, detail, act: { label, target: the button's id } | null }
 */
function puzzlePeek({ show, status, info, count, labels, t }) {
	const target = show.puzzleNext ? "puzzleNext" : show.puzzleShow ? "puzzleShow" : show.puzzleRetry ? "puzzleRetry"
		: show.gauntletCard ? "gauntletNew" : show.puzzleForm && show.puzzleStart && !show.puzzleStatus ? "puzzleStart" : null; // A GUEST ON THE GAUNTLET TAB HAS NO START BUTTON; A PUZZLE ON THE BOARD WOULD BE ABANDONED
	return {
		title: (show.puzzleStatus && status) || t("Puzzle"),
		detail: (show.puzzleInfo && info) || (show.gauntletHead && count) || "", // THE CARD HIDES BOTH: THEIR LAST TEXT IS STALE
		act: target && { label: labels[target], target },
	};
}

/**
 * @description The panel, then its line & button in the phone's peek sheet (puzzlePeek)
 */
function render() {
	peek(drawPanel().show);
}

/**
 * @description The peek sheet's line & button from what the panel shows & its texts now
 * @param  {[object]} show [panelView's; by default read from the panel's hidden flags]
 */
function peek(show = Object.fromEntries(PANEL_IDS.map((id) => [id, !el(id).hidden]))) {
	const view = puzzlePeek({
		show, status: statusText.textContent, info: infoText.textContent, count: countText.textContent, t,
		labels: { puzzleNext: nextBtn.textContent, puzzleShow: showBtn.textContent, puzzleRetry: retryBtn.textContent, gauntletNew: newBtn.textContent, puzzleStart: startBtn.textContent },
	});
	peekSheet().setText(view);
	peekSheet().setAct(view.act);
	if (show.puzzleStatus && statusText.textContent) { peekSheet().say(statusText.textContent); } // #puzzleStatus IS HIDDEN IN THE CLOSED SHEET
}

/**
 * @description Shows the panel for the mode, the box & the form's tab: what panelView shows, the boxes, the head & the info line
 * @return {[object]} view [panelView's]
 */
function drawPanel() {
	const gauntlet = current.gauntlet;
	const waits = waiting(current.open);
	const view = panelView({
		mode: card ? "card" : current.mode, signedIn: !!game.SIGNED_IN, tab, open: !!waits.open, lost: !!waits.lost, over,
		decided: !!gauntlet?.decided, box: gauntlet?.boxes[gauntlet.index], last: !!gauntlet && gauntlet.index === gauntlet.length - 1,
	});
	tab = view.tab;
	for (const id of PANEL_IDS) { el(id).hidden = !view.show[id]; }
	if (!/^https:\/\/lichess\.org\//.test(current.puzzle.url || "")) { sourceLink.hidden = true; } // ONLY LICHESS'S OWN LINKS
	else { sourceLink.href = current.puzzle.url; }
	nextBtn.textContent = t(view.next);
	startBtn.textContent = t(view.start);
	for (const [name, button] of Object.entries(modeTabs)) {
		button.setAttribute("aria-selected", String(name === tab));
		button.tabIndex = name === tab ? 0 : -1; // THE ARROW KEYS MOVE BETWEEN THE TABS
	}
	form.setAttribute("aria-labelledby", modeTabs[tab].id);
	if (card) { return view; }
	const white = playerColor(current.puzzle.fen) === "w";
	if (current.mode === "unlimited") {
		say(infoText, white ? t("Find the best move for White. Nothing here is recorded.") : t("Find the best move for Black. Nothing here is recorded."));
		return view;
	}
	countText.textContent = t("Box {n} of {length}", { n: gauntlet.index + 1, length: gauntlet.length });
	lineText.textContent = cardLine(gauntlet, t);
	drawBoxes(boxList, { boxes: gauntlet.boxes, length: gauntlet.length, current: gauntlet.index });
	if (!gauntlet.decided) {
		say(infoText, white ? t("Find the best move for White. One wrong move turns this box red.") : t("Find the best move for Black. One wrong move turns this box red."));
		return view;
	}
	say(infoText, gauntlet.boxes[gauntlet.index] === "missed" ? t("Box {n} is missed and stays red. Retry it for practice, or go on.", { n: gauntlet.index + 1 }) : "");
	return view;
}

/**
 * @description Writes a text only when it changed: aria-live reads the same text written again, again
 * @param  {[object]} node
 * @param  {[string]} text
 */
function say(node, text) {
	if (node.textContent !== text) { node.textContent = text; }
}

/**
 * @description The board's state on the panel: its text & what's shown once the puzzle is over
 * @param  {[object]} state [puzzle/board.js onState]
 */
function onState(state) {
	statusText.textContent = stateText(state, t, current.mode);
	if (state.kind !== "solved" && state.kind !== "failed") { return render(); }
	over = true; // UNLIMITED'S NEXT PUZZLE & LINK SHOW. STAYS UNTIL THE NEXT PUZZLE: A FAILED ONE CAN BE LEFT
	render();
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
	if ([showBtn, retryBtn, nextBtn].some((button) => button.hidden && document.activeElement === button)) { statusText.focus(); }
}

/**
 * @description The panel's buttons, tabs & form, once
 */
function startPanel() {
	started = true;
	panel.hidden = false;
	setPanelTitle(t("Puzzle"));
	const params = new URLSearchParams(window.location.search);
	const theme = params.get("theme") || "";
	const min = readRangeParam(params.get("range"));
	settings = { theme: THEMES.some(([name]) => name === theme) ? theme : "", range: rangeParam(min ?? DEFAULT_MIN) };
	fillRangeSelect(rangeSelect, t);
	rangeSelect.value = settings.range;
	fillLengthSelect(lengthSelect);
	if (LENGTHS.includes(Number(params.get("length")))) { lengthSelect.value = params.get("length"); } // NEW GAUNTLET KEEPS THE LAST ONE'S
	el("gauntletSignIn").href = `/login?returnTo=${encodeURIComponent("/puzzles" + window.location.search)}`; // BACK TO THE SAME RANGE & THEME
	themeSelect.append(new Option(t("Any theme"), ""));
	for (const [name, label] of THEMES) { themeSelect.append(new Option(t(label), name)); }
	themeSelect.value = settings.theme;
	const waits = waiting(current.open);
	if (waits.lost) { say(note, t("This gauntlet's puzzle couldn't be loaded. Forfeit it to start another.")); }
	if (waits.unknown) { say(note, reason(current.open, "Your gauntlet couldn't be checked. Try again later.")); }

	showBtn.addEventListener("click", seeTheMove);
	retryBtn.addEventListener("click", retry);
	nextBtn.addEventListener("click", next);
	forfeitBtn.addEventListener("click", forfeit);
	saveBtn.addEventListener("click", function () { changeCard("save", saveBtn, "Saved"); });
	featureBtn.addEventListener("click", function () { changeCard("feature", featureBtn, "Featured on your profile"); });
	newBtn.addEventListener("click", function () {
		const href = puzzlesHref({ theme: card.theme, range: rangeParam(card.min) });
		window.location.assign(`${href}${href.includes("?") ? "&" : "?"}length=${card.length}`); // shortcut: puzzlesHref (themes.js) has no length, move it there when another page needs it
	});
	for (const [name, button] of Object.entries(modeTabs)) {
		button.addEventListener("click", function () { tab = name; render(); });
		button.addEventListener("keydown", moveTab);
	}
	form.addEventListener("submit", start);
}

/**
 * @description The arrow keys, Home & End move between the shown mode tabs & pick the one they land on, as a tablist does
 * @param  {[object]} e [keydown]
 */
function moveTab(e) {
	const tabs = Object.entries(modeTabs).filter(([, button]) => !button.hidden);
	const at = tabs.findIndex(([name]) => name === tab);
	const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: tabs.length - 1 }[e.key];
	if (to === undefined) { return; }
	e.preventDefault();
	const [name, button] = tabs[(to + tabs.length) % tabs.length];
	tab = name;
	render();
	button.focus();
}

/* ---------------------------------------------------------------- */
// Buttons
/* ---------------------------------------------------------------- */
/**
 * @description True while a move slides: it would land on the next puzzle's board
 */
function sliding() { return !!(game.currSlide || game.stepSlide); }

/**
 * @description See the move: an undecided box is marked missed by the server first, which sends the solution. Then the player's
 * next move is played
 */
async function seeTheMove() {
	if (current.mode === "gauntlet" && !current.gauntlet.decided) {
		showBtn.disabled = true;
		const answer = await gauntletAction(game.GAME_URL, "show");
		showBtn.disabled = false;
		if (stale(answer)) { return window.location.reload(); }
		if (answer?.status != 200 || answer.serverError) { return refused(answer, "The move couldn't be shown. Try again."); }
		decide(answer);
	}
	board.showBest(current.solution);
}

/**
 * @description Retry: the same puzzle again from its start, for practice. No request
 */
function retry() {
	if (sliding()) { return; }
	board.preparePuzzle(current.puzzle);
	loadInPlace();
	setMoves([], current.puzzle.fen); // THE TRY'S MOVES GO
	startPuzzle();
	statusText.focus(); // THE STATUS SAYS WHAT'S NEXT
}

/**
 * @description Next: the gauntlet's next box (or its card after the last), or unlimited's next puzzle, in place
 */
async function next() {
	if (sliding()) { return; }
	nextBtn.disabled = true;
	const gauntlet = current.mode === "gauntlet";
	const answer = gauntlet ? await gauntletAction(game.GAME_URL, "next") : await getNextPuzzle(game.GAME_URL, settings.theme, settings.range);
	nextBtn.disabled = false;
	if (gauntlet && stale(answer)) { return window.location.reload(); }
	if (answer?.status != 200 || answer.serverError) { return refused(answer, "No puzzle could be loaded. Try again later."); }
	if (answer.card) { return showCard(answer.card); }
	preparePuzzle(answer, current.mode, current.open);
	loadInPlace();
	setMoves([], answer.puzzle.fen); // THE LAST PUZZLE'S MOVES GO
	startPuzzle();
	statusText.focus(); // NEXT PUZZLE IS HIDDEN NOW
}

/**
 * @description Forfeit: the second press ends the run, its unplayed boxes forfeited, & shows its card
 */
async function forfeit() {
	if (!confirmPress(forfeitBtn)) { return; }
	forfeitBtn.disabled = true;
	const answer = await gauntletAction(game.GAME_URL, "forfeit");
	forfeitBtn.disabled = false;
	if (stale(answer)) { return window.location.reload(); }
	if (answer?.status != 200 || answer.serverError) { return refused(answer, "The gauntlet couldn't be forfeited. Try again."); }
	showCard(answer.card);
}

/**
 * @description A request that failed: the server's reason, or the fallback, in the status
 * @param  {[object]} answer [undefined when there was no answer]
 * @param  {[string]} fallback [English, for t]
 */
function refused(answer, fallback) {
	statusText.textContent = reason(answer, fallback);
	peek(); // ON A PHONE THE SHEET IS CLOSED: THE REASON SHOWS IN ITS PEEK
	statusText.focus(); // A DISABLED BUTTON CAN LOSE FOCUS
}

/**
 * @description Why a request failed: the server's reason, or the fallback
 * @param  {[object]} answer [undefined when there was no answer]
 * @param  {[string]} fallback [English, for t]
 * @return {[string]} text
 */
function reason(answer, fallback) {
	return answer?.message && !answer.serverError ? tm(answer.message) : t(fallback);
}

/* ---------------------------------------------------------------- */
// Card
/* ---------------------------------------------------------------- */
/**
 * @description The finished gauntlet's card in place of the puzzle, with Save, Feature on profile & New gauntlet
 * @param  {[object]} finished [the card]
 */
function showCard(finished) {
	card = finished;
	drawCard(cardBody, card, t);
	saveBtn.disabled = !!card.saved;
	featureBtn.disabled = false;
	note.textContent = "";
	render();
	cardBody.focus(); // ITS NAME & BOXES ARE READ
}

/**
 * @description Save or Feature on profile, said in the note. Featuring also saves
 * @param  {[string]} action ["save" | "feature"]
 * @param  {[object]} button [the one pressed]
 * @param  {[string]} done [the note's English when it worked]
 */
async function changeCard(action, button, done) {
	button.disabled = true;
	const answer = await cardAction(game.GAME_URL, card.id, action);
	if (answer?.status != 200 || answer.serverError) {
		button.disabled = false;
		return say(note, reason(answer, "That didn't work. Try again."));
	}
	card = answer.card || card;
	saveBtn.disabled = true; // SAVED EITHER WAY
	el("gauntletKeep").hidden = true; // "SAVE IT TO KEEP IT" NO LONGER HOLDS
	say(note, t(done));
	if (document.activeElement === button) { note.focus(); } // THE BUTTON IS DISABLED NOW
}

/* ---------------------------------------------------------------- */
// Form
/* ---------------------------------------------------------------- */
/**
 * @description Start gauntlet (it opens on a page load) or Play (unlimited on the range & theme picked)
 * @param  {[object]} e [submit]
 */
async function start(e) {
	e.preventDefault();
	const range = rangeSelect.value;
	if (tab !== "gauntlet") { return window.location.assign(puzzlesHref({ mode: "unlimited", range, theme: themeSelect.value })); }
	const min = readRangeParam(range) ?? DEFAULT_MIN;
	startBtn.disabled = true;
	const answer = await startGauntlet(game.GAME_URL, { min, max: min + 200, theme: themeSelect.value, length: Number(lengthSelect.value) });
	if (answer?.status == 200 || answer?.status == 409) { return window.location.assign("/puzzles"); } // 409: ONE IS ALREADY OPEN, IT OPENS
	startBtn.disabled = false;
	say(note, reason(answer, "The gauntlet couldn't be started. Try again."));
	startBtn.focus();
}


// Named one by one: a file that imports these by name only finds names it can read here
module.exports = { preparePuzzle, loadPuzzleBoard, startPuzzle, puzzleMove, stateText, onPuzzleOver, panelView, puzzlePeek };
