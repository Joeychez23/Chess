/*
 *  terminal-screens-boards.test.js  --  chess frontend tests
 *	The terminal's board windows: Puzzle, Analysis & Explorer (their buttons, presses & speech), kit.js wrapText, which windows a page
 *	has (available), the page window's footer tab & key 5, & the page window opening once per load.
 *	Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { testTheme, fakeCtx, whole, overlaps } = require("../helpers/monitorCanvas.js");
const { wrapText, FOOT } = require("../../src/js/gameplay/three/monitor/kit.js");
const { textWidth } = require("../../src/js/gameplay/three/pixelFont.js");
const { tabButtons, keyAction, describe: describeButton } = require("../../src/js/gameplay/three/monitor/controls.js");
const { available } = require("../../src/js/gameplay/three/monitor/monitor.js");
const { IDS, defaults, DESK, open } = require("../../src/js/gameplay/three/monitor/windows.js");
const { SCREEN, NAMES } = require("../../src/js/gameplay/three/monitor/screens/index.js");
const h = require("../helpers/monitorHarness.js");

const T = testTheme();
const spy = () => { const calls = []; const handlers = new Proxy({}, { get: (_, name) => (...args) => { calls.push([name, ...args]); } }); return { handlers, calls }; };
const btn = (id, label = id, over = {}) => ({ id, label, shown: true, enabled: true, ...over });

function puzzleData(over = {}) {
	const ids = ["puzzleShow", "puzzleRetry", "puzzleNext", "gauntletForfeit", "puzzleSource", "gauntletResume", "gauntletSignIn", "modeGauntlet", "modeUnlimited", "puzzleStart", "gauntletSave", "gauntletFeature", "gauntletNew"];
	const shown = ["puzzleShow", "gauntletForfeit", "modeGauntlet", "modeUnlimited"];
	return {
		mode: "gauntlet", status: "Find the best move for White.", info: "Rating 1500", count: "Box 3 of 10", line: "", note: "", showNote: true,
		boxes: [{ state: "solved", current: false }, { state: "missed", current: false }, { state: null, current: true }],
		tab: "gauntlet",
		buttons: ids.map((id) => btn(id, id, { shown: shown.includes(id) })),
		fields: [{ id: "puzzleRange", label: "Difficulty", shown: true, text: "1400-1600" }, { id: "puzzleLength", label: "Length", shown: false, text: "10" }, { id: "puzzleTheme", label: "Theme", shown: true, text: "Any theme" }],
		card: null,
		...over,
	};
}

function analysisData(over = {}) {
	return {
		step: { label: "Move 3, White", first: true, back: true, forward: false, last: false },
		engine: { score: "+0.4", depth: "Depth 18", toggle: "Stop", limit: 20, min: 10, max: 30, lines: [{ score: "+0.4", moves: "e4 e5 Nf3" }, { score: "+0.2", moves: "d4 d5" }], sealed: null },
		bot: { level: "Bot 1200", side: "White", note: "Bot plays Black.", act: "Move now" },
		explorer: { open: true, db: "lichess", opening: "B20 Sicilian Defense", status: "", rows: [{ san: "e4", games: "12.4K", white: 52, draws: 30, black: 18 }, { san: "d4", games: 900, white: 50, draws: 30, black: 20 }] },
		...over,
	};
}

const v = (over = {}) => ({ T, ui: {}, focus: null, hover: null, reduce: false, page: "puzzle", puzzle: puzzleData(), analysis: analysisData(), ...over });
const ids = (mod, data) => mod.buttons(data).map((b) => b.id);

// EVERY BUTTON ON WHOLE PIXELS, INSIDE THE CONTENT, NONE ON ANOTHER
function rectsOk(mod, data) {
	const size = mod.size(data), all = mod.buttons(data);
	for (const b of all) {
		assert.ok(whole(b), b.id);
		assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= size.w && b.y + b.h <= size.h, `${b.id} inside the content`);
		for (const o of all) { if (o !== b) { assert.ok(!overlaps(b, o), `${b.id} clear of ${o.id}`); } }
	}
	const ctx = fakeCtx();
	mod.draw(ctx, data);
	assert.ok(ctx.calls.length > 0);
}

describe("wrapText", () => {
	test("breaks between words so every line fits the width", () => {
		const lines = wrapText("Find the best move for White. One wrong move turns this box red.", 100);
		assert.ok(lines.length > 1);
		for (const line of lines) { assert.ok(textWidth(line) <= 100, line); }
		assert.equal(lines.join(" "), "Find the best move for White. One wrong move turns this box red.");
	});
	test("empty or missing text gives no lines, and a word wider than the width is cut to fit", () => {
		assert.deepEqual(wrapText("", 100), []);
		assert.deepEqual(wrapText(null, 100), []);
		const [line] = wrapText("W".repeat(60), 50);
		assert.ok(textWidth(line) <= 50);
	});
});

describe("puzzle screen", () => {
	const mod = SCREEN.puzzle;
	test("a gauntlet shows the mode tabs, its shown buttons and the shown fields, in that order", () => {
		assert.deepEqual(ids(mod, v()), ["modeGauntlet", "modeUnlimited", "puzzleShow", "gauntletForfeit", "puzzleRange", "puzzleTheme"]);
		rectsOk(mod, v());
	});
	test("the picked mode tab is marked on and the other off", () => {
		const b = mod.buttons(v());
		assert.equal(b.find((x) => x.id === "modeGauntlet").on, true);
		assert.equal(b.find((x) => x.id === "modeUnlimited").on, false);
	});
	test("a field reads label and value, and a disabled button stays disabled", () => {
		const p = puzzleData();
		p.buttons.find((b) => b.id === "puzzleShow").enabled = false;
		const b = mod.buttons(v({ puzzle: p }));
		assert.equal(b.find((x) => x.id === "puzzleRange").label, "Difficulty: 1400-1600");
		assert.equal(b.find((x) => x.id === "puzzleShow").enabled, false);
	});
	test("the result card shows Save, Feature and New gauntlet", () => {
		const p = puzzleData({ mode: "card", boxes: [], count: "", showNote: false, card: { name: "Forks 1400", boxes: [{ state: "solved", current: false }, { state: "forfeited", current: false }], accuracy: "90%", length: "10 puzzles", date: "6 Dec 2026", keep: "Kept for 21 days." } });
		p.buttons = p.buttons.map((b) => ({ ...b, shown: ["gauntletSave", "gauntletFeature", "gauntletNew"].includes(b.id) }));
		assert.deepEqual(ids(mod, v({ puzzle: p })), ["gauntletSave", "gauntletFeature", "gauntletNew", "puzzleRange", "puzzleTheme"]);
		rectsOk(mod, v({ puzzle: p }));
	});
	test("a narrow window still keeps every button inside its content", () => {
		rectsOk(mod, v({ box: { w: 120, h: 80 } }));
	});
	test("a button press clicks its control and a field press steps to the next option", () => {
		const { handlers, calls } = spy();
		mod.press("puzzleShow", handlers, v());
		mod.press("puzzleTheme", handlers, v());
		assert.deepEqual(calls, [["panel", "puzzleShow"], ["panel", "puzzleTheme", "next"]]);
	});
	test("speaks the status, the info and the count", () => {
		assert.equal(mod.speak(v()), "Find the best move for White. Rating 1500. Box 3 of 10.");
	});
	test("with no puzzle data yet it has no buttons and says it is waiting", () => {
		assert.deepEqual(mod.buttons(v({ puzzle: null })), []);
		assert.ok(mod.speak(v({ puzzle: null })).length > 0);
		rectsOk(mod, v({ puzzle: null }));
	});
});

describe("analysis screen", () => {
	const mod = SCREEN.analysis;
	test("shows the step buttons, the engine, its lines, the bot and the explorer button", () => {
		assert.deepEqual(ids(mod, v()), ["replayFirst", "replayBack", "replayForward", "replayLast", "engineToggle", "engineShallower", "engineDeeper",
			"engineLine:0", "engineLine:1", "analysisBotSelect", "analysisSideSelect", "analysisBotMove", "explorer"]);
		rectsOk(mod, v());
	});
	test("the step buttons follow the step's enabled state", () => {
		const on = Object.fromEntries(mod.buttons(v()).map((b) => [b.id, b.enabled]));
		assert.deepEqual([on.replayFirst, on.replayBack, on.replayForward, on.replayLast], [true, true, false, false]);
	});
	test("sealed lines, a hidden toggle and no bot leave those buttons out", () => {
		const a = analysisData({ bot: null });
		a.engine = { ...a.engine, toggle: null, lines: [], sealed: "Lines are hidden while Bot moves." };
		assert.deepEqual(ids(mod, v({ analysis: a })), ["replayFirst", "replayBack", "replayForward", "replayLast", "engineShallower", "engineDeeper", "explorer"]);
		rectsOk(mod, v({ analysis: a }));
	});
	test("a hidden side field leaves only Play against", () => {
		const a = analysisData();
		a.bot = { ...a.bot, side: null, act: null };
		assert.deepEqual(ids(mod, v({ analysis: a })).filter((id) => id.startsWith("analysis")), ["analysisBotSelect"]);
	});
	test("the bot fields read their label and value", () => {
		const b = mod.buttons(v());
		assert.equal(b.find((x) => x.id === "analysisBotSelect").label, "Play against: Bot 1200");
		assert.equal(b.find((x) => x.id === "analysisSideSelect").label, "You play: White");
	});
	test("presses call the panel with the right id and value, and the explorer button brings Explorer", () => {
		const { handlers, calls } = spy();
		for (const id of ["replayBack", "engineDeeper", "engineShallower", "engineLine:1", "analysisBotSelect", "analysisSideSelect", "analysisBotMove", "explorer"]) { mod.press(id, handlers, v()); }
		assert.deepEqual(calls, [["panel", "replayBack"], ["panel", "engineDeeper"], ["panel", "engineShallower"], ["panel", "engineLine", 1], ["panel", "analysisBotSelect", "next"],
			["panel", "analysisSideSelect", "next"], ["panel", "analysisBotMove"], ["screen", "explorer"]]);
	});
	test("the screen reader names the max depth - and + buttons", () => {
		const b = mod.buttons(v());
		assert.equal(describeButton(b.find((x) => x.id === "engineShallower"), b), "Less depth, button, 6 of 13");
		assert.equal(describeButton(b.find((x) => x.id === "engineDeeper"), b), "More depth, button, 7 of 13");
	});
	test("the max depth - is off at the least depth and + at the most, both on between", () => {
		const on = (limit) => {
			const a = analysisData();
			a.engine = { ...a.engine, limit };
			const b = mod.buttons(v({ analysis: a }));
			return ["engineShallower", "engineDeeper"].map((id) => b.find((x) => x.id === id).enabled);
		};
		assert.deepEqual(on(10), [false, true]);
		assert.deepEqual(on(20), [true, true]);
		assert.deepEqual(on(30), [true, false]);
	});
	test("draws the depth as the panel's own text, once", () => {
		const drawn = mod.plan(v()).texts.map((x) => x.text).join(" | ");
		assert.equal(drawn.match(/Depth/g).length, 1, drawn);
		assert.match(drawn, /\+0\.4 Depth 18 \|/);
	});
	test("speaks the step, the score and the depth", () => {
		assert.equal(mod.speak(v()), "Move 3, White. +0.4. Depth 18.");
	});
});

describe("explorer screen", () => {
	const mod = SCREEN.explorer;
	test("shows Look up, the two databases and a button per row", () => {
		assert.deepEqual(ids(mod, v()), ["explorerOpen", "explorerLichess", "explorerMasters", "explorerRow:0", "explorerRow:1"]);
		rectsOk(mod, v());
	});
	test("Look up and the picked database are marked on", () => {
		const on = Object.fromEntries(mod.buttons(v()).map((b) => [b.id, b.on]));
		assert.deepEqual([on.explorerOpen, on.explorerLichess, on.explorerMasters], [true, true, false]);
	});
	test("a row reads its move, its games and the three percents", () => {
		const b = mod.buttons(v());
		assert.equal(b.find((x) => x.id === "explorerRow:0").label, "e4  12.4K  52/30/18");
		assert.equal(b.find((x) => x.id === "explorerRow:1").label, "d4  900  50/30/20");
	});
	test("presses call the panel with the right id and value", () => {
		const { handlers, calls } = spy();
		for (const id of ["explorerOpen", "explorerMasters", "explorerRow:1"]) { mod.press(id, handlers, v()); }
		assert.deepEqual(calls, [["panel", "explorerOpen"], ["panel", "explorerMasters"], ["panel", "explorerRow", 1]]);
	});
	test("speaks the opening and the moves", () => {
		assert.equal(mod.speak(v()), "B20 Sicilian Defense. e4, d4.");
	});
});

describe("board windows", () => {
	test("puzzle, analysis and explorer are known windows, closed at the start and inside the desk", () => {
		for (const id of ["puzzle", "analysis", "explorer"]) {
			assert.ok(IDS.includes(id));
			assert.ok(NAMES[id]);
			const w = defaults().find((x) => x.id === id);
			assert.equal(w.open, false);
			assert.ok(w.x >= DESK.x && w.y >= DESK.y && w.x + w.w <= DESK.x + DESK.w && w.y + w.h <= DESK.y + DESK.h, id);
		}
	});
	test("available: puzzle only on the puzzle page, analysis and explorer only on the analysis page, the rest always", () => {
		for (const page of [undefined, "game", "puzzle", "analysis"]) {
			const d = page ? { page } : {};
			assert.equal(available("puzzle", d), page === "puzzle");
			assert.equal(available("analysis", d), page === "analysis");
			assert.equal(available("explorer", d), page === "analysis");
			assert.equal(available("session", d), true);
		}
		assert.equal(available("puzzle", null), false);
	});
});

describe("page window tab", () => {
	test("tab 5 is the page window's, clear of the maker's block, and only when asked for", () => {
		assert.equal(tabButtons().length, 4);
		const tabs = tabButtons("analysis");
		assert.deepEqual(tabs.map((b) => b.id), ["tab:session", "tab:log", "tab:mail", "tab:systems", "tab:analysis"]);
		const five = tabs[4];
		assert.ok(five.x + five.w <= FOOT.brand.x, "clear of the brand");
		assert.ok(textWidth(five.label) <= five.w - 10, "ANALYSIS fits whole");
	});
	test("key 5 opens the page window only when there is one", () => {
		assert.equal(keyAction("5", false), null);
		assert.deepEqual(keyAction("5", false, "puzzle"), { type: "tab", id: "puzzle" });
		assert.deepEqual(keyAction("1", false, "puzzle"), { type: "tab", id: "session" });
	});
	test("a game page has four tabs and ignores 5; a puzzle page has the Puzzle tab and 5 brings it", () => {
		const g = h.zoomed();
		assert.equal(g.view().tabs.length, 4);
		g.key("ArrowDown"); // OFF THE CONSOLE, WHERE 5 WOULD BE TYPED
		assert.equal(g.key("5"), false);
		const m = h.zoomed({}, h.base({ page: "puzzle", puzzle: puzzleData() }));
		assert.deepEqual(m.view().tabs.map((b) => b.id).pop(), "tab:puzzle");
		m.key("1");
		assert.equal(h.frontId(m), "session");
		m.key("ArrowDown");
		m.key("5");
		assert.equal(h.frontId(m), "puzzle");
	});
	test("the page window's tab is home when it is in front", () => {
		const m = h.zoomed({}, h.base({ page: "puzzle", puzzle: puzzleData() }));
		assert.equal(h.frontId(m), "puzzle");
		assert.equal(m.view().focus, "tab:puzzle");
	});
});

describe("page window opening", () => {
	test("the page window opens in front once, when its data first arrives", () => {
		const m = h.make({ term: h.kept() });
		m.update(h.base({ page: "analysis", analysis: null }));
		assert.ok(!m.view().wins.some((w) => w.id === "analysis"));
		m.update(h.base({ page: "analysis", analysis: analysisData() }));
		assert.equal(h.frontId(m), "analysis");
		m.enter(); m.arrived();
		h.press(m, "win:close");
		m.update(h.base({ page: "analysis", analysis: analysisData({ step: { label: "Move 4", first: true, back: true, forward: false, last: false } }) }));
		assert.ok(!m.view().wins.some((w) => w.id === "analysis"), "stays closed");
	});
	test("a window that is not on this page never shows, even when asked for", () => {
		const m = h.zoomed();
		m.handlers.screen("puzzle");
		m.handlers.screen("explorer");
		assert.ok(!m.view().wins.some((w) => ["puzzle", "analysis", "explorer"].includes(w.id)));
		const a = h.zoomed({}, h.base({ page: "analysis", analysis: analysisData() }));
		a.handlers.screen("puzzle");
		assert.ok(!a.view().wins.some((w) => w.id === "puzzle"));
		a.handlers.screen("explorer");
		assert.equal(h.frontId(a), "explorer");
	});
	test("a kept puzzle window in front stays hidden on a game page: no view, no front, no focus, no press", () => {
		const m = h.zoomed({ term: { wins: open(defaults(), "puzzle") } });
		const view = m.view();
		assert.ok(!view.wins.some((w) => w.id === "puzzle"));
		assert.equal(h.frontId(m), "session");
		assert.equal(view.focus, "console");
		const r = defaults().find((w) => w.id === "puzzle");
		m.pointer("press", r.x + r.w / 2, r.y + 6);
		assert.ok(!m.view().wins.some((w) => w.id === "puzzle"), "the press lands on what shows under it");
		assert.notEqual(h.frontId(m), "puzzle");
		assert.ok(!m.calls.some((c) => c[0] === "panel"));
	});
	test("asking for the puzzle window on a game page never stores it open", () => {
		const m = h.zoomed();
		m.handlers.screen("puzzle");
		assert.ok(m.terms.every((t) => !t.wins.find((w) => w.id === "puzzle").open));
	});
	test("a game page never opens a board window", () => {
		const m = h.zoomed({}, h.base({ puzzle: puzzleData() }));
		assert.ok(!m.view().wins.some((w) => w.id === "puzzle"));
	});
});

describe("board windows in Spanish", () => {
	const { makeI18n } = require("../../src/js/i18n/index.js");
	const { drawable } = require("../../src/js/gameplay/three/pixelFont.js");
	const words = { ...require("../../src/js/i18n/es/pages.json"), ...require("../../src/js/i18n/es/game.json") };
	const es = makeI18n({ lang: "es", words });
	const KEYS = ["PUZZLE", "ANALYSIS", "EXPLORER", "Puzzle", "Analysis", "Explorer", "Waiting for the puzzle.", "Waiting for the board.", "Accuracy {value}", "First", "Back",
		"Forward", "Last", "Look up", "Masters", "Opening explorer", "Max depth", "Depth {depth}", "Play against", "You play", "To load a FEN or PGN, switch to 2D.",
		"Seeing the move marks the box missed.", "Less depth", "More depth"];
	test("every board window text has Spanish the pixel font draws", () => {
		for (const k of KEYS) {
			const text = es.t(k);
			assert.notEqual(text, k, k);
			assert.deepEqual([...text.replace(/\{\w+\}/g, "").toUpperCase()].filter((c) => !drawable(c)), [], k);
		}
	});
	test("the Spanish tab and Look up labels fit whole", () => {
		assert.ok(textWidth(es.t("PUZZLE")) <= tabButtons("puzzle")[4].w - 10);
		assert.ok(textWidth(es.t("ANALYSIS")) <= tabButtons("analysis")[4].w - 10);
		const look = SCREEN.explorer.buttons(v({ box: { w: 231, h: 100 } }))[0];
		assert.ok(textWidth(es.t("Look up")) <= look.w - 24, "beside its on box");
	});
});

describe("board window presses through the monitor", () => {
	test("a press on a puzzle button reaches the game's panel handler", () => {
		const m = h.zoomed({}, h.base({ page: "puzzle", puzzle: puzzleData() }));
		h.press(m, "puzzleShow");
		assert.deepEqual(m.calls.pop(), ["panel", "puzzleShow"]);
	});
	test("a held Enter on the max depth - presses it once, not once per key repeat", () => {
		const m = h.zoomed({ handlers: ["panel"] }, h.base({ page: "analysis", analysis: analysisData() }));
		h.focusTo(m, "engineShallower");
		m.key("Enter");
		for (let i = 0; i < 11; i++) { m.key("Enter", true); }
		m.key(" ", true);
		assert.deepEqual(m.calls, [["panel", "engineShallower"]]);
	});
	test("a held Enter on the puzzle's Forfeit presses it once, so the repeat never confirms it", () => {
		const m = h.zoomed({ handlers: ["panel"] }, h.base({ page: "puzzle", puzzle: puzzleData() }));
		h.focusTo(m, "gauntletForfeit");
		m.key("Enter");
		m.key("Enter", true);
		m.key(" ", true);
		assert.deepEqual(m.calls, [["panel", "gauntletForfeit"]]);
	});
	test("with no panel handler from the game a press does nothing and does not throw", () => {
		const m = h.zoomed({ handlers: [] }, h.base({ page: "puzzle", puzzle: puzzleData() }));
		assert.doesNotThrow(() => h.press(m, "puzzleShow"));
	});
});
