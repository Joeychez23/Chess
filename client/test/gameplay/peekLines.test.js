/*
 *  peekLines.test.js  --  chess frontend tests
 *	The puzzle's line in the phone's peek sheet (gameplay/puzzle/index.js puzzlePeek): the status as the title, the info or the box
 *	count as the detail, & the one button the peek offers
 *
 */

const { describe, test } = require("node:test");

describe("puzzle peek", () => {
	const assert = require("node:assert/strict");
	const path = require("node:path");
	const Module = require("node:module");

	const FILE = path.join(__dirname, "../../src/js/gameplay/puzzle/index.js");
	const REAL = /[\\/]puzzle[\\/](board|rules)\.js$/; // THE PURE FILES LOAD AS THEY ARE

	// EVERY OTHER MODULE & THE PAGE'S ELEMENTS ARE STUBS THAT DO NOTHING (AS puzzlePanel.test.js)
	const noop = new Proxy(function () { }, { get: (target, key) => key === "then" ? undefined : noop, apply: () => noop });
	global.document = { getElementById: () => noop, createElement: () => noop };
	global.window = { location: { search: "", assign() { } } };
	global.localStorage = { getItem: () => null, setItem() { } };
	const origLoad = Module._load;
	Module._load = function (req, parent, ...rest) {
		let f; try { f = Module._resolveFilename(req, parent); } catch { f = null; }
		if (parent?.filename === FILE && !(f && REAL.test(f))) { return noop; }
		return origLoad.call(this, req, parent, ...rest);
	};
	const { puzzlePeek, panelView } = require(FILE);
	Module._load = origLoad;

	const t = (text) => text;
	const labels = { puzzleNext: "Next puzzle", puzzleShow: "See the move", puzzleRetry: "Retry", gauntletNew: "New gauntlet", puzzleStart: "Play" };
	const peek = (show, more = {}) => puzzlePeek({ show: { puzzleStatus: true, puzzleInfo: true, ...show }, status: "Your move", info: "", count: "", labels, t, ...more });

	test("solving: the status is the title and See the move is the button", () => {
		const view = peek({ puzzleShow: true });
		assert.equal(view.title, "Your move");
		assert.deepEqual(view.act, { label: "See the move", target: "puzzleShow" });
	});

	test("solved: Next wins over See the move and Retry", () => {
		assert.equal(peek({ puzzleShow: true, puzzleRetry: true, puzzleNext: true }).act.target, "puzzleNext");
		assert.equal(peek({ puzzleNext: true, puzzleRetry: true }).act.target, "puzzleNext");
	});

	test("the button's order: Next, See the move, Retry, New gauntlet, then the form's start", () => {
		assert.equal(peek({ puzzleShow: true, puzzleRetry: true }).act.target, "puzzleShow");
		assert.equal(peek({ puzzleRetry: true }).act.target, "puzzleRetry");
		assert.deepEqual(peek({ gauntletCard: true }).act, { label: "New gauntlet", target: "gauntletNew" });
		assert.deepEqual(peek({ puzzleStatus: false, puzzleForm: true, puzzleStart: true }).act, { label: "Play", target: "puzzleStart" });
	});

	test("an unlimited puzzle on the board offers no button: Start gauntlet or Play would abandon it", () => {
		for (const signedIn of [true, false]) {
			const { show } = panelView({ mode: "unlimited", signedIn });
			assert.equal(puzzlePeek({ show, status: "Your move", info: "", count: "", labels, t }).act, null, `signedIn ${signedIn}`);
		}
		assert.equal(peek({ puzzleStatus: false, puzzleForm: true, puzzleStart: true }).act.target, "puzzleStart", "the form with no puzzle shown");
	});

	test("nothing to press gives no button", () => {
		assert.equal(peek({}).act, null);
		assert.equal(peek({ puzzleForm: true, gauntletSignIn: true }).act, null, "a guest on the gauntlet tab has no start button to press");
	});

	test("an empty status says Puzzle", () => {
		assert.equal(peek({}, { status: "" }).title, "Puzzle");
	});

	test("a status the panel hides is not the title (the finished gauntlet's card)", () => {
		assert.equal(puzzlePeek({ show: { gauntletCard: true }, status: "Solved", info: "Box 10 is missed", count: "Box 10 of 10", labels, t }).title, "Puzzle");
		assert.equal(puzzlePeek({ show: { gauntletCard: true }, status: "Solved", info: "Box 10 is missed", count: "Box 10 of 10", labels, t }).detail, "");
	});

	test("the detail is the info, or the box count when the info is empty", () => {
		assert.equal(peek({ gauntletHead: true }, { info: "", count: "3 / 10" }).detail, "3 / 10");
		assert.equal(peek({ gauntletHead: true }, { info: "Find the best move for White.", count: "3 / 10" }).detail, "Find the best move for White.");
		assert.equal(peek({}, { info: "" }).detail, "");
	});

	/* ---------------------------------------------------------------- */
	// The peek on a page: a failed request's reason shows in the peek
	/* ---------------------------------------------------------------- */
	const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	const PUZZLE = { id: "aaaa", fen: START, first: "e2e4", rating: 1400, url: "https://lichess.org/abc" };
	const GAUNTLET = { id: "0a1b2c3d", min: 1400, max: 1600, theme: "fork", length: 10, index: 3, boxes: ["solved", "solved", "missed"], decided: false, startedAt: 1 };
	const flush = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

	/** The file loaded fresh on fake elements (as puzzlePanel.test.js), with the peek sheet recorded */
	function loadPage({ answers = [], sends = [], actions = [] } = {}) {
		const elements = {};
		const element = (id) => elements[id] ||= {
			id, hidden: false, disabled: false, textContent: "", value: "", tabIndex: 0, on: {}, dataset: {},
			addEventListener(type, fn) { this.on[type] = fn; }, append() { }, focus() { }, setAttribute(name, value) { this[name] = value; }, querySelectorAll: () => [],
		};
		global.document = { getElementById: element, activeElement: null };
		global.window = { location: { search: "", assign() { }, reload() { } } };
		global.Option = function () { };
		const peeked = { text: null, act: undefined, said: [] };
		const landings = [];
		const game = {};
		const stubs = {
			"../state/index.js": { game },
			"../utils/index.js": { countStartPieces: () => 32 },
			"../moves/index.js": { showPosition() { }, playMoveSound() { }, refreshData() { }, startSlide() { }, onReadOnlySlide: (fn) => landings.push(fn) },
			"../draw/index.js": { handleInitialData() { } },
			"../movelist/index.js": { setMoves() { }, setPanelTitle() { } },
			"../movelist/peekSheet.js": { peekSheet: () => ({ setText: (text) => { peeked.text = text; }, setAct: (act) => { peeked.act = act; }, say: (text) => { peeked.said.push(text); } }) },
			"../validate/index.js": {
				getNextPuzzle: async () => answers.shift(), sendPuzzleMove: async () => sends.shift(), sendGauntletMove: async () => undefined,
				gauntletAction: async () => actions.shift(), startGauntlet: async () => undefined, cardAction: async () => undefined,
			},
			"../../i18n/index.js": { t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key]), tm: (text) => text },
			"../../pages/utils/confirm.js": { confirmPress: () => false },
			"./gauntlet.js": {
				RANGE_MINS: [1400], LENGTHS: [10], DEFAULT_MIN: 1400, DEFAULT_LENGTH: 10, rangeParam: (min) => `${min}-${min + 200}`, readRangeParam: () => null,
				cardLine: () => "", rangeLabel: () => "", practiceAnswer: () => ({ status: 200, correct: true, done: true }),
			},
			"./card.js": { drawBoxes() { }, drawCard() { }, fillRangeSelect() { }, fillLengthSelect() { } },
		};
		delete require.cache[FILE];
		Module._load = function (req, parent, ...rest) {
			if (parent?.filename === FILE && stubs[req]) { return stubs[req]; }
			return origLoad.call(this, req, parent, ...rest);
		};
		try { return { panel: require(FILE), elements: element, peeked, landings, game }; } finally { Module._load = origLoad; }
	}

	/** The puzzle loaded & the opponent's first move landed: the player's turn */
	async function atPlayersTurn(page, answer, mode) {
		page.panel.preparePuzzle(answer, mode);
		page.panel.loadPuzzleBoard();
		page.panel.startPuzzle();
		await flush(600);
		page.landings.shift()();
		await flush();
	}

	test("a failed Next puts its reason in the peek's title, not only in the closed sheet", async () => {
		const page = loadPage({ answers: [{ status: 429, message: "Too many requests. Wait a moment." }], sends: [{ status: 200, correct: true, done: true }] });
		await atPlayersTurn(page, { status: 200, puzzle: PUZZLE }, "unlimited");
		page.game.moveObj = { from: "e7", to: "e5" };
		page.panel.puzzleMove();
		await flush();
		assert.equal(page.peeked.text.title, "Solved");
		page.elements("puzzleNext").on.click();
		await flush();
		assert.equal(page.elements("puzzleStatus").textContent, "Too many requests. Wait a moment.");
		assert.equal(page.peeked.text.title, "Too many requests. Wait a moment.");
		assert.equal(page.peeked.act.target, "puzzleNext", "Next can be pressed again");
	});

	test("a failed See the move on a gauntlet box puts its reason in the peek's title", async () => {
		const page = loadPage({ actions: [{ status: 500, serverError: true }] });
		await atPlayersTurn(page, { status: 200, gauntlet: GAUNTLET, puzzle: { ...PUZZLE, url: null } }, "gauntlet");
		page.elements("puzzleShow").on.click();
		await flush();
		assert.equal(page.peeked.text.title, "The move couldn't be shown. Try again.");
		assert.equal(page.peeked.act.target, "puzzleShow");
	});

	test("the closed sheet's live line says the puzzle's result and a failed request's reason", async () => {
		const page = loadPage({ answers: [{ status: 429, message: "Too many requests. Wait a moment." }], sends: [{ status: 200, correct: true, done: true }] });
		await atPlayersTurn(page, { status: 200, puzzle: PUZZLE }, "unlimited");
		page.game.moveObj = { from: "e7", to: "e5" };
		page.panel.puzzleMove();
		await flush();
		assert.ok(page.peeked.said.includes("Solved"), "the result is said");
		page.elements("puzzleNext").on.click();
		await flush();
		assert.equal(page.peeked.said.at(-1), "Too many requests. Wait a moment.");
	});
});

/*
 *	The engine's line in the phone's peek sheet (gameplay/freeboard/enginePanel.js peekLine & createEnginePanel's onPeek): the score
 *	as the title, the best line's moves as the detail, the same text the score shows
 *
 */

describe("engine peek", () => {
	const assert = require("node:assert/strict");
	const { createEnginePanel, panelView, peekLine } = require("../../src/js/gameplay/freeboard/enginePanel.js");
	const { newLine } = require("../../src/js/gameplay/freeboard/line.js");

	const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	const t = (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => vars[name]);
	const THREE = [
		{ score: { cp: 34 }, pv: ["e2e4", "e7e5", "g1f3"] },
		{ score: { cp: 20 }, pv: ["d2d4", "d7d5"] },
	];

	function element(children = {}) {
		return {
			textContent: "", hidden: false, disabled: false, style: {},
			classList: { toggle() { } },
			querySelector: (selector) => children[selector] || null,
			addEventListener() { },
			focus() { },
		};
	}

	test("a score with lines peeks the score and the best line's moves", () => {
		const view = panelView({ status: "thinking", fen: START, depth: 18, max: 20, lines: THREE }, START, t);
		assert.deepEqual(peekLine(view), { title: "+0.34", detail: "e4 e5 Nf3" });
	});

	test("a sentence in the score place peeks no moves", () => {
		assert.deepEqual(peekLine(panelView({ status: "failed" }, START, t)), { title: "The engine isn't available in this browser.", detail: "" });
		assert.deepEqual(peekLine({ score: "+1.00", message: false, lines: [] }), { title: "+1.00", detail: "" });
	});

	test("the panel peeks what the score shows, on loading and on each update", () => {
		const seen = [];
		let onUpdate = null;
		const els = {
			score: element(), depth: element(), limit: { ...element(), value: "20" }, toggle: element(), meter: element({ i: element() }),
			lines: [0, 1, 2].map(() => element({ ".lineScore": element(), ".lineMoves": element() })),
		};
		createEnginePanel({
			makeEngine(options) { onUpdate = options.onUpdate; return { analyze() { }, stop() { } }; },
			currentLine: () => newLine(), onLineChange() { }, playLineMove() { }, showLocalEval() { }, hideBar() { },
			game: {}, els, doc: { addEventListener() { } }, t,
			onPeek: (text) => seen.push({ ...text, score: els.score.textContent }),
		});
		onUpdate({ status: "loading", fen: START });
		assert.deepEqual(seen.at(-1), { title: "Loading engine…", detail: "", score: "Loading engine…" });
		onUpdate({ status: "thinking", fen: START, depth: 18, max: 20, lines: THREE });
		assert.deepEqual(seen.at(-1), { title: "+0.34", detail: "e4 e5 Nf3", score: "+0.34" });
		for (const text of seen) { assert.equal(text.title, text.score, "the peek's title is the score's text"); }
	});

	/** The panel on fake elements whose listeners are kept, with each peek recorded beside the score's text */
	function loadPanel() {
		const seen = [];
		const listeners = {};
		let onUpdate = null;
		let lineChange = null;
		const toggle = { ...element(), addEventListener(type, fn) { listeners[type] = fn; } };
		const els = {
			score: element(), depth: element(), limit: { ...element(), value: "20" }, toggle, meter: element({ i: element() }),
			lines: [0, 1, 2].map(() => element({ ".lineScore": element(), ".lineMoves": element() })),
		};
		createEnginePanel({
			makeEngine(options) { onUpdate = options.onUpdate; return { analyze() { }, stop() { } }; },
			currentLine: () => newLine(), onLineChange(fn) { lineChange = fn; }, playLineMove() { }, showLocalEval() { }, hideBar() { },
			game: {}, els, doc: { addEventListener() { } }, t,
			onPeek: (text) => seen.push({ ...text, score: els.score.textContent }),
		});
		return { seen, els, update: (u) => onUpdate(u), lineChange: () => lineChange(newLine()), stop: () => listeners.click() };
	}

	test("a line change while the engine loads peeks Loading engine… again", () => {
		const panel = loadPanel();
		panel.update({ status: "loading", fen: START });
		const before = panel.seen.length;
		panel.lineChange();
		assert.equal(panel.seen.length, before + 1, "the line change peeks");
		assert.deepEqual(panel.seen.at(-1), { title: "Loading engine…", detail: "", score: "Loading engine…" });
	});

	test("Stop while the engine loads clears the peek with the score", () => {
		const panel = loadPanel();
		panel.update({ status: "loading", fen: START });
		panel.stop();
		assert.deepEqual(panel.seen.at(-1), { title: "", detail: "", score: "" });
	});

	test("on the analysis page an empty score peeks Analysis, so the peek's toggle always has a name", () => {
		const Module = require("node:module");
		const FILE = require.resolve("../../src/js/gameplay/freeboard/enginePanel.js");
		const peeked = [];
		const stubs = {
			"../state/index.js": { game: {} },
			"../../i18n/index.js": { t },
			"./index.js": { currentLine: () => newLine(), onLineChange() { }, playLineMove() { } },
			"../analysis/index.js": { useLocalEval() { }, showLocalEval() { }, hideEvalBar() { } },
			"../movelist/peekSheet.js": { peekSheet: () => ({ setText: (text) => peeked.push(text) }) },
		};
		const lines = [0, 1, 2].map(() => element({ ".lineScore": element(), ".lineMoves": element() }));
		global.document = {
			getElementById: () => ({ ...element({ i: element() }), value: "20", min: "10", max: "30", style: { setProperty() { } } }),
			querySelectorAll: (selector) => selector.includes("engineLine") ? lines : [],
			addEventListener() { },
		};
		global.localStorage = { getItem: () => null, setItem() { } };
		const origLoad = Module._load;
		Module._load = function (req, parent, ...rest) {
			if (parent?.filename === FILE && stubs[req]) { return stubs[req]; }
			return origLoad.call(this, req, parent, ...rest);
		};
		try {
			require(FILE).startEnginePanel({ makeEngine: () => ({ analyze() { }, stop() { } }) });
		} finally { Module._load = origLoad; delete global.document; delete global.localStorage; }
		assert.deepEqual(peeked.at(-1), { title: "Analysis", detail: "" }, "the first position, before the engine's first update");
	});
});

/*
 *	The analysis bot's button in the phone's peek sheet (gameplay/freeboard/board.js botAct): Try again after a reply that failed,
 *	Move now when it's the bot's turn, no button otherwise. The page (freeboard/index.js onBot) hands it to peekSheet().setAct
 *
 */

describe("bot peek", () => {
	const assert = require("node:assert/strict");
	const { botAct } = require("../../src/js/gameplay/freeboard/board.js");

	const t = (text) => `[${text}]`;

	test("a reply that failed peeks Try again, aimed at the bot's button", () => {
		assert.deepEqual(botAct({ kind: "failed" }, t), { label: "[Try again]", target: "analysisBotMove" });
	});

	test("the bot's turn after a step peeks Move now", () => {
		assert.deepEqual(botAct({ kind: "waiting" }, t), { label: "[Move now]", target: "analysisBotMove" });
	});

	test("every other state peeks no button", () => {
		for (const kind of ["idle", "thinking", "played", "over"]) { assert.equal(botAct({ kind }, t), null, kind); }
	});
});

// ---------------------------------------------------------------- //
// A game's peek: "Moves" & its latest row (peekSheet.js movesPeek, written by movelist/index.js renderRows)
// ---------------------------------------------------------------- //

describe("moves peek", () => {
	const assert = require("node:assert/strict");
	const { movesPeek } = require("../../src/js/gameplay/movelist/peekSheet.js");
	const t = (s) => s;

	test("no moves yet: Moves and no detail", () => {
		assert.deepEqual(movesPeek([], t), { title: "Moves", detail: "" });
	});

	test("the latest row, white's move alone or both", () => {
		assert.equal(movesPeek([{ number: 1, white: "e4", black: "e5" }, { number: 2, white: "Nf3", black: "" }], t).detail, "2. Nf3");
		assert.equal(movesPeek([{ number: 1, white: "e4", black: "e5" }, { number: 2, white: "Nf3", black: "Nc6" }], t).detail, "2. Nf3 Nc6");
	});

	test("a set position where black moved first keeps the row's blank mark", () => {
		assert.equal(movesPeek([{ number: 12, white: "…", black: "Qd5" }], t).detail, "12. … Qd5");
	});
});
