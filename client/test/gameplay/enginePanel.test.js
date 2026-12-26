/*
 *  enginePanel.test.js  --  chess frontend tests
 *	The analysis board's engine panel (gameplay/freeboard/enginePanel.js on stubs): each position goes to the engine, its answer fills
 *	the score, depth, bar, arrow & lines, Stop / Go & a hidden tab stop it, a finished position or a failed engine says so
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createEnginePanel, lineStep, panelView } = require("../../src/js/gameplay/freeboard/enginePanel.js");
const { newLine, lineFromMoves, playMove } = require("../../src/js/gameplay/freeboard/line.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const focused = { at: null }; // THE STUB DOCUMENT'S activeElement

/** A stub element: text, hidden, disabled, attributes, click listeners & children by selector */
function element(children = {}) {
	const listeners = [];
	let hidden = false;
	return {
		get hidden() { return hidden; },
		set hidden(on) { hidden = on; if (on && focused.at === this) { focused.at = null; } }, // AS IN CHROME: THE FOCUS IS GONE AT ONCE
		textContent: "", disabled: false, style: {}, dataset: {},
		classList: { names: new Set(), toggle(name, on) { if (on) { this.names.add(name); } else { this.names.delete(name); } }, contains(name) { return this.names.has(name); } },
		querySelector: (selector) => children[selector] || null,
		addEventListener(type, fn) { listeners.push([type, fn]); },
		fire(type) { listeners.filter(([on]) => on == type).forEach(([, fn]) => fn({ preventDefault() { } })); },
		click() { this.fire("click"); },
		matches: () => true, // :focus-visible: THE KEYBOARD'S FOCUS
		focus() { focused.at = this; },
	};
}

/** A panel on a fake engine that records analyze / stop & lets the test send its updates; sealed.name is the bot to move (null: the player's turn) */
function panel(line = newLine(), sealed = { name: null }) {
	const calls = { analyze: [], limits: [], stop: 0, smaller: 0, played: [], eval: [], scores: [], barHidden: 0, peeks: [] };
	let onUpdate = null;
	let loading = null; // THE LAST "loading" UPDATE WHILE THE ENGINE LOADS: IT SAYS IT AGAIN FOR EACH POSITION ASKED ABOUT
	const handlers = [];
	const visibility = [];
	const doc = { hidden: false, get activeElement() { return focused.at; }, addEventListener(type, fn) { if (type == "visibilitychange") { visibility.push(fn); } } };
	const game = { engineArrow: ["a2", "a3"], refresh: false };
	const lineButton = () => element({ ".lineScore": element(), ".lineMoves": element() });
	const els = {
		score: element(), depth: element(), limit: Object.assign(element(), { value: "20" }), toggle: element(), smaller: element(),
		meter: element({ i: element() }), lines: [lineButton(), lineButton(), lineButton()], linesBox: element(), back: element(),
	};
	let current = line;
	const { refresh } = createEnginePanel({
		makeEngine(options) {
			onUpdate = options.onUpdate;
			return {
				analyze(fen, max) { calls.analyze.push(fen); calls.limits.push(max); if (loading) { onUpdate({ ...loading, fen }); } },
				stop() { calls.stop++; },
				useSmaller() { calls.smaller++; },
			};
		},
		currentLine: () => current,
		onLineChange(handler) { handlers.push(handler); },
		playLineMove(move) { calls.played.push(move); return true; },
		showLocalEval(chance) { calls.eval.push(chance); },
		showScores(chances) { calls.scores.push(chances.map((chance) => chance === null ? null : Math.round(chance))); },
		hideBar() { calls.barHidden++; },
		onPeek(text) { calls.peeks.push(text); },
		sealedBy: () => sealed.name,
		game, els, doc, t: (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => vars[name]),
	});
	const change = (next) => { current = next; handlers.forEach((fn) => fn(next)); };
	const send = (update) => { loading = update.status == "loading" ? update : null; onUpdate({ max: 20, ...update }); }; // THE ENGINE'S DEFAULT LIMIT UNLESS THE TEST GIVES ONE
	const setHidden = (hidden) => { doc.hidden = hidden; visibility.forEach((fn) => fn()); };
	const setLine = (next) => { current = next; }; // THE LINE CHANGED, ITS HANDLERS NOT TOLD YET
	return { calls, game, els, change, line: setLine, send, setHidden, refresh, sealed, fen: () => current.positions[current.index].fen };
}

const THREE = [
	{ score: { cp: 34 }, pv: ["e2e4", "e7e5", "g1f3"] },
	{ score: { cp: 20 }, pv: ["d2d4", "d7d5"] },
	{ score: { cp: 0 }, pv: ["g1f3"] },
];
const tr = (text, vars) => text.replace(/\{(\w+)\}/g, (all, name) => vars[name]);
const D4 = [{ score: { cp: 34 }, pv: ["d2d4", "e7e5", "d4e5"] }];

test("a new position is sent to the engine and the old arrow goes", () => {
	const { calls, game, change } = panel();
	assert.deepEqual(calls.analyze, [START]);
	game.engineArrow = ["e2", "e4"];
	const next = playMove(newLine(), { from: "e2", to: "e4" });
	change(next);
	assert.equal(game.engineArrow, null);
	assert.equal(calls.analyze.at(-1), next.positions[1].fen);
});

test("an answer for the board's position fills the score, depth, bar, arrow and three lines", () => {
	const { calls, game, els, send } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	assert.equal(els.score.textContent, "+0.34");
	assert.equal(els.depth.textContent, "Depth 18");
	assert.deepEqual(calls.eval.at(-1), 53);
	assert.deepEqual(game.engineArrow, ["e2", "e4"]);
	assert.equal(game.refresh, true);
	assert.deepEqual(els.lines.map((b) => b.querySelector(".lineScore").textContent), ["+0.34", "+0.20", "0.00"]);
	assert.deepEqual(els.lines.map((b) => b.querySelector(".lineMoves").textContent), ["e4 e5 Nf3", "d4 d5", "Nf3"]);
	assert.deepEqual(els.lines.map((b) => b.hidden), [false, false, false]);
	assert.equal(els.toggle.textContent, "Stop");
});

test("the arrow follows the line under the pointer or the keyboard's focus, and goes back to the best move", () => {
	const { game, els, send } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	for (const [on, off] of [["pointerenter", "pointerleave"], ["focus", "blur"]]) {
		els.lines[1].fire(on);
		assert.deepEqual(game.engineArrow, ["d2", "d4"], on);
		send({ status: "thinking", fen: START, depth: 19, lines: THREE });
		assert.deepEqual(game.engineArrow, ["d2", "d4"], "a deeper answer leaves it there");
		els.lines[1].fire(off);
		assert.deepEqual(game.engineArrow, ["e2", "e4"], off);
	}
	els.lines[2].matches = () => false; // A PRESS'S FOCUS
	els.lines[2].fire("focus");
	assert.deepEqual(game.engineArrow, ["e2", "e4"]);
});

test("a line pointed at that has no move yet leaves the arrow on the best one, and a new position has none", () => {
	const { game, els, send, change } = panel();
	send({ status: "thinking", fen: START, depth: 1, lines: THREE.slice(0, 1) });
	els.lines[2].fire("pointerenter");
	assert.deepEqual(game.engineArrow, ["e2", "e4"]);
	change(playMove(newLine(), { from: "g1", to: "f3" }));
	els.lines[2].fire("pointerleave"); // ITS BUTTON HID UNDER THE POINTER
	assert.equal(game.engineArrow, null, "not the last position's");
});

test("an answer for another position changes nothing", () => {
	const { calls, game, els, send } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	send({ status: "thinking", fen: "8/8/8/8/8/8/4K3/k7 w - - 0 1", depth: 20, lines: [{ score: { cp: -900 }, pv: ["e2e3"] }] });
	assert.equal(els.score.textContent, "+0.34");
	assert.equal(els.depth.textContent, "Depth 18");
	assert.deepEqual(calls.eval, [null, 53]);
	assert.deepEqual(game.engineArrow, ["e2", "e4"]);
});

test("black to move with a White-side score of -50 shows -0.50 and fills under half", () => {
	const line = playMove(newLine(), { from: "e2", to: "e4" });
	const { calls, els, send, fen } = panel(line);
	send({ status: "thinking", fen: fen(), depth: 12, lines: [{ score: { cp: -50 }, pv: ["e7e5"] }] });
	assert.equal(els.score.textContent, "-0.50");
	assert.ok(calls.eval.at(-1) < 50);
});

test("a position that is over stops the engine and says so", () => {
	const mate = lineFromMoves(["f3", "e5", "g4", "Qh4#"]);
	const { calls, els, change } = panel();
	const before = calls.analyze.length;
	change(mate);
	assert.equal(calls.stop, 1);
	assert.equal(calls.analyze.length, before);
	assert.equal(els.score.textContent, "Game over");
	assert.equal(els.toggle.disabled, true);
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	const atStart = panel(mate);
	assert.deepEqual(atStart.calls.analyze, [], "a board that starts on a finished position never asks");
});

test("clicking a line plays its first move", () => {
	const { calls, els, send } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	els.lines[0].click();
	assert.deepEqual(calls.played, [{ from: "e2", to: "e4", promotion: undefined }]);
});

test("Stop stops, Go asks again", () => {
	const { calls, els, send } = panel();
	send({ status: "thinking", fen: START, depth: 5, lines: THREE });
	els.toggle.click();
	assert.equal(calls.stop, 1);
	send({ status: "stopped", fen: START, depth: 5, lines: THREE });
	assert.equal(els.toggle.textContent, "Go");
	els.toggle.click();
	assert.deepEqual(calls.analyze, [START, START]);
	send({ status: "done", fen: START, depth: 22, lines: THREE });
	assert.equal(els.toggle.textContent, "Go");
});

test("a hidden tab stops the engine and a shown one asks again", () => {
	const { calls, setHidden } = panel();
	setHidden(true);
	assert.equal(calls.stop, 1);
	setHidden(false);
	assert.deepEqual(calls.analyze, [START, START]);
});

test("an engine that failed leaves a message and no controls", () => {
	const { calls, els, send } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	assert.equal(els.score.textContent, "Loading engine…");
	send({ status: "failed", fen: START, depth: 0, lines: [] });
	assert.equal(els.score.textContent, "The engine isn't available in this browser.");
	assert.equal(els.toggle.hidden, true);
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	assert.equal(calls.barHidden, 1);
});

test("fewer than three legal moves show fewer lines", () => {
	const { els, send } = panel();
	send({ status: "done", fen: START, depth: 22, lines: [THREE[0]] });
	assert.deepEqual(els.lines.map((b) => b.hidden), [false, true, true]);
});

const STALEMATE_FROM = "k7/8/2K5/8/8/8/8/1Q6 w - - 0 1"; // Qb6 STALEMATES

test("a finished position gives the bar its result: White mates 100, Black mates 0, a draw 50", () => {
	assert.deepEqual(lineStep(lineFromMoves(["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"]), true), { over: true, chance: 100 });
	assert.deepEqual(lineStep(lineFromMoves(["f3", "e5", "g4", "Qh4#"]), true), { over: true, chance: 0 });
	assert.deepEqual(lineStep(lineFromMoves(["Qb6"], STALEMATE_FROM), true), { over: true, chance: 50 });
	assert.deepEqual(lineStep(newLine(), true), { analyze: START });
});

test("a finished position fills the bar with its result", () => {
	const { calls, change } = panel();
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(calls.eval.at(-1), 0);
});

test("a new position clears the score and depth at once and marks the bar stale, on or off", () => {
	const { calls, els, send, change } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(els.score.textContent, "");
	assert.equal(els.depth.textContent, "");
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	assert.equal(calls.eval.at(-1), null, "null marks the bar stale");
	const off = panel();
	off.send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	off.els.toggle.click();
	off.change(playMove(newLine(), { from: "d2", to: "d4" }));
	assert.equal(off.els.score.textContent, "");
	assert.equal(off.calls.eval.at(-1), null);
});

test("a move while the engine loads keeps the loading message", () => {
	const { els, send, change } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(els.score.textContent, "Loading engine…");
});

test("Stop while the engine loads clears the loading message", () => {
	const { els, send } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	els.toggle.click();
	assert.equal(els.score.textContent, "");
	assert.equal(els.toggle.textContent, "Go");
});

test("the 3D monitor's graph gets each position's chance up to the one shown, kept through steps and shared by side lines", () => {
	const main = lineFromMoves(["e4", "e5"]);
	const { calls, change, send, fen } = panel({ ...main, index: 0 });
	const level = { score: { cp: 0 } };
	send({ status: "done", fen: fen(), depth: 20, lines: [{ ...level, pv: ["e2e4"] }] });
	assert.deepEqual(calls.scores.at(-1), [50]);
	change(main);
	assert.deepEqual(calls.scores.at(-1), [50, null, null], "no answer there yet");
	send({ status: "done", fen: fen(), depth: 20, lines: [{ ...level, pv: ["g1f3"] }] });
	assert.deepEqual(calls.scores.at(-1), [50, null, 50]);
	change({ ...main, index: 1 });
	assert.deepEqual(calls.scores.at(-1), [50, null]);
	change(playMove({ ...main, index: 1 }, { from: "c7", to: "c5" }));
	assert.deepEqual(calls.scores.at(-1), [50, null, null], "the side line has its own");
	change(main);
	assert.deepEqual(calls.scores.at(-1), [50, null, 50]);
});

test("the graph never takes a position's chance for the next one's, when the bot's note changes in the middle of a step", () => {
	const main = lineFromMoves(["f3", "e5", "g4"]);
	const { calls, change, send, refresh, fen, line } = panel(main);
	send({ status: "done", fen: fen(), depth: 20, lines: [{ score: { mate: -1 }, pv: ["d8h4"] }] });
	assert.deepEqual(calls.scores.at(-1), [null, null, null, 0]);
	line({ ...main, index: 2 }); // board.js stepped: THE LINE IS THE NEW ONE,
	refresh(); // THE BOT'S NOTE COMES FIRST,
	assert.deepEqual(calls.scores.at(-1), [null, null, null]);
	change({ ...main, index: 2 }); // THEN THE LINE'S HANDLERS
	assert.deepEqual(calls.scores.at(-1), [null, null, null]);
});

test("the graph still follows the line after the engine fails", () => {
	const { calls, change, send, fen } = panel(lineFromMoves(["e4"]));
	send({ status: "done", fen: fen(), depth: 20, lines: [{ score: { cp: 0 }, pv: ["e7e5"] }] });
	send({ status: "failed", fen: fen(), depth: 0, lines: [] });
	change(lineFromMoves(["d4", "d5"]));
	assert.deepEqual(calls.scores.at(-1), [null, null, null]);
});

test("the loading message says how far the download is", () => {
	const { els, send } = panel();
	send({ status: "loading", fen: START, percent: null, smaller: false });
	assert.equal(els.score.textContent, "Loading engine…");
	send({ status: "loading", fen: START, percent: 42, smaller: false });
	assert.equal(els.score.textContent, "Loading engine… 42%");
	assert.equal(els.smaller.hidden, true);
});

test("the smaller engine is offered while the engine says so, through a new position, but not after a Stop or a finished game", () => {
	const { calls, els, send, change } = panel();
	const slow = { status: "loading", fen: START, percent: 42, smaller: true };
	send(slow);
	assert.equal(els.smaller.hidden, false);
	els.smaller.click();
	assert.equal(calls.smaller, 1);
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(els.smaller.hidden, false);
	assert.equal(els.score.textContent, "Loading engine… 42%");
	els.toggle.click(); // STOP
	assert.equal(els.smaller.hidden, true);
	els.toggle.click(); // GO
	assert.equal(els.smaller.hidden, false);
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(els.smaller.hidden, true);
});

test("the smaller engine's button hands focus to the toggle when it goes", () => {
	const { els, send } = panel();
	send({ status: "loading", fen: START, percent: 42, smaller: true });
	els.smaller.focus();
	send({ status: "loading", fen: START, percent: null, smaller: false });
	assert.equal(focused.at, els.toggle);
});

test("the smaller engine's button keeps focus through a step, and hands it to Back when the step ends the game", () => {
	const { els, send, change } = panel();
	send({ status: "loading", fen: START, percent: 42, smaller: true });
	els.smaller.focus();
	change(lineFromMoves(["f3", "e5", "g4"]));
	assert.equal(focused.at, els.smaller);
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(focused.at, els.back);
});

test("a tab shown again while the engine is off keeps the stopped result", () => {
	const { calls, els, send, setHidden } = panel();
	send({ status: "thinking", fen: START, depth: 9, lines: THREE });
	els.toggle.click();
	send({ status: "stopped", fen: START, depth: 9, lines: THREE });
	setHidden(true);
	setHidden(false);
	assert.deepEqual(calls.analyze, [START]);
	assert.equal(els.score.textContent, "+0.34");
	assert.equal(els.lines[0].hidden, false);
});

test("a line button that played its move hands focus to the toggle", () => {
	const { els, send, change } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	els.lines[0].focus();
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(focused.at, els.toggle);
});

test("a line's move that ends the game hands focus to the replay bar's Back button: the toggle is disabled", () => {
	const { els, change, send, fen } = panel(lineFromMoves(["f3", "e5", "g4"]));
	send({ status: "done", fen: fen(), depth: 10, lines: [{ score: { mate: -1 }, pv: ["d8h4"] }] });
	els.lines[0].focus();
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(els.toggle.disabled, true);
	assert.equal(focused.at, els.back);
});

test("a step into a finished position with the toggle focused moves focus to Back, focus elsewhere stays", () => {
	const { els, change } = panel(lineFromMoves(["f3", "e5", "g4"]));
	els.toggle.focus();
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(focused.at, els.back);
	change(lineFromMoves(["f3", "e5", "g4"]));
	els.score.focus();
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(focused.at, els.score);
});

test("an engine that fails hides the focused toggle: focus goes to the depth slider while Back is off", () => {
	const { els, send, fen } = panel();
	els.back.disabled = true; // THE START: NOTHING TO STEP BACK TO
	els.toggle.focus();
	send({ status: "failed", fen: fen(), depth: 0, lines: [] });
	assert.equal(focused.at, els.limit);
});

test("a best line with no legal moves leaves the bar stale", () => {
	const { calls, send } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: [{ score: { cp: 300 }, pv: ["e2e5"] }] });
	assert.equal(calls.eval.at(-1), null);
});

test("a step back from a finished position while the engine loads says it is loading, not game over", () => {
	const { els, send, change } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	const mate = lineFromMoves(["f3", "e5", "g4", "Qh4#"]);
	change(mate);
	assert.equal(els.score.textContent, "Game over");
	change({ ...mate, index: 2 });
	assert.equal(els.score.textContent, "Loading engine…");
	assert.equal(els.toggle.textContent, "Stop");
	assert.equal(els.toggle.disabled, false);
});

test("Go after a Stop while the engine loads says it is loading again and offers Stop", () => {
	const { calls, els, send } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	els.toggle.click();
	els.toggle.click();
	assert.deepEqual(calls.analyze, [START, START]);
	assert.equal(els.score.textContent, "Loading engine…");
	assert.equal(els.toggle.textContent, "Stop");
	els.toggle.click();
	assert.equal(calls.stop, 2, "the toggle still stops");
	assert.equal(els.toggle.textContent, "Go");
});

test("an endless search shows its depth without a limit", () => {
	const { els, send } = panel();
	send({ status: "thinking", fen: START, depth: 31, lines: THREE, max: null });
	assert.equal(els.depth.textContent, "Depth 31");
	assert.equal(els.toggle.textContent, "Stop");
	send({ status: "stopped", fen: START, depth: 31, lines: THREE, max: null });
	assert.equal(els.depth.textContent, "Depth 31");
	assert.equal(els.toggle.textContent, "Go");
});

test("each position is searched to the Max depth picked, one depth at a time", () => {
	const { calls, els, change } = panel();
	assert.deepEqual(calls.limits, [20]);
	els.limit.value = "23";
	change(lineFromMoves(["e4"]));
	assert.equal(calls.limits.at(-1), 23);
});

test("the depth shows alone, its max is on the slider", () => {
	assert.equal(panelView({ status: "thinking", fen: START, depth: 14, max: 20, lines: D4 }, START, tr).depth, "Depth 14");
});

test("a new Max depth searches the position again, but not while stopped", () => {
	const { calls, els, send } = panel();
	els.limit.value = "30";
	els.limit.fire("change");
	assert.deepEqual(calls.analyze, [START, START]);
	assert.equal(calls.limits.at(-1), 30);
	send({ status: "thinking", fen: START, depth: 5, lines: THREE, max: 30 });
	els.toggle.click(); // STOP
	assert.equal(calls.stop, 1);
	els.limit.value = "10";
	els.limit.fire("change");
	assert.equal(calls.analyze.length, 2, "stopped: nothing is asked");
	els.toggle.click(); // GO USES THE NEW LIMIT
	assert.equal(calls.limits.at(-1), 10);
});

/* ---------------------------------------------------------------- */
// Line parts & the depth meter
/* ---------------------------------------------------------------- */

test("a sentence in the score place (loading, failed, game over) is a message, a score is not", () => {
	assert.equal(panelView({ status: "loading", fen: START, depth: 0, lines: [] }, START, tr).message, true);
	assert.equal(panelView({ status: "failed", fen: START, depth: 0, lines: [] }, START, tr).message, true);
	assert.equal(panelView({ status: "thinking", fen: START, depth: 14, max: 20, lines: D4 }, START, tr).message, false);
	const { els, send, change } = panel();
	send({ status: "loading", fen: START, depth: 0, lines: [] });
	assert.equal(els.score.classList.contains("message"), true, "Loading engine… is the small message type");
	send({ status: "thinking", fen: START, depth: 14, lines: THREE });
	assert.equal(els.score.classList.contains("message"), false, "a scored line is the big score again");
	change(lineFromMoves(["f3", "e5", "g4", "Qh4#"]));
	assert.equal(els.score.classList.contains("message"), true, "Game over is a message");
});

test("a line is its score and its moves apart, and the depth meter is depth over max", () => {
	const view = panelView({ status: "thinking", fen: START, depth: 14, max: 20, lines: D4 }, START, tr);
	assert.deepEqual(view.lines[0], { score: "+0.34", moves: "d4 e5 dxe5", first: view.lines[0].first });
	assert.deepEqual(view.lines[0].first, { from: "d2", to: "d4", promotion: undefined });
	assert.equal(view.progress, 0.7);
});

test("No limit or no line yet has no meter value", () => {
	assert.equal(panelView({ status: "thinking", fen: START, depth: 14, max: null, lines: D4 }, START, tr).progress, null);
	assert.equal(panelView({ status: "thinking", fen: START, depth: 14, max: 20, lines: [] }, START, tr).progress, null);
});

test("the meter fills to depth over max, and hides for No limit and a new position", () => {
	const { els, send, change } = panel();
	send({ status: "thinking", fen: START, depth: 14, lines: THREE });
	assert.equal(els.meter.hidden, false);
	assert.equal(els.meter.querySelector("i").style.width, "70%");
	send({ status: "thinking", fen: START, depth: 31, lines: THREE, max: null });
	assert.equal(els.meter.hidden, true, "No limit hides the meter, not stuck at 0 or 100%");
	send({ status: "thinking", fen: START, depth: 14, lines: THREE });
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(els.meter.hidden, true);
});

test("a depth past the max fills the meter to 100% and no further", () => {
	const { els, send } = panel();
	send({ status: "thinking", fen: START, depth: 25, max: 20, lines: THREE });
	assert.equal(els.meter.querySelector("i").style.width, "100%");
});

/* ---------------------------------------------------------------- */
// The bot's turn: no arrow & no lines
/* ---------------------------------------------------------------- */

test("on the bot's turn an answer shows the score but no arrow and no lines", () => {
	const { calls, game, els, send, sealed } = panel();
	sealed.name = "Pip";
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	assert.equal(els.score.textContent, "+0.34");
	assert.equal(calls.eval.at(-1), 53);
	assert.equal(game.engineArrow, null);
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	assert.equal(els.linesBox.classList.contains("sealed"), true);
	assert.equal(els.linesBox.dataset.sealed, "Lines are hidden while Pip moves.");
});

test("the player's turn again brings back the arrow and lines", () => {
	const { game, els, send, sealed, refresh } = panel(newLine(), { name: "Pip" });
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	sealed.name = null;
	refresh();
	assert.deepEqual(game.engineArrow, ["e2", "e4"]);
	assert.deepEqual(els.lines.map((b) => b.hidden), [false, false, false]);
	assert.equal(els.linesBox.classList.contains("sealed"), false);
	assert.equal(els.linesBox.dataset.sealed, "");
});

test("sealing after the answer hides them at once", () => {
	const { game, els, send, sealed, refresh } = panel();
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	els.lines[0].focus(); // THE BEST LINE HAD FOCUS
	sealed.name = "Pip";
	refresh();
	assert.equal(game.engineArrow, null);
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	assert.equal(focused.at, els.toggle, "its button hid: focus goes to the toggle");
});

test("Stop while the engine loads, then the bot's turn: refresh doesn't bring back the loading message", () => {
	const { els, send, sealed, refresh } = panel();
	send({ status: "loading", fen: START });
	els.toggle.click(); // STOP
	sealed.name = "Pip";
	refresh();
	assert.equal(els.score.textContent, "");
	assert.equal(els.toggle.textContent, "Go");
});

test("the phone's peek shows no best line on the bot's turn", () => {
	const { calls, send } = panel(newLine(), { name: "Pip" });
	send({ status: "thinking", fen: START, depth: 18, lines: THREE });
	assert.deepEqual(calls.peeks.at(-1), { title: "+0.34", detail: "" });
});

test("a new position on the bot's turn marks the lines sealed before any answer", () => {
	const { els, change, sealed } = panel();
	sealed.name = "Pip";
	change(playMove(newLine(), { from: "e2", to: "e4" }));
	assert.equal(els.linesBox.classList.contains("sealed"), true);
});

test("refresh before any answer only sets the seal", () => {
	const { els, sealed, refresh } = panel();
	sealed.name = "Pip";
	assert.doesNotThrow(refresh);
	assert.equal(els.linesBox.classList.contains("sealed"), true);
});

/* ---------------------------------------------------------------- */
// The lines' room while the engine works: the panel doesn't jump on each step
/* ---------------------------------------------------------------- */

test("the lines keep their room from a new position until the engine is done", () => {
	const { els, send, change } = panel();
	send({ status: "done", fen: START, depth: 20, lines: THREE });
	assert.equal(els.linesBox.classList.contains("thinking"), false);
	const next = playMove(newLine(), { from: "e2", to: "e4" });
	change(next);
	assert.deepEqual(els.lines.map((b) => b.hidden), [true, true, true]);
	assert.equal(els.linesBox.classList.contains("thinking"), true, "the lines hid for the new position, their room stays");
	const fen = next.positions[1].fen;
	send({ status: "thinking", fen, depth: 6, lines: [{ score: { cp: -20 }, pv: ["e7e5"] }, null, null] });
	assert.equal(els.linesBox.classList.contains("thinking"), true, "one line in: the room for three stays");
	send({ status: "done", fen, depth: 20, lines: [{ score: { cp: -20 }, pv: ["e7e5"] }, { score: { cp: -30 }, pv: ["c7c5"] }, { score: { cp: -40 }, pv: ["e7e6"] }] });
	assert.equal(els.linesBox.classList.contains("thinking"), false);
});

test("Stop gives back the lines' room", () => {
	const { els, send, change } = panel();
	const next = playMove(newLine(), { from: "e2", to: "e4" });
	change(next);
	send({ status: "thinking", fen: next.positions[1].fen, depth: 6, lines: [{ score: { cp: -20 }, pv: ["e7e5"] }, null, null] });
	assert.equal(els.linesBox.classList.contains("thinking"), true);
	els.toggle.click(); // STOP
	assert.equal(els.linesBox.classList.contains("thinking"), false);
});
