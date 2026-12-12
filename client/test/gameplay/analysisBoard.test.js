/*
 *  analysisBoard.test.js  --  chess frontend tests
 *	The analysis page's free board (gameplay/freeboard/board.js on stubs): both sides move with chess.js, nothing is sent, the replay's
 *	stepper steps the line, pasted text loads, a game still going is never opened. Where the page wires it (gameplay/index.js,
 *	moves/index.js, replay/index.js) the checks read the source, those files only load in the browser
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionSource } = require("../helpers/source.js");
const { listenersFor } = require("../../src/js/gameplay/input/modes.js");
const { createFreeBoard, openableGame, analysisLink, botNoteText, LOAD_MESSAGES } = require("../../src/js/gameplay/freeboard/board.js");
const { newLine, lineFromMoves, sans } = require("../../src/js/gameplay/freeboard/line.js");

const game = require("../../src/js/i18n/es/game.json");

/** A free board on stubs: the stepper calls the board's step handler at once, like replay/index.js show() */
function board(modules = {}) {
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
		...modules,
	});
	free.startFreeBoard({ line: newLine() });
	const step = (index) => put(free.currentLine().positions, index); // THE BAR'S BUTTONS, THE KEYS OR A CLICK IN THE MOVE LIST
	return { free, state, calls, step };
}

/** A top-level function's text in a gameplay file, from its function keyword */
const body = (file, name) => functionSource(readSrc(`js/gameplay/${file}`), name);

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
	const boot = readSrc("js/pages/analysis/index.js");
	assert.match(boot, /viewColor = response\.player_color == "b" \? "b" : "w";/);
	assert.ok(boot.indexOf("prepareFreeBoard({ line, viewColor });") < boot.indexOf("await renderCanvas("), "known before startGame draws");
});

test("a step's slide lands on the stepper, not as a move", () => {
	assert.match(body("moves/index.js", "landSlide"), /^function landSlide\(index\) \{\n\tif \(game\.readOnly \|\| game\.stepSlide\) \{ return landReadOnly\(index\); \}/);
	assert.match(body("moves/board.js", "landReadOnly"), /^function landReadOnly\(index\) \{\n\treturn readOnlyLanded\?\.\(index\);$/);
	assert.match(body("moves/index.js", "revertUnfinishedMove"), /^function revertUnfinishedMove\(\) \{\n\tif \(game\.readOnly \|\| game\.stepSlide\) \{ return; \}/);
	const go = body("replay/index.js", "go");
	assert.equal((go.match(/return slideStep\(\{/g) || []).length, 2, "both slides, forward and back, are the stepper's");
	assert.match(body("moves/board.js", "slideStep"), /game\.stepSlide = true;[^\n]*\n\tgame\.opposingMove = true;/);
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
	const boot = readSrc("js/pages/analysis/index.js");
	assert.match(boot, /if \(!openableGame\(response\)\) \{ return refuse\(/, "the page refuses it before the board starts");
	assert.ok(boot.indexOf("openableGame(response)") < boot.indexOf("lineFromMoves("), "the check comes before the line is built");
});

test("the replay's Analyze link points at the position on the board", () => {
	assert.ok(analysisLink("abc", 3).endsWith("/analysis/abc?ply=3"));
	assert.match(body("replay/index.js", "show"), /analyzeLink\.href = analysisLink\(game\.GAME_ID, i\)/);
	assert.match(body("replay/index.js", "startReplay"), /analyzeLink\.hidden = false;/);
	assert.equal(lineFromMoves(["e4", "e5", "Nf3", "Nc6"], undefined, Number("3")).index, 3, "the page opens the link's ply");
	const boot = readSrc("js/pages/analysis/index.js");
	assert.match(boot, /Number\(query\.get\("ply"\) \|\| undefined\)/, "an empty ?ply= opens the last position, like none");
});

test("a review opens in 2D: ?review=1 forces it for the page, and Review in 3D reloads with it", () => {
	const page = readSrc("js/pages/play/index.js");
	assert.match(page, /if \(replay && new URLSearchParams\(window\.location\.search\)\.get\("review"\)\) \{ playerData\.VIEW = VIEWS\.TWO_D; \}/);
	assert.match(body("replay/index.js", "startReview"), /if \(currentView\(\) !== VIEWS\.TWO_D\) \{ return window\.location\.assign\(`\$\{window\.location\.pathname\}\?review=1`\); \}\n\t\treview\.start\(\);/);
});

test("the free board never joins a game's socket room", () => {
	const source = readSrc("js/gameplay/index.js");
	const join = source.split("\n").findIndex((line) => line.includes("joinGame(game.GAME_ID"));
	assert.ok(join > 0, "startGame joins a friend game's room");
	assert.match(source.split("\n")[join - 1], /!game\.freeBoard/, "but not on the free board: /analysis/:gameId has a game id & is not an AI game");
});

/* ---------------------------------------------------------------- */
// Play Against A Bot
/* ---------------------------------------------------------------- */
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const tick = () => new Promise((resolve) => setTimeout(resolve));

/** A free board with a bot: bot.level is the menu's pick, bot.side the "You play" pick (the player's side), bot.answers what the server
 * answers next, bot.landed() lands the reply's slide */
function botBoard(level = 600, side = "w") {
	const bot = { level, side, asked: [], answers: [], slides: [], states: [], landed: null, dropped: 0 };
	const made = board({
		botLevel: () => bot.level,
		userSide: () => bot.side,
		askBot: async (fen, asked) => { bot.asked.push([fen, asked]); return bot.answers.shift(); },
		slide(move, onLanded) { bot.slides.push(move); bot.landed = onLanded; },
		dropSlide() { bot.dropped++; },
		onBot(state) { bot.states.push(state.kind); },
	});
	const move = (from, to, promotion) => { made.state.moveObj = { from, to, promotion }; made.free.freeMove(); };
	bot.states.length = 0; // THE START POSITION'S OWN NOTE: THE TESTS CHECK WHAT COMES AFTER IT
	return { ...made, bot, move };
}

test("with the bot off a board move sends nothing", async () => {
	const { free, bot, move, state } = botBoard(null);
	move("e2", "e4");
	await tick();
	assert.deepEqual(bot.asked, []);
	assert.deepEqual(bot.states, []);
	assert.equal(state.opposingMove, false);
	assert.equal(free.currentLine().index, 1);
});

test("a board move with a bot asks with the new position and its level, locks the board, then plays the reply", async () => {
	const { free, bot, move, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	assert.deepEqual(bot.asked, [[AFTER_E4, 600]]);
	assert.equal(state.opposingMove, true);
	assert.deepEqual(bot.states, ["thinking"]);
	await tick();
	assert.deepEqual(bot.slides, [{ from: "e7", to: "e5" }]);
	assert.equal(free.currentLine().index, 1, "not played until its slide lands");
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4", "e5"]);
	assert.equal(state.opposingMove, false);
	assert.equal(state.playerColor, "w");
	assert.deepEqual(bot.states, ["thinking", "played"]);
});

test("a step while the bot thinks drops its answer and unlocks the board", async () => {
	const { free, bot, move, state, step } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	step(0);
	assert.equal(state.opposingMove, false);
	await tick();
	assert.deepEqual(bot.slides, []);
	assert.equal(free.currentLine().index, 0);
	assert.deepEqual(bot.states, ["thinking", "idle"]);
});

test("a step while the reply slides drops it", async () => {
	const { free, bot, move, step } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	step(0);
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
	assert.equal(free.currentLine().index, 0);
	assert.deepEqual(bot.states, ["thinking", "idle"]);
});

test("a loaded position while the bot thinks drops its answer", async () => {
	const { free, bot, move, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	assert.equal(free.loadText("8/8/8/8/8/4k3/4p3/4K3 b - - 0 1"), true);
	await tick();
	assert.deepEqual(bot.slides, []);
	assert.deepEqual(sans(free.currentLine()), []);
	assert.equal(state.opposingMove, true); // BLACK, THE BOT'S SIDE, IS TO MOVE IN THE LOADED POSITION: ITS PIECES STAY LOCKED
	assert.equal(bot.states.at(-1), "waiting");
});

test("switching the bot while it thinks drops its answer and unlocks the board", async () => {
	const { free, bot, move, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	bot.level = null; // OFF
	free.botChanged();
	assert.equal(state.opposingMove, false);
	assert.equal(state.playerColor, "b");
	await tick();
	assert.deepEqual(bot.slides, []);
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
	assert.deepEqual(bot.states, ["thinking", "idle"]);
});

test("picking a bot while nothing is in flight only says so", () => {
	const { free, bot, state } = botBoard();
	free.botChanged();
	assert.deepEqual(bot.states, ["idle"]);
	assert.equal(state.opposingMove, false);
	assert.deepEqual(bot.asked, []);
});

test("no answer, a 429 or a move that isn't legal there keep the bot's pieces locked and say the bot couldn't move", async () => {
	for (const answer of [undefined, { status: 429, message: "Too many bot move requests." }, { status: 400, message: "Not a position" }, { status: 200 }, { status: 200, move: { from: "e2", to: "e4" } }]) {
		const { free, bot, move, state } = botBoard();
		bot.answers.push(answer);
		move("e2", "e4");
		await tick();
		assert.equal(state.opposingMove, true, JSON.stringify(answer));
		assert.equal(state.playerColor, "w");
		assert.deepEqual(bot.states, ["thinking", "failed"]);
		assert.deepEqual(bot.slides, []);
		assert.deepEqual(sans(free.currentLine()), ["e4"]);
		assert.equal(bot.asked.length, 1, "never asked again on its own");
	}
});

test("a request that throws is a bot that couldn't move", async () => {
	const bot = { states: [] };
	const { free, state } = board({ botLevel: () => 600, askBot: async () => { throw new Error("offline"); }, slide() { }, onBot(next) { bot.states.push(next.kind); } });
	state.moveObj = { from: "e2", to: "e4" };
	free.freeMove();
	await tick();
	assert.deepEqual(bot.states, ["idle", "thinking", "failed"]); // "idle": THE START POSITION'S NOTE
	assert.equal(state.opposingMove, true);
});

test("a promotion reply is played with the server's piece", async () => {
	const { free, bot, move } = botBoard();
	assert.equal(free.loadText("8/P6k/8/8/8/8/7p/K7 w - - 0 1"), true);
	bot.answers.push({ status: 200, move: { from: "h2", to: "h1", promotion: "q" } });
	move("a7", "a8", "q");
	await tick();
	bot.landed();
	const line = free.currentLine();
	assert.match(line.positions[line.index].fen, /^Q7\/7k\/8\/8\/8\/8\/8\/K6q w /);
});

test("a move that ends the game sends nothing and says the game is over", async () => {
	const { free, bot, move, state } = botBoard(600, "b");
	assert.equal(free.loadText("rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2"), true);
	move("d8", "h4"); // FOOL'S MATE
	await tick();
	assert.deepEqual(bot.asked, []);
	assert.deepEqual(bot.states, ["idle", "over"]); // THE LOAD'S NOTE, THEN "Game over", NOT THE LAST REPLY'S "Your move."
	assert.deepEqual(sans(free.currentLine()), ["Qh4#"]);
	assert.equal(state.opposingMove, true); // WHITE, THE BOT'S SIDE, IS MATED: NOTHING TO PICK UP
});

test("a clicked engine line, a loaded position and a step send nothing", async () => {
	const { free, bot, step } = botBoard();
	assert.equal(free.playLineMove({ from: "e2", to: "e4" }), true);
	assert.equal(free.loadText(AFTER_E4), true);
	step(0);
	await tick();
	assert.deepEqual(bot.asked, []);
	assert.deepEqual(bot.states, ["waiting", "waiting", "waiting"]); // ONLY NOTES: EACH POSITION HAS BLACK, THE BOT, TO MOVE (THE LOADED LINE STARTS AFTER e4)
});

test("the bot's reply is the player's cue to move again: their next move asks again", async () => {
	const { bot, move } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } }, { status: 200, move: { from: "b8", to: "c6" } });
	move("e2", "e4");
	await tick();
	bot.landed();
	move("g1", "f3");
	assert.equal(bot.asked.length, 2);
	assert.equal(bot.asked[1][1], 600);
	assert.match(bot.asked[1][0], / b KQkq - 1 2$/);
});

test("the note under the menu says what the bot is doing", () => {
	const t = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key]);
	assert.equal(botNoteText({ kind: "idle", name: null }, t), "You move both sides.");
	assert.equal(botNoteText({ kind: "failed", name: null }, t), "You move both sides.");
	assert.equal(botNoteText({ kind: "idle", name: "Pip", side: "b" }, t), "Pip plays Black and replies to each of your moves.");
	assert.equal(botNoteText({ kind: "idle", name: "Pip", side: "w" }, t), "Pip plays White and replies to each of your moves.");
	assert.equal(botNoteText({ kind: "thinking", name: "Pip" }, t), "Pip is thinking");
	assert.equal(botNoteText({ kind: "played", name: "Pip" }, t), "Your move.");
	assert.equal(botNoteText({ kind: "over", name: "Pip" }, t), "Game over");
	assert.equal(botNoteText({ kind: "failed", name: "Pip" }, t), "Pip couldn't move. Try again.");
	assert.equal(botNoteText({ kind: "waiting", name: "Pip" }, t), "Pip to move.");
});

test("a reply that is dropped gives the slide's landing back to the stepper", async () => {
	const { free, bot, move, step } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	step(0); // WHILE THE REPLY SLIDES
	assert.equal(bot.dropped, 1);
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	free.botChanged(); // WHILE THE NEXT ONE SLIDES
	assert.equal(bot.dropped, 2);
});

test("the bot's slide hands the landing back to the stepper before anything else, so the next step still lands", () => {
	const page = readSrc("js/gameplay/freeboard/index.js");
	const slide = functionSource(page, "slide");
	assert.match(slide, /stepLanding = onReadOnlySlide\(function \(\) \{\n\t\tgiveBackLanding\(\);/);
	assert.match(page, /dropSlide: giveBackLanding,/);
	assert.match(body("moves/board.js", "onReadOnlySlide"), /const before = readOnlyLanded;[\s\S]*return before;/);
});

test("a step already sliding when the bot answers wins: the reply is dropped, not played over it", async () => {
	const { free, bot, move, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	state.stepSlide = true; // BACK WAS PRESSED: ITS SLIDE LANDS ON THE STEPPER LATER
	await tick();
	assert.deepEqual(bot.slides, []);
	assert.deepEqual(bot.states, ["thinking", "waiting"]); // THE NOTE SAYS WHOSE TURN IT IS UNTIL THE STEP LANDS (stepped SAYS IT AGAIN)
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
});

test("switching the bot while its reply slides puts the board back on the line's position", async () => {
	const { free, bot, move, calls, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	const shown = calls.shown.length;
	free.botChanged();
	assert.equal(calls.shown.length, shown + 1, "the position is drawn again: the piece that was sliding goes back");
	assert.equal(calls.shown.at(-1), 1);
	assert.equal(state.opposingMove, true); // BLACK, THE BOT'S SIDE, IS TO MOVE: ITS PIECES STAY LOCKED
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
});

test("a reply that ends the game doesn't say it's your move", async () => {
	const { free, bot, move } = botBoard();
	assert.equal(free.loadText("rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2"), true);
	bot.answers.push({ status: 200, move: { from: "d8", to: "h4" } });
	move("g2", "g4");
	await tick();
	bot.landed();
	assert.deepEqual(bot.states, ["idle", "thinking", "over"]); // "idle": THE LOAD'S NOTE
});

/* ---------------------------------------------------------------- */
// The Bot Keeps Its Side
/* ---------------------------------------------------------------- */
test("after a failed reply the bot's pieces stay locked and a hand-played move for it is refused", async () => {
	const { free, bot, move, state, calls } = botBoard();
	bot.answers.push(undefined);
	move("e2", "e4");
	await tick();
	assert.equal(state.opposingMove, true);
	assert.equal(state.playerColor, "w");
	const refreshed = calls.refreshData;
	move("e7", "e5"); // ITS MOVE, PLAYED BY HAND
	assert.equal(calls.refreshData, refreshed + 1, "the board is put back");
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
	assert.equal(bot.asked.length, 1);
});

test("Try again asks for the same position after a failed reply", async () => {
	const { free, bot, move } = botBoard();
	bot.answers.push({ status: 429 }, { status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	free.botMoveNow();
	assert.deepEqual(bot.asked, [[AFTER_E4, 600], [AFTER_E4, 600]]);
	assert.equal(bot.states.at(-1), "thinking");
	await tick();
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4", "e5"]);
});

test("stepping back to the bot's turn waits for it, and Move makes it play", async () => {
	const { free, bot, move, step, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } }, { status: 200, move: { from: "c7", to: "c5" } });
	move("e2", "e4");
	await tick();
	bot.landed();
	step(1); // BACK: THE BOT'S REPLY IS UNDONE, ITS SIDE IS TO MOVE
	assert.equal(bot.states.at(-1), "waiting");
	assert.equal(bot.asked.length, 1, "a step never makes it move on its own");
	assert.equal(state.opposingMove, true, "its pieces stay locked");
	free.botMoveNow();
	await tick();
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4", "c5"]);
	step(0);
	assert.equal(bot.states.at(-1), "idle"); // THE PLAYER'S TURN
});

test("Move does nothing with the bot off, on the player's turn or while it thinks", async () => {
	const off = botBoard(null);
	off.free.botMoveNow();
	assert.deepEqual(off.bot.asked, []);
	const { free, bot, move } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	free.botMoveNow(); // THINKING
	assert.equal(bot.asked.length, 1);
	await tick();
	bot.landed();
	free.botMoveNow(); // THE PLAYER'S TURN
	assert.equal(bot.asked.length, 1);
});

test("Move plays the bot's White from the start when the player picked Black", () => {
	const { free, bot } = botBoard(600, "b");
	free.botMoveNow();
	assert.deepEqual(bot.asked, [[newLine().positions[0].fen, 600]]);
});

test("switching You play to Black makes the bot White", () => {
	const { free, bot, state } = botBoard();
	bot.side = "b";
	free.botChanged();
	assert.equal(bot.states.at(-1), "waiting");
	assert.equal(state.opposingMove, true);
	assert.equal(state.playerColor, "b");
});

test("picking a bot on its own turn waits and locks the board", () => {
	const { free, bot, move, state } = botBoard(null);
	move("e2", "e4");
	bot.level = 600;
	free.botChanged();
	assert.equal(bot.states.at(-1), "waiting");
	assert.equal(state.opposingMove, true);
	assert.equal(free.botToMove(), true);
});

test("switching You play while the reply slides drops it", async () => {
	const { free, bot, move, state } = botBoard();
	bot.answers.push({ status: 200, move: { from: "e7", to: "e5" } });
	move("e2", "e4");
	await tick();
	bot.side = "b";
	free.botChanged();
	assert.equal(bot.dropped, 1);
	bot.landed();
	assert.deepEqual(sans(free.currentLine()), ["e4"]);
	assert.equal(bot.states.at(-1), "idle"); // THE BOT (WHITE) ISN'T TO MOVE
	assert.equal(state.playerColor, "b");
});

test("with the bot off both sides move as before", () => {
	const { free, move, state } = botBoard(null);
	move("e2", "e4");
	assert.equal(state.playerColor, "b");
	assert.equal(state.opposingMove, false);
	assert.equal(free.botToMove(), false);
});
