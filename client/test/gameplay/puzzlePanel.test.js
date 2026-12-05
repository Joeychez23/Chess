/*
 *  puzzlePanel.test.js  --  chess frontend tests
 *	Puzzle Panel: what the puzzle page's panel says for each state of the board (gameplay/puzzle/index.js stateText). The file runs
 *	on the page's modules, so they are stubbed here & only stateText is checked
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
	if (parent?.filename === FILE && f && !REAL.test(f)) { return noop; }
	return origLoad.call(this, req, parent, ...rest);
};
const { stateText } = require(FILE);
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

test("a move that couldn't be checked says why: too many requests, or try again", () => {
	assert.equal(stateText({ kind: "error", status: 429 }, t), "Too many requests. Wait a moment.");
	assert.equal(stateText({ kind: "error", status: 503 }, t), "The move couldn't be checked. Try again.");
	assert.equal(stateText({ kind: "error" }, t), "The move couldn't be checked. Try again.");
});

/* ---------------------------------------------------------------- */
// The panel on a page
/* ---------------------------------------------------------------- */
const fs = require("node:fs");
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"; // WHITE'S FIRST MOVE IS THE OPPONENT'S, THE PLAYER IS BLACK
const PUZZLE = { id: "aaaa", fen: START, first: "e2e4", rating: 1400, url: "https://lichess.org/abc" };
const flush = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The file loaded fresh on fake elements, with the board's game, the storage & the server's answers given
 * @param {object} options [{ storage: an object, or "blocked" for an accessor that throws; answers: getNextPuzzle's; sends: sendPuzzleMove's; game }]
 */
function loadPage({ storage = { getItem: () => null, setItem() { } }, answers = [], sends = [], game = {} } = {}) {
	const elements = {};
	const element = (id) => elements[id] ||= {
		id, hidden: false, disabled: false, textContent: "", value: "", tabIndex: 0, on: {},
		addEventListener(type, fn) { this.on[type] = fn; }, append() { }, focus() { global.document.activeElement = this; },
	};
	global.document = { getElementById: element, activeElement: null };
	const read = storage === "blocked" ? () => { throw new Error("SecurityError: access is denied"); } : () => storage;
	global.window = { location: { search: "", assign() { } } };
	Object.defineProperty(global.window, "localStorage", { configurable: true, get: read });
	Object.defineProperty(globalThis, "localStorage", { configurable: true, get: read });
	global.Option = function (text, value) { this.text = text; this.value = value; };
	const asked = [];
	const slides = [];
	const landings = [];
	const titles = [];
	const stubs = {
		"../state/index.js": { game },
		"../utils/index.js": { countStartPieces: () => 32 },
		"../moves/index.js": {
			showPosition() { }, playMoveSound() { }, refreshData() { },
			startSlide: (from, to) => slides.push([from, to]), onReadOnlySlide: (fn) => landings.push(fn),
		},
		"../movelist/index.js": { setMoves() { }, setPanelTitle: (name) => titles.push(name) },
		"../validate/index.js": {
			getNextPuzzle: async (url, theme) => { asked.push(theme); return answers.shift(); },
			sendPuzzleMove: async () => sends.shift(),
		},
		"../../i18n/index.js": { t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key]) },
	};
	delete require.cache[FILE];
	Module._load = function (req, parent, ...rest) {
		if (parent?.filename === FILE && stubs[req]) { return stubs[req]; }
		return origLoad.call(this, req, parent, ...rest);
	};
	try { return { panel: require(FILE), elements: element, asked, slides, landings, titles, game }; } finally { Module._load = origLoad; }
}

/** The page with the opponent's first move landed: the player's turn */
async function atPlayersTurn(page) {
	page.panel.startPuzzle();
	await flush(600); // THE FIRST MOVE WAITS FOR THE BOARD TO BE SEEN
	page.landings.shift()();
	await flush();
}

test("a guest with storage blocked still gets the opponent's first move and plays the puzzle, with no saved counts", async () => {
	const page = loadPage({ storage: "blocked", sends: [{ status: 200, correct: false }] });
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.deepEqual(page.slides, [["e2", "e4"]]);
	assert.equal(page.elements("puzzleRatingValue").textContent, "Solved 0 · Failed 0");
	page.game.moveObj = { from: "e7", to: "e5" };
	page.panel.puzzleMove();
	await flush();
	assert.equal(page.elements("puzzleStatus").textContent, "Not the move. Try again.");
	assert.equal(page.elements("puzzleShow").hidden, true, "a guest isn't sent the move to show");
	assert.equal(page.elements("puzzleRatingValue").textContent, "Solved 0 · Failed 0");
});

test("a guest is asked a new puzzle again, at most 3 more times, while it is one they have done; a signed in player never", async () => {
	const done = { getItem: () => JSON.stringify({ solved: 1, failed: 0, done: ["aaaa"] }), setItem() { } };
	const seen = { status: 200, rated: false, puzzle: PUZZLE };
	const fresh = { status: 200, rated: false, puzzle: { ...PUZZLE, id: "bbbb" } };
	let page = loadPage({ storage: done, answers: [seen, fresh] });
	assert.equal((await page.panel.askPuzzle("/api/chess", "fork")).puzzle.id, "bbbb");
	assert.deepEqual(page.asked, ["fork", "fork"]);
	page = loadPage({ storage: done, answers: [seen, seen, seen, seen, fresh] });
	assert.equal((await page.panel.askPuzzle("/api/chess", "")).puzzle.id, "aaaa");
	assert.equal(page.asked.length, 4);
	page = loadPage({ storage: done, answers: [{ ...seen, rated: true }, fresh] });
	assert.equal((await page.panel.askPuzzle("/api/chess", "")).puzzle.id, "aaaa");
	assert.equal(page.asked.length, 1);
});

test("the page's first puzzle goes through the same asking as Next puzzle", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/puzzles/index.js"), "utf8");
	assert.match(source, /await askPuzzle\(CHESS_URL, theme\)/);
	assert.doesNotMatch(source, /getNextPuzzle/);
});

test("the rating change stays shown after a later wrong try of the same puzzle", async () => {
	const page = loadPage({
		sends: [{ status: 200, correct: false, best: "d7d5", rating: { before: 1500, after: 1492 } }, { status: 200, correct: false, best: "d7d5" }],
	});
	page.panel.preparePuzzle({ status: 200, rated: true, puzzle_rating: { rating: 1500, provisional: false }, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	page.game.moveObj = { from: "e7", to: "e5" };
	page.panel.puzzleMove();
	await flush();
	assert.equal(page.elements("puzzleRatingValue").textContent, "1492");
	assert.equal(page.elements("puzzleRatingChange").textContent, "-8");
	page.game.moveObj = { from: "a7", to: "a6" };
	page.panel.puzzleMove();
	await flush();
	assert.equal(page.elements("puzzleRatingValue").textContent, "1492");
	assert.equal(page.elements("puzzleRatingChange").textContent, "-8");
});

test("See the move hiding itself moves focus to the status", async () => {
	const page = loadPage({ sends: [{ status: 200, correct: false, best: "d7d5" }, { status: 200, correct: true, done: true }] });
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	page.game.moveObj = { from: "e7", to: "e5" };
	page.panel.puzzleMove();
	await flush();
	const show = page.elements("puzzleShow");
	assert.equal(show.hidden, false);
	show.focus();
	show.on.click();
	await flush();
	assert.equal(show.hidden, true);
	assert.equal(global.document.activeElement, page.elements("puzzleStatus"));
});

test("Next puzzle loads the next one with focus on the status, and does nothing while a move slides", async () => {
	const next = { status: 200, rated: false, puzzle: { ...PUZZLE, id: "bbbb" } };
	const page = loadPage({ answers: [next, next], sends: [{ status: 200, correct: true, done: true }] });
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	page.game.moveObj = { from: "e7", to: "e5" };
	page.panel.puzzleMove();
	await flush();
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

test("the status can take focus and the rating line is a live region", () => {
	const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/play.html"), "utf8");
	assert.match(html, /<p id="puzzleStatus" role="status" tabindex="-1"><\/p>/);
	assert.match(html, /<p id="puzzleRating" aria-live="polite" aria-atomic="true">/);
});

test("a wrong move tells the page the puzzle is over, after the panel shows it; nothing before", async () => {
	const page = loadPage({ sends: [{ status: 200, correct: false, best: "d7d5" }] });
	const seen = [];
	page.panel.onPuzzleOver(() => seen.push(page.elements("puzzleStatus").textContent));
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.deepEqual(seen, []);
	page.game.moveObj = { from: "e7", to: "e5" };
	page.panel.puzzleMove();
	await flush();
	assert.deepEqual(seen, ["Not the move. Try again, or see the move."]);
});

test("the puzzles page opens the menu on its Puzzle tab only when the panel has no room", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/puzzles/index.js"), "utf8");
	assert.match(source, /onPuzzleOver\(function \(\) \{ if \(panelOutOfRoom\(\)\) \{ openMenuOn\("panel"\); \} \}\);/);
});

test("the rating parts: the label only when rated, ? while provisional, a signed change, a guest's count", () => {
	const { ratingParts } = loadPage().panel;
	assert.deepEqual(ratingParts({ rated: true, rating: 1492, provisional: false, diff: -8 }), { label: true, value: "1492", change: "-8" });
	assert.equal(ratingParts({ rated: true, rating: 1492, provisional: true, diff: null }).value, "1492?");
	assert.equal(ratingParts({ rated: true, rating: 1492, provisional: false, diff: 12 }).change, "+12");
	assert.equal(ratingParts({ rated: true, rating: 1492, provisional: false, diff: null }).change, "");
	assert.deepEqual(ratingParts({ rated: false, solved: 12, failed: 3 }), { label: false, value: "Solved 12 · Failed 3", change: "" });
});

test("a guest sees no rating label and no change, only the count", async () => {
	const page = loadPage();
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
	assert.equal(page.elements("puzzleRatingLabel").hidden, true);
	assert.equal(page.elements("puzzleRatingValue").textContent, "Solved 0 · Failed 0");
	assert.equal(page.elements("puzzleRatingChange").textContent, "");
});

test("starting the puzzle panel names the side panel Puzzle", () => {
	const page = loadPage();
	page.panel.preparePuzzle({ status: 200, rated: false, puzzle: PUZZLE });
	page.panel.startPuzzle();
	assert.deepEqual(page.titles, ["Puzzle"]);
});
