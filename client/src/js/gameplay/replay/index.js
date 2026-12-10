/*
 *  index.js  --  chess frontend
 *	Replay Viewer (#78)
 *	Steps through a finished game on the read-only board (/replay/:gameId): the bar under the board (first, back, forward, last & the
 *	move, "12... Nxe4"), Left, Right, Home & End. Every position comes from replay/positions.js, the board draws it with showPosition.
 *	The analysis board (/analysis, gameplay/freeboard) steps through its line with the same stepper (startSteps, setLine, onStep)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game, chessInst } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE BOARD THAT'S DRAWN
const { showPosition, startSlide, onReadOnlySlide, playMoveSound } = require("../moves/index.js"); // DRAWS A POSITION ON THE READ-ONLY BOARD, SLIDES A STEP & ITS SOUND
const { showStatus } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { setCurrentPly, onMoveSelect, setMoveLabels } = require("../movelist/index.js"); // THE MOVE LIST'S HIGHLIGHT, ITS CLICKS & THE REVIEW'S LABELS
const { getReview } = require("../validate/index.js"); // REQUESTS TO THE CHESS SERVER (/api/chess)
const { useLocalEval, showLocalEval } = require("../analysis/index.js"); // THE BAR BESIDE THE BOARD, FILLED FROM THE REVIEW
const { createReview } = require("../review/index.js"); // THE GAME REVIEW: LABELS, GRAPH & ACCURACY (#91)
const { monitorState3D, currentView, VIEWS, skipNextAnimation3D } = require("../renderer/index.js"); // THE 3D ROOM'S MONITOR OWNS THE KEYS WHILE IT'S ZOOMED IN, WHICH BOARD IS ON
const { arrowKey } = require("../../pages/utils/nav.js"); // W, A, S & D ARE THE ARROWS
const { buildPositions, checkReplay, moveLabel, stepPlan } = require("./positions.js"); // EVERY POSITION OF THE GAME, WITH ITS FACING
const { replayKeyAction } = require("./keys.js"); // WHAT A KEY DOES HERE
const { analysisLink } = require("../freeboard/board.js"); // THE ANALYZE LINK'S PATH
const { startExplorer } = require("../explorer/page.js"); // THE OPENING EXPLORER (#93)
const { peekSheet } = require("../movelist/peekSheet.js"); // A REPLAY'S PEEK SHEET LINE: THE RESULT & THE MOVE, THEN THE REVIEW
const { reviewPeek } = require("../review/view.js"); // THAT LINE BEFORE A REVIEW
const { peekEvent, idleResult } = require("./peek.js"); // WHAT A STEP, THE REVIEW OR A STOP SETS & SAYS THERE

const bar = document.getElementById("replayBar"); // THE BAR UNDER THE BOARD
const firstBtn = document.getElementById("replayFirst");
const backBtn = document.getElementById("replayBack");
const forwardBtn = document.getElementById("replayForward");
const lastBtn = document.getElementById("replayLast");
const moveText = document.getElementById("replayMove"); // "12... Nxe4", SCREEN READERS HEAR EACH STEP
const moveListPanel = document.getElementById("moveList"); // ITS OWN KEYS MOVE BETWEEN THE ROWS
const analyzeLink = document.getElementById("replayAnalyze"); // A REPLAY'S POSITION ON THE ANALYSIS BOARD (HIDDEN THERE ITSELF)

let positions = []; // replay/positions.js buildPositions()
let index = 0; // THE POSITION ON THE BOARD, 0 = THE START
let pending = null; // THE POSITION A SLIDE IS GOING TO, null WHILE NOTHING SLIDES
let stepHandler = null; // onStep
let explorer = null; // THE OPENING EXPLORER OF A REPLAY (startReplay), THE ANALYSIS BOARD RUNS ITS OWN
let replayPeek = null; // { reviewable, result, review, saidShown }: A REPLAY'S PEEK LINE (startReplay, replay/peek.js), null ON THE ANALYSIS BOARD

/* ---------------------------------------------------------------- */
// Start
/* ---------------------------------------------------------------- */
/**
 * @description Starts the replay once the read-only board has loaded the game (pages/play/index.js). It opens on the last position, like
 * the game's own board. Saved moves that can't be played, or don't lead to the saved board (old or damaged data), leave the board on
 * the server's final position with a message & no bar: a wrong position is never shown
 * @param  {[object]} response [the game, from renderCanvas()]
 */
export function startReplay(response) {
	const result = idleResult(response, document.getElementById("resultDisplay").textContent.trim()); // showReadOnlyMenu FILLED IT IN renderCanvas, BEFORE THIS
	try {
		positions = buildPositions(response.moves || [], response.start_params?.fen);
		if (!checkReplay(positions, response.game_board)) { throw new Error("The saved moves don't lead to the saved board"); }
	} catch (err) {
		console.log(err);
		positions = [];
		peekSheet().setText(reviewPeek({ kind: "idle", result, move: "" }, t)); // NO STEPS: THE RESULT, OR Moves, & NO REVIEW
		return showStatus("replay", t("This game's moves can't be replayed. Showing its final position."));
	}
	analyzeLink.hidden = false; // show() KEEPS ITS href ON THE POSITION SHOWN
	if (response.mode !== "cards") { // THE GAME'S OWN NEXT MOVE STEPS FORWARD, NO OTHER MOVE CAN BE PLAYED ON A REPLAY
		explorer = startExplorer({
			onPlay: function () { if (pending === null) { go(index + 1); } }, // A SECOND CLICK WHILE THE MOVE SLIDES WOULD SKIP THE NEXT ONE
			canPlay: function (move, position) {
				const next = positions[position.index + 1]?.move;
				return Boolean(next) && next.from === move.from && next.to === move.to && (next.promotion || undefined) === move.promotion;
			},
		});
	}
	replayPeek = { reviewable: canReview(response), result, review: false, saidShown: false }; // BEFORE startSteps: ITS FIRST show() SETS THE IDLE LINE
	startSteps(positions, positions.length - 1);
	startReview();
}

/**
 * @description Whether a replay can be reviewed: not an aborted game, one with no moves or one too long (the server's MAX_REVIEW_PLIES)
 * @param  {[object]} response [the game, from renderCanvas()]
 * @return {[boolean]}
 */
function canReview(response) {
	const plies = positions.length - 1;
	return !(response.mode === "cards" || response.reason == "abort" || plies < 1 || plies > 400); // 400: THE SERVER'S MAX_REVIEW_PLIES (server/utils/review.js)
}

/**
 * @description The peek sheet's line while no review is running or shown: the result of a finished game (replay/peek.js idleResult) or Moves, the move shown (#replayMove) & the Review button when the game can be reviewed
 */
function idlePeek() {
	const sheet = peekSheet();
	sheet.setText(reviewPeek({ kind: "idle", result: replayPeek.result, move: moveText.textContent }, t));
	sheet.setAct(replayPeek.reviewable ? { label: t("Review"), target: "replayReview" } : null);
}

/**
 * @description One peek event on a replay (replay/peek.js peekEvent): sets the line & its Review button, says it when the closed sheet should
 * @param  {[object]} event [{ kind: "step" | "idle" } or the review's onPeek { kind, title, detail, act }]
 */
function applyPeek(event) {
	const out = peekEvent(replayPeek, event);
	replayPeek.review = out.review;
	replayPeek.saidShown = out.saidShown;
	if (out.idle) { return idlePeek(); }
	const sheet = peekSheet();
	if (out.line) {
		sheet.setText(out.line);
		sheet.setAct(out.act ? { label: t("Review"), target: "replayReview" } : null);
	}
	if (out.say) { sheet.say(out.say); }
}

/**
 * @description The Review button of a replay (#91): the server reviews the game once, the page asks until it's made, then the moves get
 * their labels & each step fills the bar & draws the engine's move (gameplay/review/index.js). Not for an aborted game, one with
 * no moves or one too long to review (the server's MAX_REVIEW_PLIES). /replay/:gameId?review=1 starts it at once
 */
function startReview() {
	const asked = new URLSearchParams(window.location.search).get("review"); // HOME'S & THE MENU'S REVIEW LINKS
	if (!replayPeek.reviewable) {
		if (asked) { showStatus("replay", t("This game can't be reviewed")); }
		return;
	}
	const box = document.getElementById("reviewBox");
	const button = document.getElementById("replayReview");
	let barOn = false;
	const review = createReview({
		post: function () { return getReview(game.GAME_URL, game.GAME_ID); },
		setMoveLabels,
		showEval: function (chance) {
			if (!barOn) { useLocalEval(); barOn = true; } // THE BAR SHOWS THE REVIEW'S NUMBERS, THE SERVER ISN'T ASKED AGAIN
			showLocalEval(Math.round(chance));
		},
		setArrow: function (arrow) { game.engineArrow = arrow; game.refresh = true; }, // THE ENGINE'S MOVE FROM THE POSITION SHOWN (draw/index.js drawAnnotations)
		goToPly: go,
		onStep,
		currentPly: at,
		playedAt: (i) => (i > 0 && positions[i] ? { san: positions[i].move.san, fenBefore: positions[i - 1].fen } : null), // THE LINE UNDER THE GRAPH
		t,
		onPeek: applyPeek,
		onIdle: function () { applyPeek({ kind: "idle" }); }, // STOPPED BEFORE IT WAS SHOWN
		elements: {
			button,
			status: document.getElementById("reviewStatus"),
			panel: document.getElementById("reviewPanel"),
			graph: document.getElementById("reviewGraph"),
			graphLine: document.getElementById("reviewGraphLine"),
			graphCursor: document.getElementById("reviewGraphCursor"),
			graphDots: document.getElementById("reviewGraphDots"),
			note: document.getElementById("reviewNote"),
			summary: document.getElementById("reviewSummary"),
		},
	});
	box.hidden = false;
	button.addEventListener("click", function () { // THE REVIEW IS 2D ONLY (THE ARROW IS DRAWN ON THE 2D BOARD): IN 3D THE SAME REPLAY OPENS IN 2D WITH IT STARTED
		if (currentView() !== VIEWS.TWO_D) { return window.location.assign(`${window.location.pathname}?review=1`); }
		review.start();
	});
	window.addEventListener("pagehide", review.stop); // NO REQUEST IS LEFT ASKING ONCE THE PAGE IS GONE
	if (asked) { review.start(); }
}

/**
 * @description Starts the stepper on positions (what startReplay does once it has checked them, & the analysis board's line): the bar,
 * its buttons, the keys & the move list's clicks, then the position at index
 * @param  {[array]} stepPositions [replay/positions.js buildPositions()]
 * @param  {[number]} start [the position shown first]
 */
export function startSteps(stepPositions, start) {
	positions = stepPositions;
	document.body.classList.add("replay"); // THE BAR'S STRIP: THE BOARD, TRAYS & MOVE LIST MOVE UP (css/style.css --replay-bar-height)
	bar.hidden = false;
	firstBtn.addEventListener("click", function () { go(0); });
	backBtn.addEventListener("click", function () { go(at() - 1); });
	forwardBtn.addEventListener("click", function () { go(at() + 1); });
	lastBtn.addEventListener("click", function () { go(positions.length - 1); });
	onReadOnlySlide(landStep); // A STEP'S SLIDE LANDED (gameplay/draw)
	onMoveSelect(function (ply) { go(ply); }); // A MOVE IN THE LIST: THE POSITION AFTER IT
	document.addEventListener("keydown", handleReplayKey, true); // CAPTURE: BEFORE THE PAGE'S LEFT & RIGHT MOVE THE FOCUS (pages/utils/nav.js)
	show(start);
}

/**
 * @description New positions for the stepper (the analysis board played or loaded a line), showing index at once. A slide going stops
 * @param  {[array]} stepPositions [replay/positions.js buildPositions()]
 * @param  {[number]} i [the position shown]
 */
export function setLine(stepPositions, i) {
	positions = stepPositions;
	pending = null;
	show(i);
}

/**
 * @description Called at the end of every step, with the position on the board (the analysis board's turn & its listeners)
 * @param  {[function]} handler [handler(i, positions[i])]
 */
export function onStep(handler) {
	stepHandler = handler;
}

/* ---------------------------------------------------------------- */
// Keys
/* ---------------------------------------------------------------- */
/**
 * @description Left & Right step, Home & End go to the start & the end. Not while the menu is open, the move list or a text box has the
 * focus, the 3D monitor is zoomed in or a modifier is down (replay/keys.js). A held key repeats as jumps, never queued slides
 * @param  {[object]} e [the keydown]
 */
function handleReplayKey(e) {
	const focused = document.activeElement;
	const action = replayKeyAction(arrowKey(e), {
		menuOpen: game.menuToggled,
		inMoveList: moveListPanel.contains(focused) && !bar.contains(focused), // THE BAR CAN SIT IN THE PANEL (/analysis, layout/dock.js #panelSteps): ITS KEYS STILL STEP
		inTextBox: Boolean(focused && (["INPUT", "TEXTAREA", "SELECT"].includes(focused.tagName) || focused.isContentEditable)),
		monitorBusy: (monitorState3D() ?? "idle") !== "idle" || focused?.id === "monitorStop",
		modifier: e.altKey || e.ctrlKey || e.metaKey || e.shiftKey,
	});
	if (!action) { return; }
	e.preventDefault();
	e.stopPropagation();
	const targets = { first: 0, back: at() - 1, forward: at() + 1, last: positions.length - 1 };
	go(targets[action], { repeat: e.repeat });
}

/* ---------------------------------------------------------------- */
// Step
/* ---------------------------------------------------------------- */
/**
 * @description Where the replay is: the position a slide is going to, else the one on the board. A step during a slide counts from there
 * @return {[number]}
 */
function at() {
	return pending ?? index;
}

/**
 * @description Goes to a position (clamped to the game). One step slides (replay/positions.js stepPlan), anything further is set at once.
 * A held key, or a step while a slide is still going, is set at once too: the slide stops where it is & slides never queue up
 * @param  {[number]} target [the position, 0 = the start]
 * @param  {[object]} options [{ repeat: a held key }]
 */
function go(target, { repeat = false } = {}) {
	if (!positions.length) { return; }
	const sliding = pending !== null || game.tiles.some(function (tile) { return tile.isSliding; });
	const from = at();
	const plan = stepPlan(positions, from, target, { animate: !repeat && !sliding });
	if (!plan) { return; }
	if (plan.kind === "forward") { // THE MOVE SLIDES LIKE THE OPPONENT'S IN A GAME (knights hop), IT'S PLAYED WHEN IT LANDS
		pending = from + 1;
		game.moveObj = { from: plan.move.from, to: plan.move.to, promotion: plan.move.promotion };
		game.stepSlide = true; // IT LANDS ON landStep, NOT AS A MOVE (moves/index.js landSlide)
		game.opposingMove = true; // NOTHING IS PICKED UP WHILE IT SLIDES
		return startSlide(plan.move.from, plan.move.to);
	}
	if (plan.kind === "back") { // THE MOVE SLIDES IN REVERSE, to -> from, FACING THE WAY IT DID BEFORE (KNIGHTS HOP BACKWARDS). THE POSITION BEFORE IT
		// IS SET WHEN IT LANDS: THE TAKEN PIECE COMES BACK (EN PASSANT BESIDE IT) & CASTLING'S ROOK GOES HOME
		const { move } = plan;
		if (move.promotion && currentView() !== VIEWS.THREE_D) { // A PROMOTED PIECE TURNS BACK INTO ITS PAWN FIRST (3D DOES THAT ITSELF, animateUndo)
			chessInst.remove(move.to);
			chessInst.put({ type: "p", color: move.color }, move.to); // put() TAKES A PAWN ON THE LAST RANK, load() WOULD REFUSE THE FEN
		}
		pending = from - 1;
		game.moveObj = { from: move.to, to: move.from, face: plan.face || undefined };
		game.stepSlide = true;
		game.opposingMove = true;
		return startSlide(move.to, move.from);
	}
	pending = null;
	skipNextAnimation3D(); // A JUMP IS SET AT ONCE ON 3D TOO
	show(plan.target);
}

/**
 * @description A step's slide landed: its sound (the menu's Sound setting), then the position it was going to. It lands halfway through
 * drawing a frame (gameplay/draw), so the position is set a tick later, once that frame is done: set now, the rest of the frame would
 * draw the old board & no new frame would come (like updateOpponentStateSlide's tick). A jump meanwhile wins (pending is cleared)
 */
function landStep() {
	if (pending === null) { return; }
	const to = pending;
	playMoveSound();
	setTimeout(function () {
		if (pending !== to) { return; }
		pending = null;
		show(to);
	});
}

/**
 * @description Puts a position on the board at once & updates the bar
 * @param  {[number]} i [the position]
 */
function show(i) {
	game.stepSlide = false; // THE SLIDE LANDED, OR A JUMP WON
	const { fen, facing, move } = positions[i];
	showPosition({ fen, facing, lastMove: move ? [move.from, move.to] : null });
	index = i;
	const label = moveLabel(positions, i);
	moveText.textContent = label === "Start" ? t("Start", {}, "replay") : label; // A MOVE (SAN) IS NEVER LOOKED UP
	setCurrentPly(i || null); // THE START HAS NO MOVE
	const focused = document.activeElement;
	firstBtn.disabled = backBtn.disabled = i === 0;
	forwardBtn.disabled = lastBtn.disabled = i === positions.length - 1;
	if (focused?.disabled && bar.contains(focused)) { (i === 0 ? forwardBtn : backBtn).focus(); } // A BUTTON THAT JUST TURNED OFF WOULD DROP THE FOCUS TO THE PAGE
	if (!analyzeLink.hidden) { analyzeLink.href = analysisLink(game.GAME_ID, i); }
	explorer?.show({ fen, index: i, line: positions });
	if (replayPeek) { applyPeek({ kind: "step" }); } // THE IDLE LINE FOLLOWS THE MOVE, THE REVIEW SETS ITS OWN (onStep)
	stepHandler?.(i, positions[i]);
}
