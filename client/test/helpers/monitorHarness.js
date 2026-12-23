/*
 *  monitorHarness.js  --  chess frontend test helper
 *	A Meridian terminal monitor with fake storage, a settable clock & recording show, announce & handlers, and the
 *	finders the monitor tests share (buttons, windows, focus walks), & the page panels as panels.js reads them.
 *
 */

const assert = require("node:assert/strict");
const { createMonitor } = require("../../src/js/gameplay/three/monitor/monitor.js");
const { nextFocus } = require("../../src/js/gameplay/three/monitor/controls.js");
const { blank } = require("../../src/js/gameplay/three/monitor/store.js");
const { defaults: defaultWins, raise } = require("../../src/js/gameplay/three/monitor/windows.js");
const { SCREEN } = require("../../src/js/gameplay/three/monitor/screens/index.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const T0 = new Date(2026, 10, 27, 14, 5).getTime(); // 14:05 LOCAL
const ALL = ["hint", "takeback", "draw", "restart", "pgn"].map((id) => ({ id, label: id, shown: true, enabled: true }));
const OUTSIDE = ["hint", "takeback", "draw", "declineDraw", "declineTakeback", "restart", "forfeit", "sound", "move", "panel"];
const HINT = ["Type help for commands.", "dim"];

// A bot game, the player is White, nothing played yet
function base(over = {}) {
	return {
		gameId: "g1", who: "GUEST", signedIn: false, cards: false, ai: true, over: false, yourTurn: true, playerColor: "w", offline: false,
		thinking: false, saving: false, fen: START, check: false, result: "", material: "even", moves: [], opening: null, opponent: "",
		hint: null, offers: { draw: null, takeback: null }, sound: true, actions: ALL, ...over,
	};
}

// A monitor with fake storage, a settable clock & recording show, announce & handlers. opts.term seeds the kept state
function make(opts = {}) {
	const clock = { t: T0 };
	const terms = [], prefsSaved = [], said = [], calls = [];
	let shown = 0;
	const stored = opts.term ? JSON.parse(JSON.stringify(opts.term)) : null;
	const handlers = {};
	for (const name of opts.handlers || OUTSIDE) {
		handlers[name] = (...args) => { calls.push([name, ...args]); return name === "move" ? { san: "e4" } : undefined; };
	}
	const m = createMonitor({
		boot: opts.boot === true, // THE BOOT LINES ARE OFF IN THESE TESTS UNLESS ONE ASKS FOR THEM
		show: () => { shown++; },
		announce: (text) => said.push(text),
		handlers,
		loadPrefs: () => ({ version: 2, theme: "slateamber" }),
		savePrefs: (p) => prefsSaved.push(p),
		loadTerm: () => (stored ? JSON.parse(JSON.stringify(stored)) : blank()),
		saveTerm: (t) => terms.push(JSON.parse(JSON.stringify(t))),
		reduce: () => Boolean(opts.reduce),
		now: () => clock.t,
		...opts.deps,
	});
	return Object.assign(m, { clock, terms, prefsSaved, said, calls, shown: () => shown, last: () => terms[terms.length - 1] });
}

// THE PUZZLE PANEL'S BUTTONS, IN panels.js's ORDER
const PUZZLE_BUTTON_IDS = ["puzzleShow", "puzzleRetry", "puzzleNext", "gauntletForfeit", "puzzleSource", "gauntletResume", "gauntletSignIn", "modeGauntlet", "modeUnlimited", "puzzleStart", "gauntletSave", "gauntletFeature", "gauntletNew"];

// The puzzle panel as panels.js reads it: a gauntlet on its third box
function puzzlePanel(over = {}) {
	const shown = ["puzzleShow", "gauntletForfeit", "modeGauntlet", "modeUnlimited"];
	return {
		mode: "gauntlet", status: "Find the best move for White.", info: "Rating 1500", count: "Box 3 of 10", line: "", note: "", showNote: true,
		boxes: [{ state: "solved", current: false }, { state: "missed", current: false }, { state: null, current: true }],
		tab: "gauntlet",
		buttons: PUZZLE_BUTTON_IDS.map((id) => ({ id, label: id, shown: shown.includes(id), enabled: true })),
		fields: [{ id: "puzzleRange", label: "Difficulty", shown: true, text: "1400-1600" }, { id: "puzzleLength", label: "Length", shown: false, text: "10" }, { id: "puzzleTheme", label: "Theme", shown: true, text: "Any theme" }],
		card: null,
		...over,
	};
}

// The analysis panel as panels.js reads it: the engine on, a bot picked, the explorer open
function analysisPanel(over = {}) {
	return {
		step: { label: "Move 3, White", first: true, back: true, forward: false, last: false },
		engine: { score: "+0.4", depth: "Depth 18", toggle: "Stop", limit: 20, min: 10, max: 30, lines: [{ score: "+0.4", moves: "e4 e5 Nf3" }, { score: "+0.2", moves: "d4 d5" }], sealed: null },
		bot: { level: "Bot 1200", side: "White", note: "Bot plays Black.", act: "Move now" },
		explorer: { open: true, db: "lichess", opening: "B20 Sicilian Defense", status: "", rows: [{ san: "e4", games: "12.4K", white: 52, draws: 30, black: 18, play: true }, { san: "d4", games: 900, white: 50, draws: 30, black: 20, play: true }] },
		...over,
	};
}

// A replay's steps & explorer as panels.js reads them: the game went on 1. d4, the only move that can be pressed
function replayPanel() {
	const { explorer } = analysisPanel();
	return { step: { label: "Start", first: false, back: false, forward: true, last: true }, explorer: { ...explorer, rows: explorer.rows.map((row) => ({ ...row, play: row.san === "d4" })) } };
}

// A board page's data, its panel read
const onPage = (page, over = {}) => base({ page, [page]: page === "puzzle" ? puzzlePanel() : analysisPanel(), ...over });

const kept = (over = {}) => ({ ...blank(), gameId: "g1", ...over });

// Zoomed on a terminal with data
function zoomed(opts = {}, d = base()) {
	const m = make({ ...opts, term: kept(opts.term) });
	m.update(d);
	m.enter();
	m.arrived();
	return m;
}

// The default windows with Mail moved & sized to r (short by default: its two panes show & it scrolls down) & brought to the front
const smallMail = (r = { x: 20, y: 20, w: 280, h: 60 }) => raise(defaultWins().map((w) => (w.id === "mail" ? { ...w, ...r } : w)), "mail");

function type(m, text) { for (const ch of text) { m.key(ch); } }
const texts = (m) => m.view().v.term.lines.map((l) => l[0]);
const centre = (b) => [b.x + b.w / 2, b.y + b.h / 2];
const button = (m, id) => [...m.view().buttons, ...m.view().tabs].find((b) => b.id === id);
function press(m, id) { return m.pointer("press", ...centre(button(m, id))); }
const win = (m, id) => m.view().wins.find((w) => w.id === id);
const frontId = (m) => (m.view().wins.find((w) => w.front) || {}).id;
const ids = (m) => m.view().wins.map((w) => w.id);

// The focus is always null, the console (Session in front), a tab, the front window's boxes or one of its buttons
function valid(m) {
	const view = m.view();
	const f = view.wins.find((w) => w.front);
	const ok = [...view.tabs.map((b) => b.id)];
	if (f) { ok.push("win:close", ...SCREEN[f.id].buttons(f.v).map((b) => b.id)); }
	assert.ok(view.focus === null || ok.includes(view.focus) || (view.focus === "console" && f && f.id === "session"), String(view.focus));
	assert.equal(view.wins.filter((w) => w.front).length, f ? 1 : 0);
}

// Walks the focus by W/A/S/D to id along the shortest key path nextFocus gives (for windows that do not scroll)
function focusTo(m, id) {
	const dirs = { s: "down", d: "right", w: "up", a: "left" };
	const all = [...m.view().buttons, ...m.view().tabs];
	const paths = new Map([[m.view().focus, ""]]);
	for (const [at, keys] of paths) {
		for (const k of Object.keys(dirs)) {
			const to = nextFocus(all, at, dirs[k]);
			if (!paths.has(to)) { paths.set(to, keys + k); }
		}
	}
	assert.ok(paths.has(id), id);
	for (const k of paths.get(id)) { m.key(k); }
	assert.equal(m.view().focus, id);
}

// The Log with n entries, open, sized & in front
const logTerm = (n, r = {}) => ({
	log: Array.from({ length: n }, (_, i) => ["14:00", `entry ${i}`, "ink"]),
	wins: raise(defaultWins().map((w) => (w.id === "log" ? { ...w, ...r, open: true } : w)), "log"),
});

module.exports = { T0, ALL, OUTSIDE, HINT, PUZZLE_BUTTON_IDS, base, puzzlePanel, analysisPanel, replayPanel, onPage, make, kept, zoomed, smallMail, logTerm, type, texts, centre, button, press, win, frontId, ids, valid, focusTo };
