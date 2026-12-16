/*
 *  premoveFlow.test.js  --  chess frontend tests
 *	Premoves (gameplay/premove/queue.js): the one queued move, when it may be queued & what happens to it when the opponent's move lands
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { createPremove } = require("../../src/js/gameplay/premove/queue.js");

/** A white player's page after these moves, with the queue wired to it */
function page(moves, changes = {}) {
	const chessInst = new Chess();
	for (const move of moves) { chessInst.move(move); }
	const game = { playerColor: "w", premove: null, moveObj: null, opposingMove: false, tiles: [], refresh: false, ...changes };
	const slides = [];
	return { game, chessInst, slides, ...createPremove({ game, chessInst, startSlide: (from, to) => slides.push([from, to]) }) };
}

test("queueing keeps one move, a second replaces it", () => {
	const { game, queuePremove } = page(["e4"]);
	queuePremove({ from: "g1", to: "f3" });
	assert.deepEqual(game.premove, { from: "g1", to: "f3" });
	queuePremove({ from: "d2", to: "d4" });
	assert.deepEqual(game.premove, { from: "d2", to: "d4" });
	assert.equal(game.refresh, true);
});

test("a premove may be queued on the opponent's turn with the menu closed", () => {
	assert.equal(page(["e4"]).canPremoveNow(), true);
	assert.equal(page([]).canPremoveNow(), false); // THE PLAYER'S TURN
	assert.equal(page(["e4"], { menuToggled: true }).canPremoveNow(), false);
	assert.equal(page(["e4"], { gameOver: true }).canPremoveNow(), false);
	assert.equal(page(["e4"], { response: { state: "CLOSED" } }).canPremoveNow(), false);
	assert.equal(page(["e4"], { readOnly: true }).canPremoveNow(), false);
	assert.equal(page(["e4"], { cardGame: { startColor: "w" } }).canPremoveNow(), false);
	assert.equal(page(["e4"], { boardReset: true }).canPremoveNow(), false);
	assert.equal(page(["e4"], { tiles: [{ isSliding: true, color: "w" }] }).canPremoveNow(), false); // THE PLAYER'S OWN PIECE IS STILL SLIDING
	assert.equal(page(["e4"], { tiles: [{ isSliding: true, color: "b" }] }).canPremoveNow(), true); // THE OPPONENT'S MOVE IS SLIDING IN
	assert.equal(page(["e4"], { tiles: [{ isSliding: true, color: "w" }], moveSaving: true }).canPremoveNow(), true); // THE PLAYER'S MOVE LANDED & IS BEING SAVED (ITS TILE KEEPS isSliding UNTIL THE SERVER ANSWERS)
});

test("nothing is queued on a puzzle: the opponent's move there never plays a premove", () => {
	assert.equal(page(["e4"], { puzzle: true }).canPremoveNow(), false);
	assert.equal(page(["e4"], { puzzle: false }).canPremoveNow(), true);
});

test("the analysis board never queues a premove", () => {
	assert.equal(page(["e4"], { freeBoard: true }).canPremoveNow(), false);
});

test("it fires when the opponent's move made it the player's turn", () => {
	const { game, slides, queuePremove, firePremove } = page(["e4", "e5"]);
	queuePremove({ from: "g1", to: "f3" });
	firePremove();
	assert.equal(game.premove, null);
	assert.deepEqual(game.moveObj, { from: "g1", to: "f3", typed: true });
	assert.equal(game.opposingMove, true);
	assert.deepEqual(slides, [["g1", "f3"]]);
});

test("an illegal premove is dropped without a slide or a message", () => {
	const { game, slides, queuePremove, firePremove } = page(["e4", "e5"]);
	queuePremove({ from: "a1", to: "a4" });
	firePremove();
	assert.equal(game.premove, null);
	assert.deepEqual(slides, []);
	assert.equal(game.opposingMove, false);
	assert.equal(game.moveObj, null);
});

test("it does not fire into a finished game, a loading board, an open promotion picker or a slide in progress", () => {
	const blocks = [{ gameOver: true }, { response: { state: "CLOSED" } }, { boardReset: true }, { currPromotion: true }, { currSlide: true }, { readOnly: true }, { cardGame: {} }];
	for (const block of blocks) {
		const { game, slides, queuePremove, firePremove } = page(["e4", "e5"], block);
		queuePremove({ from: "g1", to: "f3" });
		firePremove();
		assert.deepEqual(slides, [], JSON.stringify(block));
		assert.equal(game.premove, null, JSON.stringify(block));
	}
});

test("it does not fire while it's still the opponent's turn", () => {
	const { game, slides, queuePremove, firePremove } = page(["e4"]);
	queuePremove({ from: "g1", to: "f3" });
	firePremove();
	assert.deepEqual(slides, []);
	assert.equal(game.premove, null);
});

test("a promotion premove fires with its piece and never opens the picker", () => {
	const chessInst = new Chess("8/P7/8/8/8/8/8/k6K w - - 0 1");
	const game = { playerColor: "w", premove: null, moveObj: null, opposingMove: false, currPromotion: false, tiles: [] };
	const { queuePremove, firePremove } = createPremove({ game, chessInst, startSlide() { } });
	queuePremove({ from: "a7", to: "a8", promotion: "q" });
	firePremove();
	assert.deepEqual(game.moveObj, { from: "a7", to: "a8", promotion: "q", typed: true });
	assert.equal(game.currPromotion, false);
});

test("clearing throws the queued move away, and is nothing when there is none", () => {
	const { game, queuePremove, clearPremove } = page(["e4"]);
	clearPremove();
	assert.equal(game.refresh, false);
	queuePremove({ from: "g1", to: "f3" });
	game.refresh = false;
	clearPremove();
	assert.equal(game.premove, null);
	assert.equal(game.refresh, true);
});

/* ---- where the page throws it away & plays it: read from the source (these functions need the page) ---- */

const { readSrc, functionSource, cutFunction } = require("../helpers/source.js");

/** A top-level function's text in a gameplay file, from its function keyword */
const body = (file, name) => functionSource(readSrc(`js/gameplay/${file}`), name);

test("a new board, the end of the game and a refused move each throw the premove away", () => {
	assert.match(body("moves/index.js", "setInitialData"), /clearPremove\(\)/);
	assert.match(body("moves/index.js", "moveFailed"), /clearPremove\(\)/);
	assert.match(body("menu/offers.js", "showGameOver"), /clearPremove\(\)/);
	assert.match(body("menu/endGame.js", "handleRestart"), /clearPremove\(\)/);
	assert.match(body("menu/endGame.js", "loadRematch"), /clearPremove\(\)/);
});

test("the opponent's move landing plays the premove a tick later", () => {
	const landing = body("moves/opponent.js", "updateOpponentStateSlide");
	assert.match(landing, /setTimeout\(firePremove\)/);
	const back = landing.indexOf("game.opposingMove = false;\n\t\trefreshData(game.response);");
	assert.notEqual(back, -1, "the board goes back to the player");
	assert.ok(landing.indexOf("setTimeout(firePremove)") > back, "after the board is the player's again");
});

/** The text between two anchors in a function body, each anchor checked so the test fails if it disappears */
function between(text, start, end) {
	const from = text.indexOf(start);
	assert.notEqual(from, -1, `${start} is there`);
	const to = text.indexOf(end, from);
	assert.notEqual(to, -1, `${end} is there`);
	return text.slice(from, to);
}

test("a premove's picker never touches the player's move: its branch is the held premove, not the turn", () => {
	const choose = body("input/keys.js", "choosePromotion");
	assert.doesNotMatch(choose, /if \(canPremoveNow\(\)\)/);
	assert.match(between(choose, "promotionPick(held", "game.moveObj"), /return;/);
	assert.match(body("input/keys.js", "holdPremovePromotion"), /game\.premovePromotion = \{/);
	assert.doesNotMatch(readSrc("js/gameplay/input/keys.js"), /let premovePromotion/);
});

test("the held premove promotion is forgotten when its picker closes or a new board loads", () => {
	assert.match(body("moves/board.js", "refreshData"), /game\.premovePromotion = null/);
	assert.match(body("moves/index.js", "putDownPremove"), /game\.premovePromotion = null/); // THE MENU OPENING
	assert.match(body("moves/index.js", "setInitialData"), /game\.premovePromotion = null/);
	assert.match(body("input/keys.js", "choosePromotion"), /game\.premovePromotion = null/);
	// THE OPPONENT'S MOVE STARTS LANDING: THE PICKER CLOSES BEFORE THE MOVE IS PLAYED ON THE BOARD
	assert.match(between(body("moves/opponent.js", "updateOpponentStateSlide"), "try {", "chessInst.move(game.moveObj)"), /game\.premovePromotion = null; game\.currPromotion = false;/);
});

test("a board that won't load still closes the picker and puts the held piece down", () => {
	const game = { clickedTile: { square: "e2" }, mousedownTile: { square: "e2" }, currPromotion: true, premovePromotion: { from: "a7", to: "a8" }, currSlide: true, slideStart: true, refresh: false };
	const scope = { game, chessInst: { load() { throw new Error("malformed FEN"); } }, setTiles: () => ["new tiles"], console: { log() { } } };
	const refreshData = new Function(...Object.keys(scope), `return ${cutFunction(readSrc("js/gameplay/moves/board.js"), "refreshData")}`)(...Object.values(scope));
	const response = { game_board: "not a board" };
	assert.equal(refreshData(response), response);
	assert.deepEqual(game, { clickedTile: false, mousedownTile: false, currPromotion: false, premovePromotion: null, currSlide: false, slideStart: false, refresh: true,
		tiles: ["new tiles"], availableMovesData: { piece: null, square: null } });
});

test("the player's move puts every piece down before it's saved, and an AI game's new tiles hold nothing", () => {
	const validate = body("moves/index.js", "validateMove");
	const beforeSave = between(validate, "chessInst.move(moveObj)", "await validate(");
	assert.match(beforeSave, /isClicked = false/);
	assert.match(beforeSave, /isHovering = false/); // THE SQUARE IT LANDED ON KEEPS THE TAP'S HOVER, WHICH DIMMED THE PIECE UNTIL THE SAVE CAME BACK
	assert.match(beforeSave, /game\.clickedTile = false/);
	assert.match(beforeSave, /game\.mousedownTile = false/);
	const ai = between(validate, "game.tiles = await setTiles();", "game.aiTimer");
	assert.match(ai, /game\.clickedTile = false/);
	assert.match(ai, /game\.mousedownTile = false/);
});

test("a move that throws after it's sent throws the premove away", () => {
	const validate = body("moves/index.js", "validateMove");
	const last = validate.lastIndexOf("} catch (err) {");
	assert.notEqual(last, -1);
	assert.match(validate.slice(last), /clearPremove\(\)/);
});

test("only the player's own-turn moves take the revert copy, never a premove's click", () => {
	const click = body("input/index.js", "handleCanvasClick");
	const sets = [...click.matchAll(/game\.revert = game\.response/g)].map((match) => match.index);
	assert.equal(sets.length, 2);
	for (const at of sets) {
		const gate = click.lastIndexOf("canPremoveNow()", at);
		assert.notEqual(gate, -1);
		assert.ok(click.startsWith("canPremoveNow()) { return dropPremove(", gate), "after the premove's drop returned");
	}
});

test("a right click cancels the premove only with the menu closed", () => {
	assert.match(body("input/index.js", "handleMouseUp"), /if \(game\.premove && !game\.menuToggled\)/);
});

test("every start of the opponent's slide closes a premove's open picker first", () => {
	// A FRIEND'S MOVE (THE SOCKET, THE DEADLINE CHECK, A RECONNECT'S CATCH-UP & THE RETRY ALL GO THROUGH checkOpponentMove)
	assert.match(between(body("moves/opponent.js", "checkOpponentMove"), "validateState.move(game.moveObj)", "startSlide(game.moveObj.from"), /dropPremovePicker\(game\);/);
	// THE AI'S MOVE (THE RENDER LOOP'S playAi)
	assert.match(between(body("index.js", "startAiSlide"), "await playAi(", "startSlide(game.moveObj.from"), /dropPremovePicker\(game\);/);
});

test("opening a premove's picker throws the queued premove away, and it never opens while the opponent's move slides in", () => {
	const picker = between(body("input/index.js", "dropPremove"), 'if (drop === "picker")', "game.currPromotion = true;");
	assert.match(picker, /clearPremove\(\);/);
	assert.match(picker, /if \(opponentSliding\(game\.tiles, game\.playerColor\)\) \{ return; \}/);
	assert.ok(picker.indexOf("clearPremove();") < picker.indexOf("opponentSliding("), "the old premove goes even when the picker can't open");
	assert.ok(picker.indexOf("opponentSliding(") < picker.indexOf("holdPremovePromotion(move)"), "nothing is held for a picker that doesn't open");
});

test("while the server picks the AI's move the board still draws what the player does, and asks for no second move", () => {
	const loop = body("index.js", "renderLoop");
	const waiting = loop.slice(loop.indexOf("if (aiThinking) {"), loop.indexOf("try {"));
	assert.notEqual(loop.indexOf("if (aiThinking) {"), -1, "the loop still checks for a move being picked");
	assert.match(waiting, /drawBoard\(\)/); // A PIECE PICKED UP FOR A PREMOVE, ITS SQUARES & THE QUEUED PREMOVE'S HIGHLIGHT
	assert.match(waiting, /return;/); // NEVER ON TO startAiSlide AGAIN
	assert.doesNotMatch(waiting, /startAiSlide\(\)/);
});
