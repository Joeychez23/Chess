/*
 *  terminal-screens-boards.test.js  --  chess frontend tests
 *	The terminal's board windows: Puzzle, Analysis & Explorer (their buttons, presses & speech), which windows a page has (available),
 *	the page window's footer tab & key 5, & the page window opening once per load.
 *	Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { testTheme, fakeCtx, whole, overlaps } = require("../helpers/monitorCanvas.js");
const { FOOT } = require("../../src/js/gameplay/three/monitor/kit.js");
const { textWidth } = require("../../src/js/gameplay/three/pixelFont.js");
const { tabButtons, keyAction, describe: describeButton } = require("../../src/js/gameplay/three/monitor/controls.js");
const { available } = require("../../src/js/gameplay/three/monitor/monitor.js");
const { defaults, open } = require("../../src/js/gameplay/three/monitor/windows.js");
const { SCREEN } = require("../../src/js/gameplay/three/monitor/screens/index.js");
const h = require("../helpers/monitorHarness.js");

const T = testTheme();
const spy = () => { const calls = []; const handlers = new Proxy({}, { get: (_, name) => (...args) => { calls.push([name, ...args]); } }); return { handlers, calls }; };
const v = (over = {}) => ({ T, ui: {}, focus: null, hover: null, reduce: false, page: "puzzle", puzzle: h.puzzlePanel(), analysis: h.analysisPanel(), ...over });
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
		const p = h.puzzlePanel();
		p.buttons.find((b) => b.id === "puzzleShow").enabled = false;
		const b = mod.buttons(v({ puzzle: p }));
		assert.equal(b.find((x) => x.id === "puzzleRange").label, "Difficulty: 1400-1600");
		assert.equal(b.find((x) => x.id === "puzzleShow").enabled, false);
	});
	test("the result card shows Save, Feature and New gauntlet", () => {
		const p = h.puzzlePanel({ mode: "card", boxes: [], count: "", showNote: false, card: { name: "Forks 1400", boxes: [{ state: "solved", current: false }, { state: "forfeited", current: false }], accuracy: "90%", length: "10 puzzles", date: "6 Dec 2026", keep: "Kept for 21 days." } });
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
		assert.deepEqual(calls, [["panel", "puzzleShow"], ["panel", "puzzleTheme"]]);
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
		const a = h.analysisPanel({ bot: null });
		a.engine = { ...a.engine, toggle: null, lines: [], sealed: "Lines are hidden while Bot moves." };
		assert.deepEqual(ids(mod, v({ analysis: a })), ["replayFirst", "replayBack", "replayForward", "replayLast", "engineShallower", "engineDeeper", "explorer"]);
		rectsOk(mod, v({ analysis: a }));
	});
	test("the smaller engine has a button only while it is offered", () => {
		const a = h.analysisPanel({ bot: null });
		a.engine = { ...a.engine, score: "Loading engine... 42%", depth: "", lines: [], smaller: "Use a weaker 2 MB engine" };
		assert.ok(ids(mod, v({ analysis: a })).includes("engineSmaller"));
		rectsOk(mod, v({ analysis: a }));
		const { handlers, calls } = spy();
		mod.press("engineSmaller", handlers, v({ analysis: a }));
		assert.deepEqual(calls, [["panel", "engineSmaller"]]);
	});
	test("a hidden side field leaves only Play against", () => {
		const a = h.analysisPanel();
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
		assert.deepEqual(calls, [["panel", "replayBack"], ["panel", "engineDeeper"], ["panel", "engineShallower"], ["panel", "engineLine", 1], ["panel", "analysisBotSelect"],
			["panel", "analysisSideSelect"], ["panel", "analysisBotMove"], ["screen", "explorer"]]);
	});
	test("the screen reader names the max depth - and + buttons", () => {
		const b = mod.buttons(v());
		assert.equal(describeButton(b.find((x) => x.id === "engineShallower"), b), "Less depth, button, 6 of 13");
		assert.equal(describeButton(b.find((x) => x.id === "engineDeeper"), b), "More depth, button, 7 of 13");
	});
	test("the max depth - is off at the least depth and + at the most, both on between", () => {
		const on = (limit) => {
			const a = h.analysisPanel();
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
	test("on a replay the steps come first, the game's own move is the one button & says so, the others are text", () => {
		const r = v({ page: "game", analysis: null, replay: h.replayPanel() });
		assert.deepEqual(ids(mod, r), ["replayFirst", "replayBack", "replayForward", "replayLast", "explorerOpen", "explorerLichess", "explorerMasters", "explorerRow:1"]);
		const b = mod.buttons(r);
		assert.deepEqual(b.slice(0, 4).map((x) => x.enabled), [false, false, true, true]);
		assert.equal(b.at(-1).label, "d4  900  50/30/20  played");
		assert.ok(mod.plan(r).texts.some((x) => x.text === "e4 12.4K 52/30/18"));
		assert.ok(mod.plan(r).texts.some((x) => x.text === "Start"));
		rectsOk(mod, r);
		const { handlers, calls } = spy();
		for (const id of ["replayForward", "explorerRow:1"]) { mod.press(id, handlers, r); }
		assert.deepEqual(calls, [["panel", "replayForward"], ["panel", "explorerRow", 1]]);
		assert.equal(mod.speak(r), "Start. B20 Sicilian Defense. e4, d4.");
	});
	test("speaks the opening and the moves", () => {
		assert.equal(mod.speak(v()), "B20 Sicilian Defense. e4, d4.");
	});
});

describe("board windows", () => {
	test("available: puzzle only on the puzzle page, analysis and explorer only on the analysis page, the rest always", () => {
		for (const page of [undefined, "game", "puzzle", "analysis"]) {
			const d = page ? { page } : {};
			assert.equal(available("puzzle", d), page === "puzzle");
			assert.equal(available("analysis", d), page === "analysis");
			assert.equal(available("explorer", d), page === "analysis");
			assert.equal(available("session", d), true);
		}
		assert.equal(available("puzzle", null), false);
		assert.equal(available("explorer", { page: "game", replay: h.replayPanel() }), true, "a replay has Explorer");
		assert.equal(available("analysis", { page: "game", replay: h.replayPanel() }), false);
		assert.equal(available("explorer", { page: "game", replay: null }), false);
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
		const m = h.zoomed({}, h.onPage("puzzle"));
		assert.deepEqual(m.view().tabs.map((b) => b.id).pop(), "tab:puzzle");
		m.key("1");
		assert.equal(h.frontId(m), "session");
		m.key("ArrowDown");
		m.key("5");
		assert.equal(h.frontId(m), "puzzle");
	});
	test("a replay's tab 5 is Explorer: it never opens by itself, 5 brings it & a step from it keeps the focus", () => {
		const m = h.zoomed({}, h.base({ page: "game", replay: h.replayPanel() }));
		assert.equal(h.frontId(m), "session");
		assert.equal(m.view().tabs.at(-1).id, "tab:explorer");
		m.key("ArrowDown");
		m.key("5");
		assert.equal(h.frontId(m), "explorer");
		h.press(m, "replayForward");
		assert.deepEqual(m.calls.filter((c) => c[0] === "panel"), [["panel", "replayForward"]]);
		m.update(h.base({ page: "game", replay: { ...h.replayPanel(), explorer: { ...h.replayPanel().explorer, status: "Loading...", rows: [] } } }));
		assert.equal(m.view().focus, "replayForward");
	});
	test("typing explorer brings the window on a replay & on the analysis board, not in a game", () => {
		for (const [d, front] of [[h.base({ page: "game", replay: h.replayPanel() }), "explorer"], [h.onPage("analysis"), "explorer"], [h.base(), "session"]]) {
			const m = h.zoomed({}, d);
			if (h.frontId(m) !== "session") { h.press(m, "tab:session"); }
			h.focusTo(m, "console");
			h.type(m, "explorer");
			m.key("Enter");
			assert.equal(h.frontId(m), front);
		}
	});
	test("the page window's tab is home when it is in front", () => {
		const m = h.zoomed({}, h.onPage("puzzle"));
		assert.equal(h.frontId(m), "puzzle");
		assert.equal(m.view().focus, "tab:puzzle");
	});
});

describe("page window opening", () => {
	test("the page window opens in front once, when its data first arrives", () => {
		const m = h.make({ term: h.kept() });
		m.update(h.onPage("analysis", { analysis: null }));
		assert.ok(!m.view().wins.some((w) => w.id === "analysis"));
		m.update(h.onPage("analysis"));
		assert.equal(h.frontId(m), "analysis");
		m.enter(); m.arrived();
		h.press(m, "win:close");
		m.update(h.onPage("analysis", { analysis: h.analysisPanel({ step: { label: "Move 4", first: true, back: true, forward: false, last: false } }) }));
		assert.ok(!m.view().wins.some((w) => w.id === "analysis"), "stays closed");
	});
	test("a window that is not on this page never shows, even when asked for", () => {
		const m = h.zoomed();
		m.handlers.screen("puzzle");
		m.handlers.screen("explorer");
		assert.ok(!m.view().wins.some((w) => ["puzzle", "analysis", "explorer"].includes(w.id)));
		const a = h.zoomed({}, h.onPage("analysis"));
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
		const m = h.zoomed({}, h.base({ puzzle: h.puzzlePanel() }));
		assert.ok(!m.view().wins.some((w) => w.id === "puzzle"));
	});
});

describe("board window presses through the monitor", () => {
	test("a press on a puzzle button reaches the game's panel handler", () => {
		const m = h.zoomed({}, h.onPage("puzzle"));
		h.press(m, "puzzleShow");
		assert.deepEqual(m.calls.pop(), ["panel", "puzzleShow"]);
	});
	test("a held Enter on the max depth - presses it once, not once per key repeat", () => {
		const m = h.zoomed({ handlers: ["panel"] }, h.onPage("analysis"));
		h.focusTo(m, "engineShallower");
		m.key("Enter");
		for (let i = 0; i < 11; i++) { m.key("Enter", true); }
		m.key(" ", true);
		assert.deepEqual(m.calls, [["panel", "engineShallower"]]);
	});
	test("a held Enter on the puzzle's Forfeit presses it once, so the repeat never confirms it", () => {
		const m = h.zoomed({ handlers: ["panel"] }, h.onPage("puzzle"));
		h.focusTo(m, "gauntletForfeit");
		m.key("Enter");
		m.key("Enter", true);
		m.key(" ", true);
		assert.deepEqual(m.calls, [["panel", "gauntletForfeit"]]);
	});
	test("with no panel handler from the game a press does nothing and does not throw", () => {
		const m = h.zoomed({ handlers: [] }, h.onPage("puzzle"));
		assert.doesNotThrow(() => h.press(m, "puzzleShow"));
	});
});
