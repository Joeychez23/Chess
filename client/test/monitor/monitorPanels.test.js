/*
 *  monitorPanels.test.js  --  chess frontend tests
 *	gameplay/monitor/panels.js on the real play.html markup: the page panels' state as the monitor reads it (panelData) for each page,
 *	the monitor's presses on the real controls (panelPress) & what watchPanels listens to. The markup is parsed into small stand-in
 *	elements; the page's own modules that fill it are not run, each test writes what they would. Run with npm run test:client
 *
 */

const { test, describe, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { readSrc } = require("../helpers/source.js");
const { parseTreeWithText } = require("../helpers/html.js");

/* ---------------------------------------------------------------- */
// The rig
/* ---------------------------------------------------------------- */

const game = {}; // THE STATE MODULE'S game, AS THE TESTS SET IT
const origLoad = Module._load;
Module._load = function (request, parent, ...rest) {
	if (request === "../state/index.js" && parent && /[\\/]monitor[\\/]panels\.js$/.test(parent.filename)) { return { game }; }
	return origLoad.call(this, request, parent, ...rest);
};
const { panelData, panelPress, watchPanels } = require("../../src/js/gameplay/monitor/panels.js");
Module._load = origLoad;
const h = require("../helpers/monitorHarness.js"); // THE PANEL FIXTURES THE SCREEN TESTS DRAW FROM: KEPT IN STEP WITH panelData HERE

let log = []; // WHAT THE CONTROLS HEARD: "click id", "change id", ...

/** A stand-in element: attributes as the markup has them, its own text, its children */
class El {
	constructor(tag, attrs = {}, text = "", children = []) {
		Object.assign(this, { tagName: tag.toUpperCase(), attrs: { ...attrs }, ownText: text, children: [], parentElement: null, style: {}, listeners: {} });
		children.forEach((child) => this.append(child));
		if (this.tagName === "SELECT") { this.selectedIndex = 0; }
		if (attrs.style) { for (const [, key, value] of attrs.style.matchAll(/([\w-]+):\s*([^;]+)/g)) { this.style[key] = value.trim(); } }
	}
	append(child) { child.parentElement = this; this.children.push(child); }
	get id() { return this.attrs.id || ""; }
	getAttribute(name) { return name in this.attrs ? this.attrs[name] : null; }
	setAttribute(name, value) { this.attrs[name] = String(value); }
	flag(name, on) { if (on) { this.attrs[name] = ""; } else { delete this.attrs[name]; } }
	get hidden() { return "hidden" in this.attrs; }
	set hidden(on) { this.flag("hidden", on); }
	get disabled() { return "disabled" in this.attrs; }
	set disabled(on) { this.flag("disabled", on); }
	get open() { return "open" in this.attrs; }
	set open(on) { this.flag("open", on); }
	get dataset() { return { sealed: this.attrs["data-sealed"] }; }
	get textContent() { return this.ownText + this.children.map((child) => child.textContent).join(""); }
	set textContent(text) { this.ownText = String(text); this.children = []; }
	get classList() { return { contains: (name) => (this.attrs.class || "").split(/\s+/).includes(name) }; }
	get options() { return this.children.filter((child) => child.tagName === "OPTION"); }
	get value() { return this.tagName === "SELECT" ? this.options[this.selectedIndex]?.attrs.value : this.attrs.value; }
	set value(value) { this.attrs.value = String(value); }
	get min() { return this.attrs.min; }
	get max() { return this.attrs.max; }
	all() { return this.children.flatMap((child) => [child, ...child.all()]); }
	matches(selector) { const [tag, cls] = selector.split("."); return (!tag || this.tagName === tag.toUpperCase()) && (!cls || this.classList.contains(cls)); }
	querySelectorAll(selector) { return this.all().filter((node) => node.matches(selector)); }
	querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
	click() { log.push(`click ${this.id || this.tagName.toLowerCase()}`); }
	dispatchEvent(e) { log.push(`${e.type} ${this.id}`); (this.listeners[e.type] || []).forEach((fn) => fn(e)); }
	addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
}

const make = (tag, attrs, text, children) => new El(tag, attrs, text, children);
const toEl = (node) => make(node.tag, node.attrs, node.text, node.children.map(toEl));

/** A fresh page: play.html's body as stand-ins, the document finding them by id */
function freshPage() {
	const root = toEl(parseTreeWithText(readSrc("js/pages/play/play.html")));
	globalThis.document = { getElementById: (id) => root.all().find((node) => node.id === id) || null };
	log = [];
	return (id) => globalThis.document.getElementById(id);
}

const option = (value, text) => make("option", { value }, text);
const fill = (select, options, at = 0) => { select.children = []; options.forEach((o) => select.append(o)); select.selectedIndex = at; };

let el;
beforeEach(() => {
	for (const key of Object.keys(game)) { delete game[key]; }
	el = freshPage();
});

/* ---------------------------------------------------------------- */
// Page
/* ---------------------------------------------------------------- */

describe("panelData's page", () => {
	test("a game page has no panels", () => {
		assert.deepEqual(panelData(), { page: "game", puzzle: null, analysis: null, replay: null });
	});
	test("/puzzles is the puzzle page (it is a free board too), /analysis the analysis page", () => {
		Object.assign(game, { freeBoard: true, puzzle: true });
		assert.equal(panelData().page, "puzzle");
		assert.equal(panelData().analysis, null);
		game.puzzle = false;
		assert.equal(panelData().page, "analysis");
		assert.equal(panelData().puzzle, null);
	});
	test("a page's panel still hidden (not started) gives null", () => {
		Object.assign(game, { freeBoard: true, puzzle: true });
		assert.equal(panelData().puzzle, null);
		game.puzzle = false;
		assert.equal(panelData().analysis, null);
	});
});

/* ---------------------------------------------------------------- */
// Puzzle
/* ---------------------------------------------------------------- */

/** The puzzle panel shown as unlimited mode shows it: Play's form with its lists filled */
function unlimitedPanel() {
	Object.assign(game, { freeBoard: true, puzzle: true });
	el("puzzlePanel").hidden = false;
	el("puzzleStatus").textContent = "Correct!";
	el("puzzleInfo").textContent = "Find the best move for White. Nothing here is recorded.";
	for (const id of ["puzzleShow", "puzzleNext", "puzzleMode", "puzzleForm"]) { el(id).hidden = false; }
	fill(el("puzzleRange"), [option("1200-1400", "1200 – 1400"), option("1400-1600", "1400 – 1600")], 1);
	fill(el("puzzleLength"), [option("10", "10"), option("20", "20")]);
	fill(el("puzzleTheme"), [option("", "Any theme"), option("fork", "Fork"), option("mate", "Mate & more")], 2);
}

describe("panelData's puzzle", () => {
	test("unlimited: the texts, the mode tab, every button in order with its shown and enabled, the lists' choices", () => {
		unlimitedPanel();
		el("puzzleNext").disabled = true;
		const { puzzle } = panelData();
		assert.equal(puzzle.mode, "unlimited");
		assert.equal(puzzle.tab, "unlimited");
		assert.deepEqual([puzzle.status, puzzle.info, puzzle.count, puzzle.line, puzzle.note, puzzle.showNote], ["Correct!", "Find the best move for White. Nothing here is recorded.", "", "", "", false]);
		assert.deepEqual(puzzle.boxes, []);
		assert.equal(puzzle.card, null);
		assert.deepEqual(puzzle.buttons.map((b) => b.id), h.PUZZLE_BUTTON_IDS);
		assert.deepEqual(Object.keys(puzzle).sort(), Object.keys(h.puzzlePanel()).sort(), "the screen tests' puzzle panel has panelData's fields");
		const by = Object.fromEntries(puzzle.buttons.map((b) => [b.id, b]));
		assert.deepEqual(by.puzzleShow, { id: "puzzleShow", label: "See the move", shown: true, enabled: true });
		assert.deepEqual(by.puzzleNext, { id: "puzzleNext", label: "Next puzzle", shown: true, enabled: false });
		assert.deepEqual(by.puzzleRetry, { id: "puzzleRetry", label: "Retry", shown: false, enabled: true });
		assert.deepEqual(by.puzzleSource, { id: "puzzleSource", label: "The game on Lichess", shown: false, enabled: true }, "a link's label is its text");
		assert.equal(by.puzzleStart.shown, true, "inside the shown form");
		assert.equal(by.gauntletSave.shown, false, "inside the hidden card");
		assert.deepEqual(puzzle.fields, [
			{ id: "puzzleRange", label: "Difficulty", shown: true, text: "1400 - 1600" },
			{ id: "puzzleLength", label: "Length", shown: true, text: "10" },
			{ id: "puzzleTheme", label: "Theme", shown: true, text: "Mate + more" },
		]);
	});
	test("gauntlet: the head's count and line, the boxes with their state and the current one, the note under See the move", () => {
		unlimitedPanel();
		for (const id of ["gauntletHead", "gauntletBoxes", "gauntletShowNote"]) { el(id).hidden = false; }
		el("puzzleForm").hidden = true;
		el("modeGauntlet").setAttribute("aria-selected", "true");
		el("modeUnlimited").setAttribute("aria-selected", "false");
		el("gauntletCount").textContent = "Box 3 of 10";
		el("gauntletLine").textContent = "Forks · 1400–1600";
		el("gauntletNote").textContent = "Saved.";
		["gauntletBox solved", "gauntletBox missed", "gauntletBox"].forEach((cls, i) => el("gauntletBoxes").append(make("li", { class: cls, ...(i === 2 && { "aria-current": "step" }) }, i === 2 ? "3" : "")));
		el("gauntletBoxes").append(make("li", { class: "gauntletBox forfeited" }));
		const { puzzle } = panelData();
		assert.equal(puzzle.mode, "gauntlet");
		assert.equal(puzzle.tab, "gauntlet");
		assert.deepEqual([puzzle.count, puzzle.line, puzzle.note, puzzle.showNote], ["Box 3 of 10", "Forks 1400-1600", "Saved.", true]);
		assert.deepEqual(puzzle.boxes, [{ state: "solved", current: false }, { state: "missed", current: false }, { state: null, current: true }, { state: "forfeited", current: false }]);
		assert.deepEqual(puzzle.fields.map((f) => f.shown), [false, false, false]);
	});
	test("boxes in a hidden list are none", () => {
		unlimitedPanel();
		el("gauntletBoxes").append(make("li", { class: "gauntletBox solved" }));
		assert.deepEqual(panelData().puzzle.boxes, []);
	});
	test("the finished card: its name, boxes, accuracy, length, date and the keep line", () => {
		unlimitedPanel();
		el("gauntletCard").hidden = false;
		el("gauntletHead").hidden = false; // THE CARD WINS
		const result = el("gauntletResult");
		result.append(make("h3", { class: "name" }, "Forks · 1400–1600"));
		result.append(make("ol", { class: "gauntletBoxes" }, "", [make("li", { class: "gauntletBox solved" }), make("li", { class: "gauntletBox missed" })]));
		result.append(make("div", { class: "foot" }, "", [
			make("p", { class: "acc" }, "87%", [make("small", {}, "Accuracy")]),
			make("p", { class: "length" }, "10 puzzles", [make("br"), make("time", { datetime: "2026-12-06" }, "6 Dec 2026")]),
		]));
		const { puzzle } = panelData();
		assert.equal(puzzle.mode, "card");
		assert.deepEqual(puzzle.card, {
			name: "Forks 1400-1600", boxes: [{ state: "solved", current: false }, { state: "missed", current: false }],
			accuracy: "87%", length: "10 puzzles", date: "6 Dec 2026", keep: "Kept for 21 days. Save it to keep it for good.",
		});
		el("gauntletKeep").hidden = true;
		assert.equal(panelData().puzzle.card.keep, "", "saved: the keep line is gone");
	});
	test("the same panel reads the same data twice (nothing changes per frame)", () => {
		unlimitedPanel();
		assert.equal(JSON.stringify(panelData()), JSON.stringify(panelData()));
	});
});

/* ---------------------------------------------------------------- */
// Analysis
/* ---------------------------------------------------------------- */

/** The analysis panel as the page leaves it: the steps bar, the engine with two lines, the bot off, the explorer closed */
function analysisPanel() {
	Object.assign(game, { freeBoard: true });
	for (const id of ["analysisPanel", "replayBar", "explorerBox"]) { el(id).hidden = false; }
	el("replayMove").textContent = "12... Nxe4";
	el("replayFirst").disabled = true;
	el("replayBack").disabled = true;
	el("engineScore").textContent = "+0.31";
	el("engineDepth").textContent = "Depth 14";
	el("engineLimit").value = "18";
	const lines = el("engineLines").querySelectorAll(".engineLine");
	[["+0.31", "1. e4 e5 2. Nf3"], ["+0.20", "1. d4 d5"]].forEach(([score, moves], i) => {
		lines[i].hidden = false;
		lines[i].querySelector(".lineScore").textContent = score;
		lines[i].querySelector(".lineMoves").textContent = moves;
	});
	el("engineLines").setAttribute("data-sealed", "");
	fill(el("analysisBotSelect"), [option("", "Off"), option("3", "Ana · 1500 Elo"), option("5", "Bo · 1900 Elo")]);
}

/** One explorer row as explorer/index.js draws it: the move (a button when playable), the games & the bar */
function explorerRow(san, games, [white, draws, black], playable = true) {
	return make("li", {}, "", [
		make(playable ? "button" : "span", { class: "explorerMove" }, san),
		make("span", { class: "explorerGames" }, games, [make("span", { class: "srOnly" }, " games")]),
		make("span", { class: "explorerBar" }, "", [["white", white], ["draws", draws], ["black", black]].map(([cls, n]) => make("span", { class: cls, style: `width: ${n}%` })))
	]);
}

describe("panelData's analysis", () => {
	test("the step, the engine with its shown lines, no bot, the explorer closed with nothing asked", () => {
		analysisPanel();
		assert.deepEqual(Object.keys(panelData().analysis).sort(), Object.keys(h.analysisPanel()).sort(), "the screen tests' analysis panel has panelData's fields");
		assert.deepEqual(panelData().analysis, {
			step: { label: "12... Nxe4", first: false, back: false, forward: true, last: true },
			engine: { score: "+0.31", depth: "Depth 14", toggle: "Stop", smaller: null, limit: 18, min: 10, max: 30, lines: [{ score: "+0.31", moves: "1. e4 e5 2. Nf3" }, { score: "+0.20", moves: "1. d4 d5" }], sealed: null },
			bot: null,
			explorer: { open: false, db: "lichess", opening: "", status: "", rows: [] },
		});
	});
	test("a new search's blank moment keeps the last lines, so the monitor window doesn't jump; a stopped engine's blank is shown", () => {
		analysisPanel();
		const before = panelData().analysis.engine;
		el("engineScore").textContent = "";
		el("engineDepth").textContent = "";
		el("engineLimit").value = "17";
		for (const line of el("engineLines").querySelectorAll(".engineLine")) { line.hidden = true; }
		el("engineLines").setAttribute("class", "thinking");
		assert.deepEqual(panelData().analysis.engine, { ...before, limit: 17 });
		el("engineLines").setAttribute("class", "");
		el("engineToggle").textContent = "Go";
		assert.deepEqual(panelData().analysis.engine, { score: "", depth: "", toggle: "Go", smaller: null, limit: 17, min: 10, max: 30, lines: [], sealed: null });
	});
	test("a hidden toggle is null and the lines' seal is said", () => {
		analysisPanel();
		el("engineToggle").hidden = true;
		el("engineLines").setAttribute("data-sealed", "Lines are hidden while Ana moves.");
		const { engine } = panelData().analysis;
		assert.equal(engine.toggle, null);
		assert.equal(engine.sealed, "Lines are hidden while Ana moves.");
	});
	test("the bot: its level, the side only while its field shows, the note and the button only while it shows", () => {
		analysisPanel();
		el("analysisBot").hidden = false;
		assert.deepEqual(panelData().analysis.bot, { level: "Off", side: null, note: "", act: null });
		el("analysisBotSelect").selectedIndex = 1;
		el("analysisSideField").hidden = false;
		el("analysisSideSelect").selectedIndex = 1;
		el("analysisBotNote").textContent = "Ana is thinking…";
		el("analysisBotMove").hidden = false;
		el("analysisBotMove").textContent = "Move now";
		assert.deepEqual(panelData().analysis.bot, { level: "Ana 1500 Elo", side: "Black", note: "Ana is thinking...", act: "Move now" });
	});
	test("the explorer open: its database, the opening, the status and each row's move, games and whole percents", () => {
		analysisPanel();
		el("explorerBox").open = true;
		el("explorerLichess").setAttribute("aria-pressed", "false");
		el("explorerMasters").setAttribute("aria-pressed", "true");
		el("explorerOpening").hidden = false;
		el("explorerOpening").textContent = "B90 Sicilian Defense: Najdorf Variation";
		el("explorerRows").append(explorerRow("e4", "12.4K", [45, 33, 22]));
		el("explorerRows").append(explorerRow("d4", "958", [40, 30, 30], false));
		assert.deepEqual(panelData().analysis.explorer, {
			open: true, db: "masters", opening: "B90 Sicilian Defense: Najdorf Variation", status: "",
			rows: [{ san: "e4", games: "12.4K", white: 45, draws: 33, black: 22, play: true }, { san: "d4", games: "958", white: 40, draws: 30, black: 30, play: false }],
		});
		el("explorerOpening").hidden = true;
		el("explorerStatus").textContent = "Loading…";
		assert.deepEqual([panelData().analysis.explorer.opening, panelData().analysis.explorer.status], ["", "Loading..."]);
	});
});

/* ---------------------------------------------------------------- */
// Replay
/* ---------------------------------------------------------------- */

describe("panelData on a replay", () => {
	/** A replay as startReplay leaves it: the step bar & the explorer shown, the analysis panel hidden */
	function replayPage() {
		for (const id of ["replayBar", "explorerBox"]) { el(id).hidden = false; }
		el("replayMove").textContent = "2. Nf3";
		el("replayLast").disabled = true;
		el("explorerBox").open = true;
	}
	test("its steps and explorer, on a page that is still a game's; the game's own move without its hidden words", () => {
		replayPage();
		const played = explorerRow("e4", "12.4K", [45, 33, 22]);
		played.querySelector(".explorerMove").append(make("span", { class: "srOnly" }, ", played in the game"));
		el("explorerRows").append(played);
		el("explorerRows").append(explorerRow("d4", "958", [40, 30, 30], false));
		const { page, analysis, replay } = panelData();
		assert.deepEqual([page, analysis], ["game", null]);
		assert.deepEqual(replay, {
			step: { label: "2. Nf3", first: true, back: true, forward: true, last: false },
			explorer: { open: true, db: "lichess", opening: "", status: "", rows: [
				{ san: "e4", games: "12.4K", white: 45, draws: 33, black: 22, play: true }, { san: "d4", games: "958", white: 40, draws: 30, black: 30, play: false }] },
		});
	});
	test("no explorer on the page (a Chess Cards replay, a watched game): none", () => {
		replayPage();
		el("explorerBox").hidden = true;
		assert.equal(panelData().replay, null);
	});
	test("the analysis board & the puzzles are no replay", () => {
		analysisPanel();
		assert.equal(panelData().replay, null);
	});
});

/* ---------------------------------------------------------------- */
// Presses
/* ---------------------------------------------------------------- */

describe("panelPress", () => {
	test("each puzzle button is clicked while shown and enabled", () => {
		unlimitedPanel();
		for (const id of ["puzzleShow", "puzzleNext", "modeGauntlet", "modeUnlimited", "puzzleStart"]) { panelPress(id); }
		assert.deepEqual(log, ["click puzzleShow", "click puzzleNext", "click modeGauntlet", "click modeUnlimited", "click puzzleStart"]);
	});
	test("a hidden button, one in a hidden part, a disabled one or an unknown id does nothing", () => {
		unlimitedPanel();
		el("puzzleShow").disabled = true;
		for (const id of ["puzzleShow", "puzzleRetry", "gauntletSave", "gauntletResume", "nope", "puzzlePanel", "optRestart", "toString", "constructor"]) { assert.equal(panelPress(id), undefined); }
		assert.deepEqual(log, []);
	});
	test("a press on a puzzle list picks the next choice, wraps from the last to the first and says it changed", () => {
		unlimitedPanel();
		panelPress("puzzleRange");
		assert.equal(el("puzzleRange").selectedIndex, 0, "the last wraps to the first");
		panelPress("puzzleTheme");
		assert.equal(el("puzzleTheme").selectedIndex, 0);
		panelPress("puzzleLength");
		assert.equal(el("puzzleLength").selectedIndex, 1);
		assert.deepEqual(log, ["change puzzleRange", "change puzzleTheme", "change puzzleLength"]);
	});
	test("a list in a hidden form is left as it is", () => {
		unlimitedPanel();
		el("puzzleForm").hidden = true;
		panelPress("puzzleLength");
		assert.equal(el("puzzleLength").selectedIndex, 0);
		assert.deepEqual(log, []);
	});
	test("the steps, the engine's toggle, the smaller engine and the bot's button are clicked; a disabled step is not", () => {
		analysisPanel();
		el("analysisBot").hidden = false;
		el("analysisBotMove").hidden = false;
		el("engineSmaller").hidden = false;
		assert.equal(panelData().analysis.engine.smaller, "Use a weaker 2 MB engine");
		for (const id of ["replayFirst", "replayBack", "replayForward", "replayLast", "engineToggle", "engineSmaller", "analysisBotMove"]) { panelPress(id); }
		assert.deepEqual(log, ["click replayForward", "click replayLast", "click engineToggle", "click engineSmaller", "click analysisBotMove"]);
	});
	test("deeper and shallower move the depth one step inside its bounds and say it changed", () => {
		analysisPanel();
		panelPress("engineDeeper");
		assert.equal(el("engineLimit").value, "19");
		assert.deepEqual(log, ["input engineLimit", "change engineLimit"]);
		el("engineLimit").value = "30";
		log = [];
		panelPress("engineDeeper");
		assert.equal(el("engineLimit").value, "30");
		el("engineLimit").value = "10";
		panelPress("engineShallower");
		assert.equal(el("engineLimit").value, "10");
		assert.deepEqual(log, [], "past the bounds: nothing");
		el("engineLimit").value = "11";
		panelPress("engineShallower");
		assert.equal(el("engineLimit").value, "10");
	});
	test("an engine line is the nth shown line; one past them, or an index that is no number, does nothing", () => {
		analysisPanel();
		panelPress("engineLine", 1);
		panelPress("engineLine", 2);
		assert.doesNotThrow(() => panelPress("engineLine", "toString"));
		assert.deepEqual(log, ["click button"]);
	});
	test("the bot's lists cycle like the puzzle's; the side only while its field shows", () => {
		analysisPanel();
		el("analysisBot").hidden = false;
		panelPress("analysisBotSelect");
		assert.equal(el("analysisBotSelect").selectedIndex, 1);
		panelPress("analysisSideSelect");
		el("analysisSideField").hidden = false;
		panelPress("analysisSideSelect");
		assert.equal(el("analysisSideSelect").selectedIndex, 1);
		assert.deepEqual(log, ["change analysisBotSelect", "change analysisSideSelect"]);
	});
	test("explorerOpen opens and closes the box and says so; the databases are clicked", () => {
		analysisPanel();
		panelPress("explorerOpen");
		assert.equal(el("explorerBox").open, true);
		panelPress("explorerOpen");
		assert.equal(el("explorerBox").open, false);
		panelPress("explorerMasters");
		panelPress("explorerLichess");
		assert.deepEqual(log, ["toggle explorerBox", "toggle explorerBox", "click explorerMasters", "click explorerLichess"]);
	});
	test("an explorer row's move is clicked by its row; a row past the list does nothing", () => {
		analysisPanel();
		el("explorerRows").append(explorerRow("e4", "1", [100, 0, 0]));
		panelPress("explorerRow", 0);
		panelPress("explorerRow", 3);
		panelPress("explorerRow", "length");
		assert.deepEqual(log, ["click button"]);
	});
	test("the explorer box hidden (a page without it): nothing in it is pressed", () => {
		analysisPanel();
		el("explorerBox").hidden = true;
		el("explorerRows").append(explorerRow("e4", "1", [100, 0, 0]));
		for (const id of ["explorerOpen", "explorerMasters"]) { panelPress(id); }
		panelPress("explorerRow", 0);
		assert.deepEqual(log, []);
		assert.equal(el("explorerBox").open, false);
	});
});

/* ---------------------------------------------------------------- */
// Watching
/* ---------------------------------------------------------------- */

describe("watchPanels", () => {
	test("one observer over the four panels' trees and their attributes, and their change, input and toggle events", () => {
		const watched = [];
		let fire = null;
		globalThis.MutationObserver = class { constructor(fn) { fire = fn; } observe(node, options) { watched.push([node.id, options]); } };
		let heard = 0;
		watchPanels(() => { heard++; });
		assert.deepEqual(watched.map(([id]) => id), ["puzzlePanel", "analysisPanel", "explorerBox", "replayBar"]);
		for (const [, options] of watched) {
			assert.deepEqual(options, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "aria-pressed", "aria-selected", "open", "data-sealed"] });
		}
		fire([]);
		for (const id of ["puzzlePanel", "analysisPanel", "explorerBox", "replayBar"]) {
			for (const type of ["change", "input", "toggle"]) { el(id).dispatchEvent({ type }); }
		}
		assert.equal(heard, 13);
		delete globalThis.MutationObserver;
	});
});
