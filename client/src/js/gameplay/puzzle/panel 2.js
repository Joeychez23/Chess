/*
 *  panel.js  --  chess frontend
 *	Puzzle Panel's Model
 *	What the puzzles page's panel says & shows for a state, its line in the phone's peek sheet, & what a gauntlet answer means. No DOM
 *
 */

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

module.exports = { stateText, panelView, puzzlePeek, waiting, stale };
