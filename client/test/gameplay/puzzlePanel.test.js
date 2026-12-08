/*
 *  puzzlePanel.test.js  --  chess frontend tests
 *	Puzzle Panel: what the puzzle page's panel says for each state of the board (gameplay/puzzle/index.js stateText), what it shows
 *	in each mode (panelView), and the panel on stubbed modules: unlimited, a gauntlet box before and after it is decided
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Module = require("node:module");

const FILE = path.join(__dirname, "../../src/js/gameplay/puzzle/index.js");
const REAL = /[\\/]puzzle[\\/](board|rules)\.js$/; // THE PURE FILES LOAD AS THEY ARE

// EVERY OTHER MODULE & THE PAGE'S ELEMENTS ARE STUBS THAT DO NOTHING
const noop = new Proxy(function () { }, { get: (target, key) => key === "then" ? undefined : noop, apply: () => noop });
global.document = { getElementById: () => noop, createElement: () => noop };
global.window = { location: { search: "", assign() { } } };
global.localStorage = { getItem: () => null, setItem() { } };
const origLoad = Module._load;
Module._load = function (req, parent, ...rest) {
	let f; try { f = Module._resolveFilename(req, parent); } catch { f = null; }
	if (parent?.filename === FILE && !(f && REAL.test(f))) { return noop; } // A HELPER NOT WRITTEN YET IS A STUB TOO
	return origLoad.call(this, req, parent, ...rest);
};
const { stateText, panelView } = require(FILE);
Module._load = origLoad;

const t = (text) => text;

test("the player's turn says to move", () => {
	assert.equal(stateText({ kind: "play" }, t), "Your move");
});

test("a solved puzzle says solved, and finished when it was failed first", () => {
	assert.equal(stateText({ kind: "solved", rating: { before: 1500, after: 1512 } }, t), "Solved");
	assert.equal(stateText({ kind: "solved", failed: true }, t), "Puzzle finished");
});

test("a wrong move says to try again or see the move", () => {
	assert.equal(stateText({ kind: "failed" }, t), "Not the move. Try again, or see the move.");
	assert.equal(stateText({ kind: "failed", rating: { before: 1500, after: 1492 } }, t), "Not the move. Try again, or see the move.");
	assert.equal(stateText({ kind: "failed", noBest: true }, t), "Not the move. Try again.");
});

test("a wrong move in a gauntlet says only that it is not the move", () => {
	assert.equal(stateText({ kind: "failed", noBest: true }, t, "gauntlet"), "Not the move");
	assert.equal(stateText({ kind: "failed" }, t, "gauntlet"), "Not the move");
	assert.equal(stateText({ kind: "failed", noBest: true }, t, "unlimited"), "Not the move. Try again.");
});

test("a move that couldn't be checked says why: too many requests, or try again", () => {
	assert.equal(stateText({ kind: "error", status: 429 }, t), "Too many requests. Wait a moment.");
	assert.equal(stateText({ kind: "error", status: 503 }, t), "The move couldn't be checked. Try again.");
	assert.equal(stateText({ kind: "error" }, t), "The move couldn't be checked. Try again.");
});

/* ---------------------------------------------------------------- */
// What the panel shows
/* ---------------------------------------------------------------- */
const shown = (view, id) => view.show[id] === true;

test("a guest on the unlimited tab sees the mode tabs and the form with Play, nothing of a gauntlet", () => {
	const view = panelView({ mode: "unlimited", signedIn: false, tab: "unlimited" });
	for (const id of ["puzzleMode", "puzzleForm", "puzzleStart"]) { assert.ok(shown(view, id), id); }
	assert.equal(view.start, "Play");
	for (const id of ["puzzleLength", "gauntletSignIn", "gauntletHead", "gauntletBoxes", "gauntletForfeit", "puzzleRetry"]) { assert.ok(!shown(view, id), id); }
});

test("a guest on the gauntlet tab sees Length and the sign in link instead of a start button", () => {
	const view = panelView({ mode: "unlimited", signedIn: false, tab: "gauntlet" });
	assert.ok(shown(view, "puzzleLength"));
	assert.ok(shown(view, "gauntletSignIn"));
	assert.ok(!shown(view, "puzzleStart"));
});

test("a signed in player with no open gauntlet can start one", () => {
	const view = panelView({ mode: "unlimited", signedIn: true, tab: "gauntlet", open: false });
	assert.equal(view.start, "Start gauntlet");
	assert.ok(shown(view, "puzzleStart"));
	assert.ok(shown(view, "puzzleLength"));
	assert.ok(!shown(view, "gauntletSignIn"));
});

test("with a gauntlet open, unlimited offers Resume and no gauntlet tab, whatever tab was asked", () => {
	const view = panelView({ mode: "unlimited", signedIn: true, open: true, tab: "gauntlet" });
	assert.ok(shown(view, "gauntletResume"));
	assert.ok(!shown(view, "modeGauntlet"));
	assert.equal(view.tab, "unlimited");
	assert.equal(view.start, "Play");
});

test("a gauntlet whose puzzle is lost offers Forfeit beside unlimited, with no Resume and no gauntlet tab", () => {
	const view = panelView({ mode: "unlimited", signedIn: true, open: true, lost: true, tab: "gauntlet" });
	assert.ok(shown(view, "gauntletForfeit"));
	assert.ok(!shown(view, "gauntletResume"));
	assert.ok(!shown(view, "modeGauntlet"));
	assert.equal(view.tab, "unlimited");
	assert.ok(!shown(panelView({ mode: "unlimited", signedIn: true, open: true }), "gauntletForfeit"), "an open run that loads has no Forfeit here");
});

test("a signed in player with no open gauntlet lands on the gauntlet tab, everyone else on unlimited", () => {
	assert.equal(panelView({ mode: "unlimited", signedIn: true, open: false }).tab, "gauntlet");
	assert.equal(panelView({ mode: "unlimited", signedIn: false }).tab, "unlimited");
	assert.equal(panelView({ mode: "unlimited", signedIn: true, open: true }).tab, "unlimited");
});

test("an undecided gauntlet box shows the head, the boxes, See the move and Forfeit, and hides Next, Retry, the link and the form", () => {
	const view = panelView({ mode: "gauntlet", decided: false });
	for (const id of ["gauntletHead", "gauntletBoxes", "puzzleShow", "gauntletForfeit"]) { assert.ok(shown(view, id), id); }
	for (const id of ["puzzleNext", "puzzleRetry", "puzzleSource", "puzzleMode", "puzzleForm"]) { assert.ok(!shown(view, id), id); }
});

test("a missed box offers Retry, See the move and Next; a solved one no Retry", () => {
	const missed = panelView({ mode: "gauntlet", decided: true, box: "missed" });
	for (const id of ["puzzleRetry", "puzzleShow", "puzzleNext"]) { assert.ok(shown(missed, id), id); }
	assert.equal(missed.next, "Next puzzle");
	assert.ok(!shown(panelView({ mode: "gauntlet", decided: true, box: "solved" }), "puzzleRetry"));
});

test("on the last box Next reads Finish", () => {
	assert.equal(panelView({ mode: "gauntlet", decided: true, box: "solved", last: true }).next, "Finish");
});

test("a finished gauntlet shows only its card and the card's buttons", () => {
	const view = panelView({ mode: "card" });
	assert.deepEqual(Object.keys(view.show).filter((id) => view.show[id]), ["gauntletCard"]);
});

/* ---------------------------------------------------------------- */
// The panel on a page
/* ---------------------------------------------------------------- */
const fs = require("node:fs");
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"; // WHITE'S FIRST MOVE IS THE OPPONENT'S, THE PLAYER IS BLACK
const PUZZLE = { id: "aaaa", fen: START, first: "e2e4", rating: 1400, url: "https://lichess.org/abc" };
const GAUNTLET = { id: "0a1b2c3d", min: 1400, max: 1600, theme: "fork", length: 10, index: 3, boxes: ["solved", "solved", "missed"], decided: false, startedAt: 1 };
const SOLUTION = ["e2e4", "d7d5", "e4d5", "d8d5"];
const flush = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The file loaded fresh on fake elements, with the board's game & the server's answers given
 * @param {object} options [{ answers: getNextPuzzle's; sends: sendPuzzleMove's; gauntletSends: sendGauntletMove's; actions: gauntletAction's;
 * starts: startGauntlet's; search: the page's ?query; game }]
 */
function loadPage({ answers = [], sends = [], gauntletSends = [], actions = [], starts = [], search = "", game = {} } = {}) {
	const elements = {};
	const element = (id) => elements[id] ||= {
		id, hidden: false, disabled: false, textContent: "", value: "", tabIndex: 0, on: {}, dataset: {},
		addEventListener(type, fn) { this.on[type] = fn; }, append() { }, focus() { global.document.activeElement = this; },
		setAttribute(name, value) { this[name] = value; }, querySelectorAll: () => [],
	};
	global.document = { getElementById: element, activeElement: null };
	const location = { search, assigned: [], reloads: 0, assign(href) { this.assigned.push(href); }, reload() { this.reloads++; } };
	global.window = { location };
	global.Option = function (text, value) { this.text = text; this.value = value; };
	const asked = [];
	const slides = [];
	const landings = [];
	const titles = [];
	const drawn = []; // THE SIDE AT THE BOTTOM EACH TIME drawScreen IS REBUILT
	const sent = { puzzle: 0, gauntlet: [], actions: [], starts: 0 };
	let armed = null; // confirmPress's BUTTON ASKING "Are you sure?"
	const stubs = {
		"../state/index.js": { game },
		"../utils/index.js": { countStartPieces: () => 32 },
		"../moves/index.js": {
			showPosition() { }, playMoveSound() { }, refreshData() { },
			startSlide: (from, to) => slides.push([from, to]), onReadOnlySlide: (fn) => landings.push(fn),
		},
		"../draw/index.js": { handleInitialData: () => drawn.push(game.viewColor) },
		"../movelist/index.js": { setMoves() { }, setPanelTitle: (name) => titles.push(name) },
		"../validate/index.js": {
			getNextPuzzle: async (url, theme) => { asked.push(theme); return answers.shift(); },
			sendPuzzleMove: async () => { sent.puzzle++; return sends.shift(); },
			sendGauntletMove: async (url, ply, move) => { sent.gauntlet.push([ply, move]); return gauntletSends.shift(); },
			gauntletAction: async (url, action) => { sent.actions.push(action); return actions.shift(); },
			startGauntlet: async () => { sent.starts++; return starts.shift(); }, cardAction: async () => undefined,
		},
		"../../i18n/index.js": { t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key]), tm: (text) => text },
		"../../pages/utils/confirm.js": { confirmPress: (button) => { const second = armed === button; armed = second ? null : button; return second; } }, // THE SECOND PRESS CONFIRMS
		"./gauntlet.js": {
			RANGE_MINS: [1400], LENGTHS: [5, 10, 25, 50], DEFAULT_MIN: 1400, DEFAULT_LENGTH: 10, rangeParam: (min) => `${min}-${min + 200}`, readRangeParam: () => null,
			cardLine: () => "Fork · 1400-1600", rangeLabel: () => "1400-1600",
			practiceAnswer: (solution, ply, move) => solution[ply] === move.from + move.to
				? { status: 200, correct: true, reply: solution[ply + 1] || null, done: !solution[ply + 1] }
				: { status: 200, correct: false, best: solution[ply] },
		},
		"./card.js": { drawBoxes() { }, drawCard() { }, fillRangeSelect() { }, fillLengthSelect() { } },
	};
	delete require.cache[FILE];
	Module._load = function (req, parent, ...rest) {
		if (parent?.filename === FILE && stubs[req]) { return stubs[req]; }
		return origLoad.call(this, req, parent, ...rest);
	};
	try { return { panel: require(FILE), elements: element, asked, slides, landings, titles, drawn, game, sent, location }; } finally { Module._load = origLoad; }
}

/** The page with the opponent's first move landed: the player's turn */
async function atPlayersTurn(page) {
	page.panel.startPuzzle();
	await flush(600); // THE FIRST MOVE WAITS FOR THE BOARD TO BE SEEN
	page.landings.shift()();
	await flush();
}

/** The player's move, picked on the board */
async function play(page, from, to) {
	page.game.moveObj = { from, to };
	page.panel.puzzleMove();
	await flush();
}

test("an unlimited wrong move says try again, with no See the move", async () => {
	const page = loadPage({ sends: [{ status: 200, correct: false }] });
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.deepEqual(page.slides, [["e2", "e4"]]);
	await play(page, "e7", "e5");
	assert.equal(page.elements("puzzleStatus").textContent, "Not the move. Try again.");
	assert.equal(page.elements("puzzleShow").hidden, true, "unlimited has no See the move");
	assert.equal(page.sent.puzzle, 1);
});

test("the page asks for the open gauntlet first and an unlimited puzzle otherwise, with the range", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/puzzles/index.js"), "utf8");
	assert.match(source, /getGauntlet\(CHESS_URL\)/);
	assert.match(source, /getNextPuzzle\(CHESS_URL, theme, range\)/);
	assert.doesNotMatch(source, /askPuzzle/);
});

test("Next puzzle in unlimited loads the next one with focus on the status, and does nothing while a move slides", async () => {
	const next = { status: 200, puzzle: { ...PUZZLE, id: "bbbb" } };
	const page = loadPage({ answers: [next, next], sends: [{ status: 200, correct: true, done: true }] });
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	await play(page, "e7", "e5");
	const nextBtn = page.elements("puzzleNext");
	assert.equal(nextBtn.hidden, false);
	page.game.currSlide = true; // THE PLAYER'S CLICK-MOVE IS SLIDING
	nextBtn.on.click();
	await flush();
	assert.equal(page.asked.length, 0);
	page.game.currSlide = false;
	nextBtn.focus();
	nextBtn.on.click();
	await flush();
	assert.equal(page.asked.length, 1);
	assert.equal(nextBtn.hidden, true);
	assert.equal(global.document.activeElement, page.elements("puzzleStatus"));
});

test("the next puzzle and a retry draw the board from the side being played, when it changed too", async () => {
	const white = { status: 200, puzzle: { ...PUZZLE, id: "bbbb", fen: START.replace(" w ", " b "), first: "e7e5" } }; // BLACK MOVES FIRST: THE PLAYER IS WHITE
	const page = loadPage({ answers: [white], sends: [{ status: 200, correct: true, done: true }] });
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	await play(page, "e7", "e5");
	page.elements("puzzleNext").on.click();
	await flush();
	assert.deepEqual(page.drawn, ["w"], "drawScreen is rebuilt for white, the board was drawn for black");
	page.game.viewColor = "b"; // FLIP BOARD
	page.elements("puzzleRetry").on.click();
	assert.deepEqual(page.drawn, ["w", "w"]);
});

test("the status can take focus", () => {
	const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/play.html"), "utf8");
	assert.match(html, /<p id="puzzleStatus" role="status" tabindex="-1"><\/p>/);
});

test("a wrong move tells the page the puzzle is over, after the panel shows it; nothing before", async () => {
	const page = loadPage({ sends: [{ status: 200, correct: false }] });
	const seen = [];
	page.panel.onPuzzleOver(() => seen.push(page.elements("puzzleStatus").textContent));
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.deepEqual(seen, []);
	await play(page, "e7", "e5");
	assert.deepEqual(seen, ["Not the move. Try again."]);
});

test("the puzzles page opens the menu on its Puzzle tab only when the panel has no room", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/puzzles/index.js"), "utf8");
	assert.match(source, /onPuzzleOver\(function \(\) \{ if \(panelOutOfRoom\(\)\) \{ openMenuOn\("panel"\); \} \}\);/);
});

test("starting the puzzle panel names the side panel Puzzle", () => {
	const page = loadPage();
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.startPuzzle();
	assert.deepEqual(page.titles, ["Puzzle"]);
});

test("a gauntlet box is decided by the server's answer; later moves are checked against the solution and never sent", async () => {
	const missed = { ...GAUNTLET, boxes: [...GAUNTLET.boxes, "missed"], decided: true };
	const page = loadPage({ gauntletSends: [{ status: 200, correct: false, box: "missed", solution: SOLUTION, url: PUZZLE.url, gauntlet: missed }] });
	page.panel.preparePuzzle({ status: 200, gauntlet: GAUNTLET, puzzle: { ...PUZZLE, url: null } }, "gauntlet");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.equal(page.elements("gauntletCount").textContent, "Box 4 of 10");
	assert.equal(page.elements("puzzleSource").hidden, true, "no Lichess link while undecided");
	await play(page, "e7", "e5");
	assert.deepEqual(page.sent.gauntlet, [[1, { from: "e7", to: "e5" }]]);
	assert.equal(page.elements("puzzleRetry").hidden, false);
	assert.equal(page.elements("puzzleNext").hidden, false);
	assert.equal(page.elements("puzzleInfo").textContent, "Box 4 is missed and stays red. Retry it for practice, or go on.");
	await play(page, "d7", "d5");
	assert.equal(page.sent.gauntlet.length, 1, "a decided box is practice: nothing is sent");
	assert.equal(page.sent.puzzle, 0);
	assert.deepEqual(page.slides.at(-1), ["e4", "d5"], "the solution's reply slides");
});

test("See the move on an undecided box asks the server first, then plays the solution's move", async () => {
	const missed = { ...GAUNTLET, boxes: [...GAUNTLET.boxes, "missed"], decided: true };
	const page = loadPage({ actions: [{ status: 200, solution: SOLUTION, url: PUZZLE.url, box: "missed", gauntlet: missed }] });
	page.panel.preparePuzzle({ status: 200, gauntlet: GAUNTLET, puzzle: { ...PUZZLE, url: null } }, "gauntlet");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	page.elements("puzzleShow").on.click();
	await flush();
	assert.deepEqual(page.sent.actions, ["show"]);
	assert.deepEqual(page.slides.at(-1), ["e4", "d5"], "d7d5 was played, then the reply slid");
	assert.equal(page.sent.gauntlet.length, 0);
});

test("a move on a box another tab decided reloads the page", async () => {
	const page = loadPage({ gauntletSends: [{ status: 409, message: "Box decided" }] });
	page.panel.preparePuzzle({ status: 200, gauntlet: GAUNTLET, puzzle: PUZZLE }, "gauntlet");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	await play(page, "e7", "e5");
	assert.equal(page.location.reloads, 1);
});

test("Next on the last box shows the card", async () => {
	const decided = { ...GAUNTLET, index: 9, boxes: Array(10).fill("solved"), decided: true };
	const card = { id: "1765000000000-0a1b2c3d", min: 1400, max: 1600, theme: "fork", length: 10, boxes: Array(10).fill("solved"), accuracy: 100, completedAt: 1, saved: false };
	const page = loadPage({ actions: [{ status: 200, card }] });
	page.panel.preparePuzzle({ status: 200, gauntlet: decided, puzzle: PUZZLE, solution: SOLUTION }, "gauntlet");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.equal(page.elements("puzzleNext").textContent, "Finish");
	page.elements("puzzleNext").on.click();
	await flush();
	assert.deepEqual(page.sent.actions, ["next"]);
	assert.equal(page.elements("gauntletCard").hidden, false);
	assert.equal(page.elements("puzzleStatus").hidden, true);
	assert.equal(page.elements("gauntletBoxes").hidden, true);
});

const CARD = { id: "1765000000000-0a1b2c3d", min: 1400, max: 1600, theme: "fork", length: 10, boxes: Array(10).fill("forfeited"), accuracy: 0, completedAt: 1, saved: false };

/** An undecided gauntlet box at the player's turn */
async function atGauntletBox(options) {
	const page = loadPage(options);
	page.panel.preparePuzzle({ status: 200, gauntlet: GAUNTLET, puzzle: { ...PUZZLE, url: null } }, "gauntlet");
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	return page;
}

/** A press of a panel button, then its request's answer */
async function press(page, id) {
	page.elements(id).on.click();
	await flush();
}

test("a wrong move in a gauntlet box says Not the move", async () => {
	const missed = { ...GAUNTLET, boxes: [...GAUNTLET.boxes, "missed"], decided: true };
	const page = await atGauntletBox({ gauntletSends: [{ status: 200, correct: false, box: "missed", solution: SOLUTION, url: PUZZLE.url, gauntlet: missed }] });
	await play(page, "e7", "e5");
	assert.equal(page.elements("puzzleStatus").textContent, "Not the move");
});

test("Forfeit asks first: the first press sends nothing, the second ends the run and shows the card", async () => {
	const page = await atGauntletBox({ actions: [{ status: 200, card: CARD }] });
	await press(page, "gauntletForfeit");
	assert.deepEqual(page.sent.actions, []);
	assert.equal(page.elements("gauntletCard").hidden, true);
	await press(page, "gauntletForfeit");
	assert.deepEqual(page.sent.actions, ["forfeit"]);
	assert.equal(page.elements("gauntletCard").hidden, false);
});

test("once the card shows, a move on the board is put back and nothing is sent", async () => {
	const page = await atGauntletBox({ actions: [{ status: 200, card: CARD }] });
	await press(page, "gauntletForfeit");
	await press(page, "gauntletForfeit");
	await play(page, "e7", "e5");
	assert.deepEqual(page.sent.gauntlet, []);
});

test("a Forfeit, Next or move another tab overtook reloads the page", async () => {
	for (const answer of [{ status: 409, message: "Gauntlet changed" }, { status: 404, message: "No open gauntlet" }]) {
		const page = await atGauntletBox({ actions: [answer] });
		await press(page, "gauntletForfeit");
		await press(page, "gauntletForfeit");
		assert.equal(page.location.reloads, 1, `Forfeit ${answer.status}`);
	}
	for (const answer of [{ status: 409, message: "Box not decided" }, { status: 404, message: "No open gauntlet" }]) {
		const page = loadPage({ actions: [answer] });
		page.panel.preparePuzzle({ status: 200, gauntlet: { ...GAUNTLET, boxes: [...GAUNTLET.boxes, "solved"], decided: true }, puzzle: PUZZLE, solution: SOLUTION }, "gauntlet");
		page.panel.loadPuzzleBoard();
		await atPlayersTurn(page);
		await press(page, "puzzleNext");
		assert.equal(page.location.reloads, 1, `Next ${answer.status}`);
	}
	const page = await atGauntletBox({ gauntletSends: [{ status: 404, message: "No open gauntlet" }] });
	await play(page, "e7", "e5");
	assert.equal(page.location.reloads, 1, "a move after another tab forfeited");
});

test("a gauntlet whose puzzle can't be read says so on unlimited and can still be forfeited", async () => {
	const page = loadPage({ game: { SIGNED_IN: true }, actions: [{ status: 200, card: CARD }] });
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited", { status: 404, message: "Puzzle not found" });
	page.panel.startPuzzle();
	assert.equal(page.elements("gauntletNote").textContent, "This gauntlet's puzzle couldn't be loaded. Forfeit it to start another.");
	assert.equal(page.elements("gauntletForfeit").hidden, false);
	assert.equal(page.elements("gauntletResume").hidden, true);
	assert.equal(page.elements("modeGauntlet").hidden, true, "no Start gauntlet that would loop on a 409");
	await press(page, "gauntletForfeit");
	await press(page, "gauntletForfeit");
	assert.deepEqual(page.sent.actions, ["forfeit"]);
	assert.equal(page.elements("gauntletCard").hidden, false);
});

test("an open gauntlet that couldn't be checked at load says why in the note; none open says nothing", () => {
	const cases = [
		[{ status: 429, message: "Too many puzzle requests. Try again in 3 seconds" }, "Too many puzzle requests. Try again in 3 seconds"],
		[{ status: 503, serverError: true }, "Your gauntlet couldn't be checked. Try again later."],
		[{}, "Your gauntlet couldn't be checked. Try again later."], // NO ANSWER
		[{ status: 404, message: "No open gauntlet" }, ""],
		[null, ""], // A GUEST: NOT ASKED
	];
	for (const [answer, said] of cases) {
		const page = loadPage({ game: { SIGNED_IN: !!answer } });
		page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited", answer);
		page.panel.startPuzzle();
		assert.equal(page.elements("gauntletNote").textContent, said, JSON.stringify(answer));
	}
});

test("the page hands the panel getGauntlet's answer, an empty one when none came, nothing for a guest", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/puzzles/index.js"), "utf8");
	assert.match(source, /preparePuzzle\(answer, "unlimited", sessionUser \? open \|\| \{\} : null\)/);
});

test("the arrow keys, Home and End move between the mode tabs, pick the one they land on and send nothing", () => {
	const page = loadPage({ game: { SIGNED_IN: true } });
	page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	page.panel.startPuzzle();
	const tabs = { gauntlet: page.elements("modeGauntlet"), unlimited: page.elements("modeUnlimited") };
	const picked = (name) => {
		for (const [other, button] of Object.entries(tabs)) {
			assert.equal(button["aria-selected"], String(other === name), `${other} aria-selected`);
			assert.equal(button.tabIndex, other === name ? 0 : -1, `${other} tabIndex`);
		}
		assert.equal(page.elements("puzzleForm")["aria-labelledby"], tabs[name].id, "the form is labelled by its tab");
	};
	const key = (name, key) => tabs[name].on.keydown({ key, preventDefault() { } });
	picked("gauntlet");
	key("gauntlet", "ArrowRight");
	picked("unlimited");
	assert.equal(global.document.activeElement, tabs.unlimited);
	assert.equal(page.elements("puzzleStart").textContent, "Play");
	key("unlimited", "ArrowRight");
	picked("gauntlet");
	key("gauntlet", "ArrowLeft");
	picked("unlimited");
	key("unlimited", "Home");
	picked("gauntlet");
	key("gauntlet", "End");
	picked("unlimited");
	key("unlimited", "a");
	picked("unlimited");
	assert.equal(page.asked.length + page.sent.starts + page.location.assigned.length, 0);
});

test("Start gauntlet opens /puzzles on a 200 or a 409, and says why in the note otherwise", async () => {
	const cases = [
		[{ status: 200 }, ["/puzzles"], ""],
		[{ status: 409, message: "A gauntlet is already open" }, ["/puzzles"], ""],
		[{ status: 404, message: "Not enough new puzzles for this range and theme. Try another." }, [], "Not enough new puzzles for this range and theme. Try another."],
		[{ status: 429, message: "Too many puzzle requests. Try again in 3 seconds" }, [], "Too many puzzle requests. Try again in 3 seconds"],
		[undefined, [], "The gauntlet couldn't be started. Try again."],
	];
	for (const [answer, assigned, said] of cases) {
		const page = loadPage({ game: { SIGNED_IN: true }, starts: [answer] });
		page.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
		page.panel.startPuzzle();
		page.elements("puzzleForm").on.submit({ preventDefault() { } });
		await flush();
		const status = answer?.status;
		assert.equal(page.sent.starts, 1, `${status} sent`);
		assert.deepEqual(page.location.assigned, assigned, `${status} assigned`);
		assert.equal(page.elements("gauntletNote").textContent, said, `${status} note`);
		if (!assigned.length) { assert.equal(page.elements("puzzleStart").disabled, false, `${status} Start again`); }
	}
});

test("New gauntlet keeps the card's length, the form picks up ?length=, and Sign in returns to the same query", async () => {
	const page = loadPage({ search: "?range=1400-1600&length=25", actions: [{ status: 200, card: { ...CARD, length: 25 } }] });
	page.panel.preparePuzzle({ status: 200, gauntlet: { ...GAUNTLET, length: 25 }, puzzle: PUZZLE }, "gauntlet");
	page.panel.startPuzzle();
	assert.equal(page.elements("puzzleLength").value, "25");
	assert.equal(page.elements("gauntletSignIn").href, "/login?returnTo=%2Fpuzzles%3Frange%3D1400-1600%26length%3D25");
	await press(page, "gauntletForfeit");
	await press(page, "gauntletForfeit");
	await press(page, "gauntletNew");
	assert.deepEqual(page.location.assigned, ["/puzzles?range=1400-1600&theme=fork&length=25"]);
	const odd = loadPage({ search: "?length=7" });
	odd.panel.preparePuzzle({ status: 200, puzzle: PUZZLE }, "unlimited");
	odd.panel.startPuzzle();
	assert.equal(odd.elements("puzzleLength").value, "", "a length not offered is ignored");
});
