/*
 *  index.js  --  chess frontend
 *	Review
 *	The game review on the replay page: asks the server for it, polls while it is being made, then draws the move labels,
 *	the win chance graph with its cursor & a dot on each inaccuracy, mistake & blunder, the line under it (the move shown, its label, the
 *	move that was best instead & the score), the summary table, and each position's eval & best move arrow. Everything it touches is passed in
 *
 */
const { graphPoints, plyAtX, graphKeyPly, summaryRows, arrowFor, graphMarks, moveNote, labelMark, labelName, reviewPeek } = require("./view.js");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const POLL_MS = 2000;
const MAX_MISSES = 10; // TEMPORARY ANSWERS IN A ROW BEFORE THE PAGE GIVES UP
const GRAPH_WIDTH = 300;
const GRAPH_HEIGHT = 80;
const FALLBACK = "The review couldn't be made. Try again later.";
const LOST = "Lost contact with the server. Press Review to carry on.";

/* ---------------------------------------------------------------- */
// Review
/* ---------------------------------------------------------------- */
/** NO ANSWER, THE RATE LIMIT OR A SERVER ERROR (ONE WITH NO status IN ITS BODY IS MARKED serverError, validate/index.js): ASKING AGAIN CAN WORK, UNLESS THE REVIEW ended */
function isMiss(answer) {
	return !answer || (!answer.ended && (answer.status === 429 || answer.status >= 500 || !!answer.serverError));
}

/**
 * @description The review button's flow & the review it shows
 * @param  {[object]} options [{ post, setMoveLabels, showEval, setArrow, goToPly, onStep, currentPly, playedAt, elements, t, createElement,
 * createSvg, setTimer, clearTimer, onPeek, onIdle, onShow }]: playedAt(ply) is { san, fenBefore } for the move that made that position, null at the start.
 * onPeek({ kind, title, detail, act }) gets the peek sheet's line (view.js reviewPeek) on each progress line, a failure (act: the Review button
 * again), the review shown & each step after it, kind "running" | "failed" | "shown" (replay/peek.js says by it). onIdle: stop() before the review is shown, the caller's own line goes back.
 * onShow(review): the review is going on the page (an answer from before a stop() never gets there)
 * @return {[object]} review [{ start, stop }]
 */
function createReview({ post, setMoveLabels, showEval, setArrow, goToPly, onStep, currentPly, playedAt = () => null, elements, t,
	createElement = (tag) => document.createElement(tag), createSvg = (tag) => document.createElementNS("http://www.w3.org/2000/svg", tag),
	setTimer = setTimeout, clearTimer = clearTimeout, onPeek = () => { }, onIdle = () => { }, onShow = () => { } }) {
	const { button, status, panel, graph, graphLine, graphCursor, graphDots, note, summary } = elements;
	let running = false;
	let shown = false; // THE REVIEW IS ON THE PAGE: start HAS NOTHING LEFT TO DO
	let round = 0; // BUMPED BY stop, SO AN ANSWER FROM BEFORE IT IS IGNORED
	let timer = null;
	let misses = 0; // IN A ROW
	let said = null; // THE done LAST SHOWN IN THE PROGRESS LINE

	function ask() {
		const mine = round;
		timer = null;
		new Promise((resolve) => resolve(post())).then((answer) => {
			if (mine !== round) { return; }
			if (isMiss(answer)) {
				miss(answer);
			} else if (answer.status === 202) {
				misses = 0;
				if (answer.waiting > 0) { said = null; say(t("Waiting for other reviews…")); } // THE SERVER REVIEWS ONE GAME AT A TIME
				else if (said === null || answer.done < said || answer.done - said >= 10) { // EVERY 10 POSITIONS: THE LINE IS READ ALOUD (aria-live), NOT EVERY 2 SECONDS
					said = answer.done;
					say(t("Reviewing… {done} / {total}", { done: answer.done, total: answer.total }));
				}
				timer = setTimer(ask, POLL_MS);
			} else if (answer.status === 200 && answer.review) {
				show(answer.review);
			} else {
				fail(answer.message);
			}
		}, () => { if (mine === round) { miss(); } });
	}

	/** THE LINE STAYS AS IT WAS WHILE THE PAGE ASKS AGAIN */
	function miss(answer) {
		misses++;
		if (misses < MAX_MISSES) { timer = setTimer(ask, POLL_MS); }
		else { fail((answer && answer.message) || LOST); }
	}

	function say(text) {
		if (status.textContent === text) { return; }
		status.textContent = text;
		onPeek({ kind: "running", ...reviewPeek({ kind: "running", text }, t), act: false });
	}

	function fail(message) {
		running = false;
		status.textContent = t(message || FALLBACK);
		button.disabled = false;
		onPeek({ kind: "failed", ...reviewPeek({ kind: "failed", text: status.textContent }, t), act: true }); // THE SHEET'S BUTTON ASKS AGAIN
	}

	/** THE x OF A PLY ON THE GRAPH: THE SPREAD graphPoints USES */
	function graphX(ply, count) {
		return count > 1 ? Math.round(ply * GRAPH_WIDTH / (count - 1) * 10) / 10 : 0;
	}

	/** THE WIN CHANCE LINE, ITS DOTS (A 0 LONG LINE WITH ROUND CAPS & A FIXED STROKE: ROUND HOWEVER THE GRAPH STRETCHES) & THE SLIDER'S RANGE */
	function drawGraph(review) {
		const count = review.positions.length;
		graph.setAttribute("viewBox", `0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`);
		graph.setAttribute("aria-valuemax", String(count - 1)); // A SLIDER OVER THE POSITIONS (play.html), THE KEYS IN listenGraph
		graphLine.setAttribute("points", graphPoints(review.positions, GRAPH_WIDTH, GRAPH_HEIGHT));
		graphDots.replaceChildren(...graphMarks(review).map((mark) => {
			const dot = createSvg("line");
			const y = Math.round(GRAPH_HEIGHT * (1 - mark.winChance / 100) * 10) / 10;
			for (const [name, value] of [["x1", graphX(mark.ply, count)], ["x2", graphX(mark.ply, count)], ["y1", y], ["y2", y], ["data-label", mark.label]]) { dot.setAttribute(name, value); }
			return dot;
		}));
	}

	/** THE SUMMARY TABLE: A ROW PER LABEL, WHITE'S & BLACK'S COUNTS */
	function drawSummary(review) {
		summary.replaceChildren(...summaryRows(review).map((row) => {
			const tr = createElement("tr");
			tr.append(...[t(row.name), row.white, row.black].map((text, column) => {
				const td = createElement(column ? "td" : "th"); // THE ROW'S NAME IS ITS HEADER
				if (!column) { td.scope = "row"; }
				td.textContent = text;
				return td;
			}));
			return tr;
		}));
	}

	/** THE LINE UNDER THE GRAPH'S FOUR SPANS: THE MOVE & ITS MARK, ITS LABEL, THE BEST MOVE & THE SCORE */
	function noteParts(line) {
		const part = (text, label) => {
			const span = createElement("span");
			span.textContent = text;
			if (label) { span.setAttribute("data-label", label); }
			return span;
		};
		return [
			part(line.san + labelMark(line.label), line.label),
			part(line.label && line.label !== "best" ? t(labelName(line.label)) : ""),
			part(line.best ? t("Best was {move}", { move: line.best }) : ""),
			part(line.score),
		];
	}

	/** ONE POSITION OF THE SHOWN REVIEW: THE BAR, THE ARROW, THE GRAPH'S CURSOR, THE LINE UNDER IT, THE SLIDER'S VALUE & THE PEEK */
	function stepTo(review, i) {
		const position = review.positions[i];
		if (!position) { return; }
		const count = review.positions.length;
		showEval(position.winChance);
		setArrow(arrowFor(position));
		graphCursor.setAttribute("x1", graphX(i, count));
		graphCursor.setAttribute("x2", graphX(i, count));
		graphCursor.setAttribute("y1", 0);
		graphCursor.setAttribute("y2", GRAPH_HEIGHT);
		const line = moveNote(review, i, playedAt(i));
		note.replaceChildren(...noteParts(line));
		const peek = reviewPeek({ kind: "shown", note: line }, t);
		graph.setAttribute("aria-valuenow", String(i));
		graph.setAttribute("aria-valuetext", [peek.title, peek.detail].filter(Boolean).join(", ")); // WHAT A SCREEN READER SAYS FOR THE POSITION: THE MOVE, ITS LABEL, THE BEST MOVE & THE SCORE
		onPeek({ kind: "shown", ...peek, act: false });
	}

	/** THE GRAPH'S CLICK & KEYS GO TO A POSITION */
	function listenGraph(count) {
		graph.addEventListener("click", (event) => {
			const rect = graph.getBoundingClientRect();
			const x = rect.width ? (event.clientX - rect.left) / rect.width * GRAPH_WIDTH : 0;
			goToPly(plyAtX(x, GRAPH_WIDTH, count));
		});
		graph.addEventListener("keydown", (event) => { // IN THE MOVE LIST'S PANEL, WHERE THE REPLAY'S OWN KEYS DON'T STEP (replay/keys.js)
			if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) { return; } // THE BROWSER'S SHORTCUTS
			const ply = graphKeyPly(event.key, currentPly(), count);
			if (ply === null) { return; }
			event.preventDefault(); // NO SCROLLING, & THE PAGE'S LEFT & RIGHT (pages/utils/nav.js) DON'T MOVE THE FOCUS AWAY
			event.stopPropagation();
			goToPly(ply);
		});
	}

	function show(review) {
		shown = true;
		onShow(review);
		button.hidden = true;
		status.textContent = "";
		setMoveLabels(review.labels);
		panel.hidden = false;
		drawGraph(review);
		drawSummary(review);
		onStep((i) => stepTo(review, i));
		listenGraph(review.positions.length);
		stepTo(review, currentPly());
		if (panel.focus) { panel.focus(); } // THE BUTTON IS GONE: THE FOCUS GOES TO THE REVIEW, A SCREEN READER HEARS ITS NAME
	}

	return {
		start() {
			if (running || shown) { return; }
			running = true;
			said = null;
			misses = 0;
			button.disabled = true;
			ask();
		},
		stop() {
			round++;
			running = false;
			if (timer !== null) { clearTimer(timer); timer = null; }
			if (!shown) { button.disabled = false; status.textContent = ""; onIdle(); } // A PAGE BROUGHT BACK (BACK / FORWARD) CAN ASK AGAIN
		},
	};
}

module.exports = { POLL_MS, MAX_MISSES, GRAPH_WIDTH, GRAPH_HEIGHT, createReview };
