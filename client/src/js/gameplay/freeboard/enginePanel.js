/*
 *  enginePanel.js  --  chess frontend
 *	Engine Panel (#148)
 *	The analysis board's Stockfish (gameplay/engine): each position on the board is searched, its answer shows as a score, the depth,
 *	the evaluation bar, a blue arrow for the best move & the top lines in SAN (a click plays the line's first move, the pointer or the
 *	keyboard's focus on one puts the arrow on it). Stop / Go & a hidden tab stop it. While the engine downloads the score place says how far it is, & after a while a button offers the smaller
 *	one. On the bot's turn (Play against) the arrow & lines hide, the score, depth & bar stay. panelView & lineStep decide,
 *	createEnginePanel only puts that on the page
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { winChance, scoreText, pvSan } = require("../engine/uci.js");
const { createEngine } = require("../engine/index.js");
const { resultAt } = require("./line.js");

const LIMIT_KEY = "ENGINE_DEPTH"; // localStorage: THE MAX DEPTH LAST PICKED, 10 TO 30 ("0" WAS THE OLD NO LIMIT)
const fenOf = (line) => line.positions[line.index].fen; // THE POSITION SHOWN
const SENTENCE = { depth: "", progress: null, chance: null, lines: [], thinking: false, message: true, smaller: false }; // A VIEW WITH NO SCORE: THE SCORE PLACE HOLDS A SENTENCE
const RESULT_CHANCE = { "1-0": 100, "0-1": 0, "1/2-1/2": 50 }; // WHITE'S WIN CHANCE AT A FINISHED POSITION, BY ITS RESULT (line.js resultAt)

/* ---------------------------------------------------------------- */
// What It Shows
/* ---------------------------------------------------------------- */
/**
 * @description What the panel shows for an engine update
 * @param  {[object]} update [{ status, fen, depth, max, lines }, or { status: "loading", fen, percent, smaller }: gameplay/engine/index.js]
 * @param  {[string]} fen [the position on the board]
 * @param  {[function]} t [i18n]
 * @return {[object]} view [{ score, depth, progress (depth / max, null: no meter), chance (null: the bar is stale), lines: [{ score, moves, first } | null],
 * toggle: "Stop" | "Go" | null (hidden), thinking, message (true: the score place holds a sentence, not a score), smaller (the smaller engine is offered) }, null: for another position]
 */
function panelView(update, fen, t) {
	if (update.status == "failed") { return { ...SENTENCE, score: t("The engine isn't available in this browser."), toggle: null }; } // NO FEN TO MATCH: THE WHOLE ENGINE IS GONE
	if (update.fen != fen) { return null; }
	if (update.status == "loading") {
		const score = update.percent == null ? t("Loading engine…") : t("Loading engine… {percent}%", { percent: update.percent });
		return { ...SENTENCE, score, toggle: t("Stop"), thinking: true, smaller: Boolean(update.smaller) };
	}
	const lines = update.lines.map(function (line) {
		if (!line) { return null; } // A LINE THAT HASN'T COME YET
		const { sans, first } = pvSan(fen, line.pv);
		return sans.length ? { score: scoreText(line.score), moves: sans.join(" "), first } : null;
	});
	const best = update.lines[0];
	return {
		score: best ? scoreText(best.score) : "",
		message: false,
		depth: best ? t("Depth {depth}", { depth: update.depth }) : "", // THE MAX SHOWS BESIDE IT, ON THE SLIDER (#engineLimitValue)
		progress: best && update.max ? update.depth / update.max : null, // NO LIMIT: NO METER
		chance: lines[0] ? winChance(best.score) : null, // NO PLAYABLE LINE 1, NO BAR VALUE
		lines,
		toggle: update.status == "thinking" ? t("Stop") : t("Go"),
		thinking: update.status == "thinking",
		smaller: false,
	};
}

/**
 * @description The engine's line in the phone's peek sheet (movelist/peekSheet.js setText)
 * @param  {[object]} view [panelView's]
 * @return {[object]} { title: the score, detail: the best line's moves, "" when the score place holds a sentence }
 */
function peekLine(view) {
	return { title: view.score, detail: view.message ? "" : view.lines[0]?.moves ?? "" };
}

/**
 * @description What a new position on the board does
 * @param  {[object]} line [freeboard/line.js]
 * @param  {[boolean]} on [the engine wasn't stopped]
 * @return {[object]} step [{ over: true, chance }: stop & say so, the bar shows the result, { analyze: fen | null }]
 */
function lineStep(line, on) {
	const fen = fenOf(line);
	const result = resultAt(fen);
	if (result !== "*") { return { over: true, chance: RESULT_CHANCE[result] }; }
	return { analyze: on ? fen : null };
}

/* ---------------------------------------------------------------- */
// Panel
/* ---------------------------------------------------------------- */
/**
 * @description Runs the panel on the elements given: the board's line changes & the engine's updates go through panelView & lineStep
 * @param  {[object]} options [{ makeEngine, currentLine, onLineChange, playLineMove, showLocalEval, showScores, hideBar, game, els: { score, depth, meter, limit, toggle, smaller, lines, linesBox, back }, doc, t }:
 * limit is the Max depth slider, its value a depth; smaller the button that swaps a loading engine for the 2 MB one; linesBox the lines' <ol>; back the replay bar's Back button (takes the toggle's focus); onPeek(text): the score & best line for the peek sheet, { title, detail };
 * showScores(chances): White's win chance at each position of the line up to the one shown, null where the engine hasn't been, for the 3D monitor's graph;
 * sealedBy(): the bot's name while it is to move (its arrow & lines hide), null otherwise]
 * @return {[object]} { refresh(): shows the last answer again under the current sealedBy() }
 */
function createEnginePanel({ makeEngine, currentLine, onLineChange, playLineMove, showLocalEval, showScores = () => { }, hideBar, game, els, doc, t, onPeek = () => { }, sealedBy = () => null }) {
	let on = true; // STOP TURNS IT OFF, GO ON AGAIN: FOR THE PAGE'S LIFE ONLY
	let thinking = false; // THE TOGGLE SAYS STOP
	let failed = false;
	let loading = false; // THE ENGINE HASN'T ANSWERED PAST "loading" YET: THE ENGINE'S STATE, NOT A POSITION'S
	let firsts = []; // EACH LINE BUTTON'S FIRST MOVE
	let pointed = 0; // THE LINE THE ARROW SHOWS: THE ONE UNDER THE POINTER OR THE KEYBOARD'S FOCUS, ELSE THE BEST
	let last = null; // THE LAST VIEW APPLIED, null: NONE FOR THIS POSITION YET
	const chances = new Map(); // WHITE'S WIN CHANCE BY FEN, WHERE THE ENGINE HAS BEEN: SIDE LINES SHARE THEIR START
	const engine = makeEngine({ onUpdate: show });
	const limit = () => Number(els.limit.value) || null;

	function drawArrow() {
		const move = firsts[pointed] || firsts[0]; // THAT LINE HASN'T COME YET: THE BEST
		game.engineArrow = move ? [move.from, move.to] : null;
		game.refresh = true;
	}

	function point(i) {
		pointed = i;
		drawArrow();
	}

	function setEval(chance) { // THE BAR & THE 3D MONITOR'S GRAPH, WHICH ENDS AT THE POSITION SHOWN
		const { positions, index } = currentLine();
		showLocalEval(chance);
		showScores(positions.slice(0, index + 1).map(({ fen }) => chances.get(fen) ?? null));
	}

	function leaveLines() { // A LINE'S BUTTON IS ABOUT TO HIDE: FOCUS STAYS IN THE PANEL
		if (els.lines.includes(doc.activeElement)) { els.toggle.focus(); }
	}

	function leaveKeys(view) { // THE FOCUSED BUTTON IS ABOUT TO HIDE, OR THE TOGGLE WAS JUST DISABLED (GAME OVER): ITS FOCUS WOULD DROP TO THE PAGE. CALLED BEFORE THEY HIDE, A HIDDEN ONE HAS LOST IT ALREADY
		const focused = doc.activeElement;
		const toggleStays = !els.toggle.disabled && view.toggle !== null;
		const losesFocus = (focused === els.toggle && !toggleStays) || (focused === els.smaller && !view.smaller);
		if (!losesFocus) { return; }
		const heir = toggleStays ? els.toggle : els.back.disabled ? els.limit : els.back; // BACK IS OFF AT THE START, THE SLIDER NEVER IS
		heir.focus();
	}

	function seal() { // THE BOT'S TURN: THE LINES' BOX SAYS WHY IT IS EMPTY (CSS: #engineLines.sealed)
		const name = sealedBy();
		if (name) { leaveLines(); }
		els.linesBox.classList.toggle("sealed", Boolean(name));
		els.linesBox.dataset.sealed = name ? t("Lines are hidden while {name} moves.", { name }) : "";
		return Boolean(name);
	}

	function holdRoom(on) { // WHILE THE ENGINE WORKS THE LINES' BOX KEEPS ITS 3 LINES' HEIGHT (CSS: #engineLines.thinking): EMPTIED ON EACH STEP IT WOULD SHRINK FOR A FRAME, & A PANEL SCROLLED TO ITS END SNAPS BACK TO THE TOP
		els.linesBox.classList.toggle("thinking", on);
	}

	function apply(full) {
		last = full;
		const view = seal() ? { ...full, lines: [] } : full; // NO PREVIEW OF THE BOT'S MOVE: THE PEEK GETS NO LINE EITHER
		els.score.textContent = view.score;
		els.score.classList.toggle("message", view.message);
		els.depth.textContent = view.depth;
		els.meter.hidden = view.progress == null;
		if (view.progress != null) { els.meter.querySelector("i").style.width = `${Math.min(view.progress, 1) * 100}%`; }
		firsts = els.lines.map((button, i) => view.lines[i]?.first || null);
		els.lines.forEach(function (button, i) {
			button.hidden = !view.lines[i];
			button.querySelector(".lineScore").textContent = view.lines[i]?.score || "";
			button.querySelector(".lineMoves").textContent = view.lines[i]?.moves || "";
		});
		leaveKeys(view);
		els.toggle.hidden = view.toggle === null;
		if (view.toggle) { els.toggle.textContent = view.toggle; }
		els.smaller.hidden = !view.smaller;
		thinking = view.thinking;
		holdRoom(thinking);
		setEval(view.chance);
		drawArrow();
		onPeek(peekLine(view));
	}

	function show(update) {
		const view = panelView(update, fenOf(currentLine()), t);
		if (!view) { return; }
		loading = update.status == "loading";
		if (update.status == "failed") {
			failed = true;
			hideBar();
		}
		if (view.chance !== null) { chances.set(update.fen, view.chance); } // NOT IN apply: refresh RUNS IT WITH THE LAST POSITION'S VIEW IN THE MIDDLE OF A STEP
		apply(view);
	}

	function changed(line) {
		firsts = []; // NOTHING SHOWN IS FOR THIS POSITION: THE ENGINE'S NEXT UPDATE FILLS IT
		drawArrow();
		seal();
		last = null;
		if (failed) { return setEval(null); } // THE GRAPH STILL FOLLOWS THE LINE
		const step = lineStep(line, on);
		leaveLines(); // THEY HIDE BELOW
		els.toggle.disabled = Boolean(step.over);
		if (step.over) {
			engine.stop();
			chances.set(fenOf(line), step.chance);
			apply({ ...SENTENCE, score: t("Game over"), chance: step.chance, toggle: t("Go") });
			return;
		}
		els.lines.forEach(function (button) { button.hidden = true; });
		holdRoom(Boolean(step.analyze)); // THE ENGINE'S ANSWER REFILLS THEM
		els.score.textContent = "";
		els.score.classList.toggle("message", false);
		onPeek({ title: "", detail: "" });
		els.depth.textContent = "";
		els.meter.hidden = true;
		setEval(null);
		if (step.analyze) { engine.analyze(step.analyze, limit()); } // STILL LOADING: IT SAYS SO AT ONCE
	}

	els.toggle.addEventListener("click", function () {
		if (thinking) {
			on = false;
			engine.stop();
			els.toggle.textContent = t("Go"); // A STOP WHILE IT LOADS SENDS NO UPDATE
			if (loading) { // STILL LOADING: A LATER GO SAYS SO AGAIN
				els.score.textContent = "";
				els.smaller.hidden = true;
				onPeek({ title: "", detail: "" });
				last = null; // ITS "Loading engine…" VIEW IS OVER: A refresh() MUSTN'T BRING IT BACK
			}
			thinking = false;
			holdRoom(false);
			return;
		}
		on = true;
		changed(currentLine());
	});
	els.smaller.addEventListener("click", function () { engine.useSmaller(); });
	els.limit.addEventListener("change", function () {
		if (on) { changed(currentLine()); } // STOPPED: THE NEXT GO USES IT
	});
	els.lines.forEach(function (button, i) {
		button.addEventListener("click", function () { if (firsts[i]) { playLineMove(firsts[i]); } });
		button.addEventListener("pointerenter", () => point(i));
		button.addEventListener("pointerleave", () => point(0));
		button.addEventListener("focus", function () { if (button.matches(":focus-visible")) { point(i); } }); // THE KEYBOARD'S, NOT A PRESS'S: IT WOULD KEEP THE ARROW THERE AFTER THE POINTER LEFT
		button.addEventListener("blur", () => point(0));
	});
	doc.addEventListener("visibilitychange", function () {
		if (doc.hidden) { engine.stop(); }
		else if (on) { changed(currentLine()); } // ASKS AGAIN ONLY IF IT WAS ON
	});
	onLineChange(changed);
	changed(currentLine()); // THE BOARD HAS ITS FIRST POSITION: THE PAGE STARTS THIS AFTER startFreeBoard
	return { refresh: () => last ? apply(last) : seal() };
}

/**
 * @description Starts the panel on the analysis page, once, after startFreeBoard: the bar is the engine's from now on
 * @param  {[object]} options [{ makeEngine }: gameplay/engine/index.js createEngine by default]
 */
function startEnginePanel({ makeEngine = createEngine } = {}) {
	// REQUIRED HERE: THEY ONLY LOAD IN THE BROWSER, THE TESTS LOAD THIS FILE
	const { game } = require("../state/index.js");
	const { t } = require("../../i18n/index.js");
	const { currentLine, onLineChange, playLineMove, botTurn, onBotChange } = require("./index.js");
	const { useLocalEval, showLocalEval, useScores, hideEvalBar } = require("../analysis/index.js");
	const { peekSheet } = require("../movelist/peekSheet.js"); // THE PHONE'S PEEK SHEET
	useLocalEval();
	const limit = document.getElementById("engineLimit");
	const row = document.getElementById("engineLimitRow");
	const value = document.getElementById("engineLimitValue");
	const stops = Array.from(document.querySelectorAll("#engineLimitStops span"));
	function paint() { // THE NUMBER BESIDE THE LABEL, WHERE THE RAIL'S WASH & METER END (--pos), THE STOP UNDER THE THUMB
		value.textContent = limit.value;
		row.style.setProperty("--pos", `${(limit.value - limit.min) / (limit.max - limit.min) * 100}%`);
		stops.forEach((stop) => stop.classList.toggle("on", stop.textContent === limit.value));
	}
	try {
		const saved = localStorage.getItem(LIMIT_KEY);
		if (saved === "0") { limit.value = limit.max; } // THE OLD NO LIMIT: THE DEEPEST THERE IS NOW
		else if (/^\d+$/.test(saved)) { limit.value = saved; } // THE SLIDER CLAMPS AN EDITED VALUE TO 10–30
	} catch { } // STORAGE BLOCKED (PRIVATE MODE): THE DEFAULT
	paint();
	limit.addEventListener("input", paint); // WHILE DRAGGING; THE SEARCH RESTARTS ON change, AT THE RELEASE
	limit.addEventListener("change", function () {
		try { localStorage.setItem(LIMIT_KEY, limit.value); } catch { } // NOT SAVED: ONLY UNTIL THE PAGE RELOADS
	});
	const panel = createEnginePanel({
		makeEngine, currentLine, onLineChange, playLineMove, showLocalEval, showScores: useScores, game, t, doc: document, sealedBy: botTurn,
		onPeek: function (text) { peekSheet().setText({ title: text.title || t("Analysis"), detail: text.detail }); }, // AN EMPTY TITLE WOULD LEAVE THE TOGGLE NAMELESS
		hideBar: function () { hideEvalBar(true); },
		els: {
			score: document.getElementById("engineScore"),
			depth: document.getElementById("engineDepth"),
			meter: document.getElementById("engineMeter"),
			limit,
			toggle: document.getElementById("engineToggle"),
			smaller: document.getElementById("engineSmaller"),
			lines: Array.from(document.querySelectorAll("#engineLines .engineLine")),
			linesBox: document.getElementById("engineLines"),
			back: document.getElementById("replayBack"),
		},
	});
	onBotChange(panel.refresh); // A BOT OR SIDE PICK, OR THE BOT'S TURN STARTING OR ENDING
}

module.exports = { panelView, peekLine, lineStep, createEnginePanel, startEnginePanel };
