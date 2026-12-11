/*
 *  puzzlePage.js  --  chess frontend tests
 *	gameplay/puzzle/index.js loaded in node: its exports on modules that do nothing, or the whole page on fake elements with the board's
 *	game & the server's answers given. The stub map mirrors that file's import lines, so a source move there is fixed here
 *
 */

const path = require("node:path");
const Module = require("node:module");
const { SRC, readSrc, runFunctions } = require("./source.js");

const FILE = path.join(SRC, "js/gameplay/puzzle/index.js");
const REAL = /[\\/]puzzle[\\/](board|rules|panel)\.js$/; // THE PURE FILES LOAD AS THEY ARE
const origLoad = Module._load;

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"; // WHITE'S FIRST MOVE IS THE OPPONENT'S, THE PLAYER IS BLACK
const PUZZLE = { id: "aaaa", fen: START, first: "e2e4", rating: 1400, url: "https://lichess.org/abc" };
const GAUNTLET = { id: "0a1b2c3d", min: 1400, max: 1600, theme: "fork", length: 10, index: 3, boxes: ["solved", "solved", "missed"], decided: false, startedAt: 1 };
const SOLUTION = ["e2e4", "d7d5", "e4d5", "d8d5"];
const flush = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** The file's exports with every other module & the page's elements stubs that do nothing. Leaves those stubs in global's document, window & localStorage */
function loadPuzzleExports() {
	const noop = new Proxy(function () { }, { get: (target, key) => key === "then" ? undefined : noop, apply: () => noop });
	global.document = { getElementById: () => noop, createElement: () => noop };
	global.window = { location: { search: "", assign() { } } };
	global.localStorage = { getItem: () => null, setItem() { } };
	Module._load = function (req, parent, ...rest) {
		let f; try { f = Module._resolveFilename(req, parent); } catch { f = null; }
		if (parent?.filename === FILE && !(f && REAL.test(f))) { return noop; } // A HELPER NOT WRITTEN YET IS A STUB TOO
		return origLoad.call(this, req, parent, ...rest);
	};
	try { return require(FILE); } finally { Module._load = origLoad; }
}

/**
 * The file loaded fresh on fake elements, with the board's game & the server's answers given
 * @param {object} options [{ answers: getNextPuzzle's; sends: sendPuzzleMove's; gauntletSends: sendGauntletMove's; actions: gauntletAction's;
 * starts: startGauntlet's; search: the page's ?query; game; peek: true stubs movelist/peekSheet.js with a recorder (peeked), false loads the real one;
 * gauntlet: fields of the gauntlet.js stub that differ }]
 */
function loadPuzzlePage({ answers = [], sends = [], gauntletSends = [], actions = [], starts = [], search = "", game = {}, peek = false, gauntlet = {} } = {}) {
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
	const peeked = { text: null, act: undefined, said: [] };
	let armed = null; // confirmPress's BUTTON ASKING "Are you sure?"
	const stubs = {
		"../state/index.js": { game },
		"../utils/index.js": { countStartPieces: () => 32 },
		"../moves/board.js": {
			showPosition() { }, playMoveSound() { }, refreshData() { },
			...runFunctions(readSrc("js/gameplay/moves/board.js"), ["slideStep"], { game, startSlide: (from, to) => slides.push([from, to]) }), // THE REAL slideStep, ITS SLIDE RECORDED
			onReadOnlySlide: (fn) => landings.push(fn),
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
			...gauntlet,
		},
		"./card.js": { drawBoxes() { }, drawCard() { }, fillRangeSelect() { }, fillLengthSelect() { } },
	};
	if (peek) { stubs["../movelist/peekSheet.js"] = { peekSheet: () => ({ setText: (text) => { peeked.text = text; }, setAct: (act) => { peeked.act = act; }, say: (text) => { peeked.said.push(text); } }) }; }
	delete require.cache[FILE];
	Module._load = function (req, parent, ...rest) {
		if (parent?.filename === FILE && stubs[req]) { return stubs[req]; }
		return origLoad.call(this, req, parent, ...rest);
	};
	try { return { panel: require(FILE), elements: element, asked, slides, landings, titles, drawn, game, sent, location, peeked }; } finally { Module._load = origLoad; }
}

/** The page with the opponent's first move landed: the player's turn */
async function atPlayersTurn(page) {
	page.panel.startPuzzle();
	await flush(600); // THE FIRST MOVE WAITS FOR THE BOARD TO BE SEEN
	page.landings.shift()();
	await flush();
}

/** The puzzle prepared from the server's answer in this mode, its board loaded, then the player's turn */
async function startAt(page, answer, mode) {
	page.panel.preparePuzzle(answer, mode);
	page.panel.loadPuzzleBoard();
	await atPlayersTurn(page);
}

module.exports = { START, PUZZLE, GAUNTLET, SOLUTION, flush, loadPuzzleExports, loadPuzzlePage, atPlayersTurn, startAt };
