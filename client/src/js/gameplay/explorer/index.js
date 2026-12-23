/*
 *  index.js  --  chess frontend
 *	Explorer
 *	The opening explorer panel: asks the server about the position shown (a moment after the last step, only while the box is open),
 *	keeps each answer for the page, and draws the opening's name & the move rows. Everything it touches is passed in
 *
 */
const { explorerRows, gamesText, moveFor, shouldAsk, barLabel } = require("./view.js");

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const ASK_DELAY_MS = 300;
const FALLBACK = "The opening explorer couldn't be reached.";
const TOO_MANY = "Too many requests. Try again in a moment.";

/* ---------------------------------------------------------------- */
// Panel
/* ---------------------------------------------------------------- */
/**
 * @description The opening explorer box: which database, the asking & the rows it draws
 * @param  {[object]} options [{ get, elements: { box, lichess, masters, opening, status, rows }, t, tn, createElement, onPlay, canPlay, playedText: why a playable move is one (a replay's own move), setTimer, clearTimer }]
 * @return {[object]} panel [{ show(position: { fen, index, line }), stop, start }: stop holds until start, show only keeps the position meanwhile]
 */
function createExplorerPanel({ get, elements, t, tn, onPlay, canPlay, playedText,
	createElement = (tag) => document.createElement(tag), setTimer = setTimeout, clearTimer = clearTimeout }) {
	const { box, lichess, masters, opening, status, rows } = elements;
	const answers = new Map(); // "db|fen" -> A 200 ANSWER, FOR THE PAGE'S LIFE
	let db = "lichess";
	let position = null; // THE POSITION SHOWN, KEPT WHILE THE BOX IS CLOSED
	let line = null;
	let emptyFrom = null; // INDEX OF THE FIRST POSITION OF line WITH NO GAMES
	let timer = null;
	let round = 0; // BUMPED BY stop, SO AN ANSWER FROM BEFORE IT IS IGNORED
	let stopped = false; // stop WAS CALLED: NOTHING ASKS OR DRAWS UNTIL start
	let refocus = null; // THE FEN A CLICKED MOVE LED TO: ITS BUTTON IS GONE WITH THE OLD ROWS, THAT POSITION'S ROWS TAKE THE FOCUS

	const keyOf = () => `${db}|${position.fen}`;

	function cancel() {
		if (timer !== null) { clearTimer(timer); timer = null; }
	}

	function clear(text) {
		rows.replaceChildren();
		opening.hidden = true;
		if (status.textContent !== text) { status.textContent = text; } // aria-live: SAY "Loading…" ONCE, NOT ON EVERY STEP
	}

	function refresh() {
		if (stopped) { return; }
		cancel();
		if (!box.open) { refocus = null; clear(""); return; } // NO OLD BUTTONS LEFT TO CLICK BEFORE toggle REFRESHES ON OPEN
		if (!position) { return; }
		if (!shouldAsk(emptyFrom, position.index)) { clear(t("No games")); land(null); return; } // land: A CLICK'S FOCUS IS SETTLED HERE, NOT ON A LATER STEP
		const kept = answers.get(keyOf());
		if (kept) { draw(kept); return; }
		clear(t("Loading…"));
		timer = setTimer(ask, ASK_DELAY_MS);
	}

	function ask() {
		timer = null;
		const mine = round;
		const key = keyOf();
		const shown = position;
		const kept = answers.get(key); // AN ANSWER THAT CAME WHILE THIS TIMER WAITED
		if (kept) { draw(kept); return; }
		new Promise((resolve) => resolve(get(shown.fen, db))).then((answer) => {
			const good = answer && answer.status === 200 && Array.isArray(answer.moves);
			if (good) { answers.set(key, answer); }
			if (mine !== round || shown !== position || key !== keyOf()) { return; }
			if (good) { draw(answer); }
			else if (answer && answer.status === 429) { clear(t(TOO_MANY)); land(null); }
			else { clear(t((answer && answer.message) || FALLBACK)); land(null); }
		}, () => { if (mine === round && shown === position && key === keyOf()) { clear(t(FALLBACK)); land(null); } });
	}

	function span(className, text) {
		const node = createElement("span");
		node.className = className;
		node.textContent = text;
		return node;
	}

	// A row's move: a button when it can be played, marked when playedText says why (a replay's own move)
	function moveName(san, move, playable) {
		const name = createElement(playable ? "button" : "span");
		name.className = "explorerMove";
		name.textContent = san;
		if (!playable) { return name; }
		name.type = "button";
		name.addEventListener("click", () => { refocus = move.after; onPlay(move); });
		if (playedText) {
			name.className += " playedMove";
			name.title = playedText;
			name.append(span("srOnly", `, ${playedText}`));
		}
		return name;
	}

	// A row's result bar: white, draws & black as widths, read out as one label
	function resultBar(row) {
		const bar = span("explorerBar", "");
		bar.setAttribute("role", "img");
		bar.setAttribute("aria-label", barLabel(row, t));
		bar.append(...["white", "draws", "black"].map((side) => {
			const part = span(side, "");
			part.style.width = `${row[side]}%`;
			return part;
		}));
		return bar;
	}

	function land(button) {
		if (refocus !== null) { refocus = null; (button || lichess).focus(); }
	}

	function draw(answer) {
		let first = null; // THE FIRST MOVE BUTTON
		const items = explorerRows(answer).map((row) => {
			const move = moveFor(position.fen, row.san);
			if (!move) { return null; }
			const playable = canPlay(move, position);
			const name = moveName(row.san, move, playable);
			if (playable) { first = first || name; }
			const li = createElement("li");
			const games = span("explorerGames", gamesText(row.games));
			games.append(span("srOnly", ` ${tn("game", "games", row.games)}`)); // "12.4K" ALONE DOESN'T SAY WHAT IT COUNTS
			li.append(name, games, resultBar(row));
			return li;
		}).filter(Boolean);
		if (!items.length) {
			if (emptyFrom === null || position.index < emptyFrom) { emptyFrom = position.index; }
			clear(t("No games"));
			land(null);
			return;
		}
		rows.replaceChildren(...items);
		land(first);
		opening.hidden = !answer.opening;
		opening.textContent = answer.opening ? [answer.opening.eco, answer.opening.name].filter(Boolean).join(" ") : "";
		status.textContent = "";
	}

	function pick(name) {
		if (db === name) { return; }
		db = name;
		lichess.setAttribute("aria-pressed", String(db === "lichess"));
		masters.setAttribute("aria-pressed", String(db === "masters"));
		emptyFrom = null;
		refresh();
	}

	box.addEventListener("toggle", refresh);
	lichess.addEventListener("click", () => pick("lichess"));
	masters.addEventListener("click", () => pick("masters"));

	return {
		show(next) {
			if (next.line !== line) { line = next.line; emptyFrom = null; }
			if (next.fen !== refocus) { refocus = null; } // NOT WHERE THE CLICK LED: NO LATER STEP MAY TAKE THE FOCUS
			position = next;
			refresh();
		},
		stop() {
			stopped = true;
			refocus = null;
			round++;
			cancel();
			clear(""); // NO ROWS LEFT TO CLICK & NO "Loading…" LEFT UP
		},
		start() {
			if (!stopped) { return; }
			stopped = false;
			refresh();
		},
	};
}

module.exports = { ASK_DELAY_MS, createExplorerPanel };
