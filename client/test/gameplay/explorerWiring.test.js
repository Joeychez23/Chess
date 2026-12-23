/*
 *  explorerWiring.test.js  --  chess frontend tests
 *	The opening explorer on its two pages: a replay's steps, keys & clicks (gameplay/replay/index.js, run from the source on stubs) and the
 *	analysis board's line (gameplay/freeboard/board.js), each with the real panel; & what startExplorer hands the panel & the window
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { explorerRig, flush } = require("../helpers/explorerRig.js");
const { followLine, replayClicks } = require("../../src/js/gameplay/explorer/page.js");
const { buildPositions, checkReplay, moveLabel, stepPlan } = require("../../src/js/gameplay/replay/positions.js");
const { replayKeyAction } = require("../../src/js/gameplay/replay/keys.js");
const { createFreeBoard } = require("../../src/js/gameplay/freeboard/board.js");
const { newLine } = require("../../src/js/gameplay/freeboard/line.js");

const answer = (...sans) => ({ status: 200, moves: sans.map((san) => ({ san, white: 1, draws: 1, black: 1 })), opening: null });
const buttons = (rig) => rig.elements.rows.children.map((row) => row.children[0]).filter((name) => name.tag === "button");

/* ---------------------------------------------------------------- */
// Replay
/* ---------------------------------------------------------------- */

/** A game's replay on stubs, from startReplay: the board only records its slides, everything else that steps is the page's own code */
function replay(moves, answers = [], { mode = "chess" } = {}) {
	const out = { rig: null, slides: [], keydown: null, land: null };
	const node = () => ({ hidden: true, disabled: false, textContent: "", contains: () => false, addEventListener() { } });
	const response = { moves, mode, game_board: buildPositions(moves).at(-1).fen };
	const run = runFunctions(readSrc("js/gameplay/replay/index.js"), ["startReplay", "startSteps", "handleReplayKey", "at", "go", "landStep", "show"], {
		positions: [], index: 0, pending: null, explorer: null, replayPeek: null, stepHandler: null,
		firstBtn: node(), backBtn: node(), forwardBtn: node(), lastBtn: node(), bar: node(), moveText: node(), moveListPanel: node(), analyzeLink: node(),
		game: { menuToggled: false, tiles: [], GAME_ID: "g1" },
		document: { body: { classList: { add() { } } }, activeElement: null, getElementById: node, addEventListener: (type, fn) => { out[type] = fn; } },
		startExplorer: (options) => { out.rig = explorerRig(answers, options); return out.rig.panel; },
		slideStep: (slide) => out.slides.push(slide),
		onReadOnlySlide: (fn) => { out.land = fn; },
		onMoveSelect() { }, setCurrentPly() { }, showPosition() { }, playMoveSound() { }, skipNextAnimation3D() { }, applyPeek() { }, startReview() { },
		idleResult: () => "", reviewable: () => false, analysisLink: () => "", monitorState3D: () => "idle", arrowKey: (e) => e.key,
		currentView: () => "2d", VIEWS: { THREE_D: "3d" }, t: (text) => text,
		buildPositions, checkReplay, moveLabel, stepPlan, replayKeyAction, replayClicks,
	}, "position: () => index");
	run.startReplay(response);
	const key = (name, repeat = false) => out.keydown({ key: name, repeat, preventDefault() { }, stopPropagation() { } });
	return Object.assign(out, { position: run.position, key, settle: () => new Promise((resolve) => setTimeout(resolve)) });
}

test("holding Right on a replay asks once, for the position it stops on", async () => {
	const moves = ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"];
	const page = replay(moves, [answer("Ba4")]);
	page.key("Home");
	for (let i = 0; i < 5; i++) { page.key("ArrowRight", true); }
	assert.equal(page.position(), 5);
	assert.deepEqual(page.slides, []); // A HELD KEY JUMPS
	await page.rig.fire(); // ONE TIMER IS LEFT OF THE SEVEN STEPS
	assert.deepEqual(page.rig.seen.gets.map((get) => get.fen), [buildPositions(moves)[5].fen]);
});

test("a replay's own next move is the one button, a click slides to it & the panel follows when it lands", async () => {
	const page = replay(["e4", "e5"], [answer("d4", "e4"), answer("e5", "c5")]);
	page.key("Home");
	await page.rig.fire();
	assert.deepEqual(buttons(page.rig).map((name) => [name.textContent, name.title]), [["e4", "played in the game"]]);
	const [e4] = buttons(page.rig);
	e4.listeners.click();
	assert.equal(page.position(), 0, "sliding, not there yet");
	e4.listeners.click(); // AGAIN WHILE IT SLIDES: THE NEXT MOVE ISN'T SKIPPED
	assert.deepEqual(page.slides.map((slide) => [slide.from, slide.to]), [["e2", "e4"]]);
	page.land();
	await page.settle();
	assert.equal(page.position(), 1);
	await page.rig.fire();
	assert.deepEqual(buttons(page.rig).map((name) => name.textContent), ["e5"]);
	assert.equal(page.rig.seen.focused, buttons(page.rig)[0], "the click's focus lands on the next move");
});

test("a click while a step back slides is ignored", async () => {
	const page = replay(["e4", "e5"], [answer("e5")]);
	page.key("ArrowLeft", true); // AFTER e4
	await page.rig.fire();
	page.key("ArrowLeft"); // SLIDING BACK TO THE START, THE ROWS STILL SHOW e5
	buttons(page.rig)[0].listeners.click();
	assert.equal(page.position(), 1, "no jump past the slide");
	page.land();
	await page.settle();
	assert.equal(page.position(), 0);
});

test("a replay's last position has no button", async () => {
	const page = replay(["e4", "e5"], [answer("Nf3", "Nc3")]);
	await page.rig.fire(); // IT OPENS ON THE LAST POSITION
	assert.equal(page.rig.elements.rows.children.length, 2);
	assert.deepEqual(buttons(page.rig), []);
});

test("a Chess Cards replay starts no explorer & still steps", () => {
	const page = replay(["e4", "e5"], [], { mode: "cards" });
	assert.equal(page.rig, null);
	page.key("Home");
	assert.equal(page.position(), 0);
});

test("a promotion is the game's own move only with the piece it promoted to", () => {
	const positions = [{ move: null }, { move: { from: "a7", to: "a8", promotion: "n" } }, { move: { from: "e8", to: "e7" } }];
	const { canPlay } = replayClicks({ positionAt: (i) => positions[i], sliding: () => false, forward() { } });
	assert.equal(canPlay({ from: "a7", to: "a8", promotion: "n" }, { index: 0 }), true);
	assert.equal(canPlay({ from: "a7", to: "a8", promotion: "q" }, { index: 0 }), false);
	assert.equal(canPlay({ from: "e8", to: "e7", promotion: undefined }, { index: 1 }), true);
	assert.equal(canPlay({ from: "e8", to: "d7", promotion: undefined }, { index: 1 }), false);
	assert.equal(canPlay({ from: "e7", to: "e6", promotion: undefined }, { index: 2 }), false);
});

/* ---------------------------------------------------------------- */
// Analysis board
/* ---------------------------------------------------------------- */

/** The analysis board with its explorer, wired as pages/analysis/index.js does it (the last test reads that) */
function analysis(answers) {
	let stepped = null;
	const put = (positions, index) => stepped(index, positions[index]);
	const free = createFreeBoard({
		game: {}, playMoveSound() { }, refreshData() { }, setMoves() { }, startSteps: put, setLine: put, onStep: (handler) => { stepped = handler; },
		showPosition() { }, countStartPieces: () => ({}), say() { },
	});
	free.startFreeBoard({ line: newLine() });
	const rig = explorerRig(answers, { onPlay: free.playLineMove });
	const showExplorer = followLine(rig.panel);
	free.onLineChange(showExplorer);
	showExplorer(free.currentLine());
	const play = (from, to) => assert.equal(free.playLineMove({ from, to }), true, from + to);
	return { rig, free, play, step: (index) => put(free.currentLine().positions, index) };
}

test("on the analysis board a line past its last known game asks nothing more, a new move from the middle asks again", async () => {
	const { rig, play, step } = analysis([answer("e4"), answer("e5"), answer(), answer("Nc6")]);
	await rig.fire();
	play("e2", "e4");
	await rig.fire();
	play("a7", "a6"); // NO GAMES HERE
	await rig.fire();
	assert.equal(rig.elements.status.textContent, "No games");
	play("h2", "h4");
	assert.equal(rig.seen.gets.length, 3);
	assert.throws(rig.run, /exactly one pending timer/, "past No games nothing is asked");
	step(1);
	play("c7", "c5"); // ANOTHER MOVE IN PLACE OF a6: THE OLD LINE'S CUT-OFF IS GONE
	play("g1", "f3");
	await rig.fire();
	assert.equal(rig.seen.gets.length, 4);
	assert.equal(rig.elements.rows.children.length, 1);
});

test("on the analysis board a clicked move is played on the line & the panel shows where it led", async () => {
	const { rig, free } = analysis([answer("e4", "d4"), answer("d5")]);
	await rig.fire();
	assert.deepEqual(buttons(rig).map((name) => name.title), [undefined, undefined], "every move can be played, none is marked");
	buttons(rig)[1].listeners.click();
	assert.equal(free.currentLine().index, 1);
	await rig.fire();
	assert.equal(rig.seen.gets[1].fen, free.currentLine().positions[1].fen);
	assert.deepEqual(buttons(rig).map((name) => name.textContent), ["d5"]);
});

test("the analysis page starts its explorer on the line's changes & its first position", () => {
	const page = readSrc("js/pages/analysis/index.js");
	assert.match(page, /const showExplorer = followLine\(startExplorer\(\{ onPlay: playLineMove, canPlay: function \(\) \{ return true; \} \}\)\);[^\n]*\n\s*onLineChange\(showExplorer\);\n\s*showExplorer\(currentLine\(\)\);/);
});

/* ---------------------------------------------------------------- */
// startExplorer
/* ---------------------------------------------------------------- */

test("startExplorer shows the box, asks this game's server & stops with the page until it's shown again", async () => {
	const els = {}, onWindow = {}, folds = [], gets = [];
	const panel = { show() { }, stop() { }, start() { } };
	let given = null;
	const modules = {
		"../state/index.js": { game: { GAME_URL: "/api/chess" } },
		"../../i18n/index.js": { t: "t", tn: "tn" },
		"../validate/index.js": { getExplorer: async (...args) => { gets.push(args); return "answer"; } },
		"./index.js": { createExplorerPanel: (options) => { given = options; return panel; } },
		"../movelist/folds.js": { rememberOpen: (box, key) => folds.push([box, key, given !== null]) },
	};
	const { startExplorer } = runFunctions(readSrc("js/gameplay/explorer/page.js"), ["startExplorer"], {
		require: (name) => modules[name],
		document: { getElementById: (id) => (els[id] ??= { id, hidden: true }) },
		window: { addEventListener: (type, fn) => { onWindow[type] = fn; } },
	});
	const onPlay = () => { }, canPlay = () => true;
	assert.equal(startExplorer({ onPlay, canPlay, playedText: "played in the game" }), panel);
	assert.equal(els.explorerBox.hidden, false);
	assert.deepEqual(folds, [[els.explorerBox, "FOLD_EXPLORER", true]]); // AFTER THE PANEL LISTENS, SO A BOX LEFT OPEN LOADS
	assert.equal(await given.get("fen", "masters"), "answer");
	assert.deepEqual(gets, [["/api/chess", "fen", "masters"]]);
	assert.deepEqual([given.t, given.tn, given.onPlay, given.canPlay, given.playedText], ["t", "tn", onPlay, canPlay, "played in the game"]);
	assert.ok(Object.values(given.elements).every((el) => els[el.id] === el));
	assert.equal(onWindow.pagehide, panel.stop);
	assert.equal(onWindow.pageshow, panel.start);
	await flush();
});
