/*
 *  analysisBoard.test.js  --  chess frontend tests
 *	The analysis page's free board (gameplay/freeboard/board.js on stubs): both sides move with chess.js, nothing is sent, the replay's
 *	stepper steps the line, pasted text loads, a game still going is never opened. Where the page wires it (gameplay/index.js,
 *	moves/index.js, replay/index.js) the checks read the source, those files only load in the browser
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { listenersFor } = require("../../src/js/gameplay/input/modes.js");
const { createFreeBoard, openableGame, analysisLink, LOAD_MESSAGES } = require("../../src/js/gameplay/freeboard/board.js");
const { newLine, lineFromMoves, sans } = require("../../src/js/gameplay/freeboard/line.js");

const GAMEPLAY = path.join(__dirname, "../../src/js/gameplay");
const game = require("../../src/js/i18n/es/game.json");

/** A free board on stubs: the stepper calls the board's step handler at once, like replay/index.js show() */
function board() {
	const calls = { refreshData: 0, setMoves: [], said: [], shown: [] };
	let stepped = null;
	const state = { response: { status: 200 }, moveObj: null, playerColor: "w", opponentColor: "b", opposingMove: false };
	const put = (positions, index) => { calls.shown.push(index); stepped(index, positions[index]); };
	const free = createFreeBoard({
		game: state,
		playMoveSound() { },
		refreshData(response) { calls.refreshData++; return response; },
		setMoves(moves, fen) { calls.setMoves.push([moves, fen]); },
		startSteps: put,
		setLine: put,
		onStep(handler) { stepped = handler; },
		showPosition() { },
		countStartPieces() { return {}; },
		say(text) { calls.said.push(text); },
	});
	free.startFreeBoard({ line: newLine() });
	const step = (index) => put(free.currentLine().positions, index); // THE BAR'S BUTTONS, THE KEYS OR A CLICK IN THE MOVE LIST
	return { free, state, calls, step };
}

/** The body of a top-level function in a gameplay file, up to the closing brace at the start of a line */
function body(file, name) {
	const source = fs.readFileSync(path.join(GAMEPLAY, file), "utf8");
	const start = source.search(new RegExp(`function ${name}\\(`));
	assert.notEqual(start, -1, `${name} is in ${file}`);
	return source.slice(start, source.indexOf("\n}", start));
}

test("the free board gets the mouse, the move box and the move list, and none of a game's actions", () => {
	assert.deepEqual(listenersFor({ freeBoard: true }), { pointer: true, remoteKeys: false, menu: true, prompts: false, gameActions: false, moveBox: true, moveList: true, pgn: false });
	assert.deepEqual(listenersFor({}), { pointer: true, remoteKeys: false, menu: true, prompts: true, gameActions: true, moveBox: true, moveList: true, pgn: true });
});

test("a move on the free board is added to the line and nothing is sent", () => {
	const { free, state, calls } = board();
	state.moveObj = { from: "e2", to: "e4" };
	free.freeMove();
	assert.equal(free.currentLine().index, 1);
	assert.deepEqual(calls.setMoves.at(-1)[0], ["e4"]);
	assert.deepEqual(state.response.moves, ["e4"]);
	// NOTHING IS SENT: board.js CAN'T REACH A REQUEST, & validateMove HANDS THE MOVE OVER FIRST (THIS IS THE CHECK)
	assert.match(body("moves/index.js", "validateMove"), /^function validateMove\(\) \{\n(?:\tif \(game\.puzzle\) \{ return require\("\.\.\/puzzle\/index\.js"\)\.puzzleMove\(\); \}[^\n]*\n)?\tif \(game\.freeBoard\) \{ return require\("\.\.\/freeboard\/index\.js"\)\.freeMove\(\); \}/, "validateMove hands the free board's move over before anything is sent");
});

test("after a move the other side can be picked up", () => {
	const { free, state } = board();
	state.moveObj = { from: "e2", to: "e4" };
	free.freeMove();
	assert.equal(state.playerColor, "b");
	assert.equal(state.opponentColor, "w");
	assert.equal(state.opposingMove, false);
});

test("a move that isn't legal puts the board back", () => {
	const { free, state, calls } = board();
	const before = free.currentLine();
	state.moveObj = { from: "e2", to: "e5" };
	free.freeMove();
	assert.equal(free.currentLine(), before);
	assert.equal(calls.refreshData, 1);
	assert.equal(state.opposingMove, false);
});

test("stepping back then playing a new move drops the old ones", () => {
	const { free, state, calls, step } = board();
	for (const [from, to] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"]]) { state.moveObj = { from, to }; free.freeMove(); }
	const changes = [];
	free.onLineChange((line) => changes.push(line.index));
	step(1); // BACK TO AFTER 1. e4
	assert.equal(free.currentLine().index, 1);
	assert.equal(state.playerColor, "b");
	assert.deepEqual(changes, [1]);
	state.moveObj = { from: "c7", to: "c5" };
	free.freeMove();
	assert.deepEqual(sans(free.currentLine()), ["e4", "c5"]);
	assert.equal(free.currentLine().index, 2);
	assert.deepEqual(calls.setMoves.at(-1)[0], ["e4", "c5"]);
	assert.deepEqual(changes, [1, 2]);
	const line = free.currentLine();
	assert.equal(free.playLineMove({ from: "d7", to: "d5" }), false, "not legal here (white to move): nothing changes");
	assert.equal(free.currentLine(), line);
	assert.equal(free.playLineMove({ from: "g1", to: "f3" }), true, "the engine panel's line plays its move");
	assert.deepEqual(sans(free.currentLine()), ["e4", "c5", "Nf3"]);
});

test("a move that lands from a slide is played a tick later, once the frame is drawn", async () => {
	const tick = () => new Promise((resolve) => setTimeout(resolve));
	const { free, state, calls } = board();
	state.currSlide = true; // A CLICK OR TYPED MOVE'S SLIDE LANDED, HALFWAY THROUGH DRAWING A FRAME (gameplay/draw)
	state.moveObj = { from: "e2", to: "e4" };
	free.freeMove();
	assert.equal(free.currentLine().index, 0, "not played mid-frame");
	assert.equal(calls.shown.length, 1, "the board isn't reset mid-frame");
	assert.equal(state.opposingMove, true, "nothing is picked up until it's played");
	await tick();
	assert.equal(free.currentLine().index, 1);
	assert.deepEqual(calls.shown.at(-1), 1);
	assert.equal(state.playerColor, "b");
	assert.equal(state.opposingMove, false);

	state.moveObj = { from: "e7", to: "e4" }; // NOT LEGAL: PUT BACK A TICK LATER TOO
	free.freeMove();
	assert.equal(calls.refreshData, 0);
	await tick();
	assert.equal(calls.refreshData, 1);
	assert.equal(state.opposingMove, false);

	state.moveObj = { from: "e7", to: "e5" }; // THE LINE CHANGED MEANWHILE (A LOAD OR A STEP): THE MOVE IS DROPPED
	free.freeMove();
	free.loadText("1. d4");
	await tick();
	assert.deepEqual(sans(free.currentLine()), ["d4"]);
});

test("a game opens with the player's side at the bottom, anything else with white, and a load keeps it", () => {
	const { free, state } = board();
	free.prepareFreeBoard({ line: lineFromMoves(["e4", "e5"]), viewColor: "b" });
	free.loadFreeBoard();
	assert.equal(state.viewColor, "b");
	assert.deepEqual(state.response.moves, ["e4", "e5"], "loaded from the line it starts on, not the standard start");
	assert.equal(state.playerColor, "w");
	free.loadText("1. d4");
	assert.equal(state.viewColor, "b");
	free.prepareFreeBoard({ line: newLine() });
	free.loadFreeBoard();
	assert.equal(state.viewColor, "w");
	const boot = fs.readFileSync(path.join(__dirname, "../../src/js/pages/analysis/index.js"), "utf8");
	assert.match(boot, /viewColor = response\.player_color == "b" \? "b" : "w";/);
	assert.ok(boot.indexOf("prepareFreeBoard({ line, viewColor });") < boot.indexOf("await renderCanvas("), "known before startGame draws");
});

test("a step's slide lands on the stepper, not as a move", () => {
	assert.match(body("moves/index.js", "landSlide"), /^function landSlide\(index\) \{\n\tif \(game\.readOnly \|\| game\.stepSlide\) \{ return readOnlyLanded\?\.\(index\); \}/);
	assert.match(body("moves/index.js", "revertUnfinishedMove"), /^function revertUnfinishedMove\(\) \{\n\tif \(game\.readOnly \|\| game\.stepSlide\) \{ return; \}/);
	const go = body("replay/index.js", "go");
	assert.equal((go.match(/game\.stepSlide = true;[^\n]*\n\t\tgame\.opposingMove = true;/g) || []).length, 2, "both slides, forward and back, are the stepper's");
	assert.match(body("replay/index.js", "show"), /^function show\(i\) \{\n\tgame\.stepSlide = false;/, "it clears when the slide lands or a jump wins (both show the position)");
	assert.match(body("replay/index.js", "show"), /\tstepHandler\?\.\(i, positions\[i\]\);$/, "every position shown tells the board whose turn it is");
});

test("loading text replaces the line; bad text leaves it and says why", () => {
	const { free, calls } = board();
	const before = free.currentLine();
	for (const [text, error] of [["nonsense", "invalid"], ["   ", "empty"], ["1. e4 ".repeat(5000), "tooLong"]]) {
		assert.equal(free.loadText(text), false);
		assert.equal(calls.said.at(-1), LOAD_MESSAGES[error]);
		assert.equal(free.currentLine(), before);
	}
	assert.equal(free.loadText("1. e4 e5 2. Nf3"), true);
	assert.equal(calls.said.at(-1), "");
	assert.deepEqual(sans(free.currentLine()), ["e4", "e5", "Nf3"]);
	assert.equal(free.currentLine().index, 3);
	for (const message of Object.values(LOAD_MESSAGES)) { assert.ok(Object.hasOwn(game, message), `${message} has Spanish`); }
});

test("a game that is still going is never put on the board", () => {
	assert.equal(openableGame({ status: 200, state: "OPEN", moves: ["e4"] }), false);
	assert.equal(openableGame({ status: 403 }), false);
	assert.equal(openableGame(undefined), false);
	assert.equal(openableGame({ status: 200, state: "CLOSED", moves: ["e4"] }), true);
	const boot = fs.readFileSync(path.join(__dirname, "../../src/js/pages/analysis/index.js"), "utf8");
	assert.match(boot, /if \(!openableGame\(response\)\) \{ return refuse\(/, "the page refuses it before the board starts");
	assert.ok(boot.indexOf("openableGame(response)") < boot.indexOf("lineFromMoves("), "the check comes before the line is built");
});

test("the replay's Analyze link points at the position on the board", () => {
	assert.ok(analysisLink("abc", 3).endsWith("/analysis/abc?ply=3"));
	assert.match(body("replay/index.js", "show"), /analyzeLink\.href = analysisLink\(game\.GAME_ID, i\)/);
	assert.match(body("replay/index.js", "startReplay"), /analyzeLink\.hidden = false;/);
	assert.equal(lineFromMoves(["e4", "e5", "Nf3", "Nc6"], undefined, Number("3")).index, 3, "the page opens the link's ply");
	const boot = fs.readFileSync(path.join(__dirname, "../../src/js/pages/analysis/index.js"), "utf8");
	assert.match(boot, /Number\(query\.get\("ply"\) \|\| undefined\)/, "an empty ?ply= opens the last position, like none");
});

test("a review opens in 2D: ?review=1 forces it for the page, and Review in 3D reloads with it", () => {
	const page = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/index.js"), "utf8");
	assert.match(page, /if \(replay && new URLSearchParams\(window\.location\.search\)\.get\("review"\)\) \{ playerData\.VIEW = VIEWS\.TWO_D; \}/);
	assert.match(body("replay/index.js", "startReview"), /if \(currentView\(\) !== VIEWS\.TWO_D\) \{ return window\.location\.assign\(`\$\{window\.location\.pathname\}\?review=1`\); \}\n\t\treview\.start\(\);/);
});

test("the free board never joins a game's socket room", () => {
	const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/index.js"), "utf8");
	const join = source.split("\n").findIndex((line) => line.includes("joinGame(game.GAME_ID"));
	assert.ok(join > 0, "startGame joins a friend game's room");
	assert.match(source.split("\n")[join - 1], /!game\.freeBoard/, "but not on the free board: /analysis/:gameId has a game id & is not an AI game");
});
