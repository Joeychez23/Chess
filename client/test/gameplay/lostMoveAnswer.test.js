/*
 *  lostMoveAnswer.test.js  --  chess frontend tests
 *	A move the server saved but whose answer was lost (#640): the page catches up on the saved game instead of freezing on the old board.
 *	A friend's landed move whose read fails goes back to the old board with its old facing (issue 670)
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");
const { readSrc, functionSource } = require("../helpers/source.js");

/* ---- opponent.js on stubs ---- */

const S = globalThis.__LOST_MOVE = { game: {}, reads: [], loaded: [], slides: [], retries: [], over: [], refreshed: [], inFlight: false, duringRead: null };
const STUBS = {
	"../state/index.js": "const S = globalThis.__LOST_MOVE; export const game = S.game, chessInst = { move: () => ({ san: 'Nf3' }) }, validateState = { load() {}, get: () => ({ color: 'b', type: 'p' }), move() {} };",
	"../validate/index.js": "const S = globalThis.__LOST_MOVE; export async function getGame() { S.duringRead?.(); return S.reads.shift(); }",
	"../utils/index.js": "export function lastMoveBy() {}",
	"../menu/offers.js": "const S = globalThis.__LOST_MOVE; export function showGameOver(read) { S.over.push(read); } export function syncDrawOffer() {} export async function loadTakeback(read) { S.loaded.push(read); }",
	"../../i18n/index.js": "export const t = (text) => text;",
	"../status/index.js": "export const MESSAGE_TIME = 1; export function showStatus() {} export function clearStatus() {} export function showRetry(...args) { globalThis.__LOST_MOVE.retries.push(args); }",
	"../status/answer.js": "export function noAnswer(r) { return !r; }",
	"../movelist/index.js": "export function addMove() {} export function showOpening() {}",
	"../premove/index.js": "export function firePremove() {}",
	"../premove/clicks.js": "export function dropPremovePicker() {}",
	"./facing.js": "export function trackMove(response) { response.w_knight = 'tracked'; }", // THE LISTS CHANGE IN PLACE, AS THE REAL ONE DOES
	"./board.js": "const S = globalThis.__LOST_MOVE; export function startSlide(from, to) { S.slides.push([from, to]); } export function playMoveSound() {} export function refreshData(response) { S.refreshed.push(response); } export function moveInFlight() { return S.inFlight; }",
};
const IS_OPPONENT = (url) => url && url.endsWith("/gameplay/moves/opponent.js");
registerHooks({
	resolve: (specifier, context, next) => (IS_OPPONENT(context.parentURL) && STUBS[specifier]
		? { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true } : next(specifier, context)),
	load: (url, context, next) => {
		const out = next(url, context);
		if (!IS_OPPONENT(url)) { return out; }
		const source = String(out.source).replace(/const (\{[^}]*\}) = require\(("[^"]+")\);/g, "import $1 from $2;"); // ESM CAN'T require
		return { ...out, format: "module", source };
	},
});
const { checkOpponentMove, updateOpponentStateSlide } = require("../../src/js/gameplay/moves/opponent.js");

const OLD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const SAVED = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const read = (board) => ({ status: 200, state: "OPEN", game_board: board, prev_move: ["e2", "e4"], takebacks_left: 3 });

beforeEach(() => {
	for (const key of Object.keys(S.game)) { delete S.game[key]; }
	Object.assign(S.game, { response: read(OLD), opposingMove: false, gameOver: false });
	S.retries = []; S.over = []; S.reads = []; S.loaded = []; S.slides = []; S.refreshed = []; S.inFlight = false; S.duringRead = null;
});

test("the player's own move was saved but its answer was lost: the saved game is loaded", async () => {
	const saved = read(SAVED);
	S.reads.push(saved);
	await checkOpponentMove();
	assert.deepEqual(S.loaded, [saved]);
	assert.deepEqual(S.slides, [], "not slid in as the opponent's move");
});

test("the server has the same board: nothing is loaded", async () => {
	S.reads.push(read(OLD));
	await checkOpponentMove();
	assert.deepEqual(S.loaded, []);
});

test("a game that ended without a move shows its result once, & not again once it's over", async () => {
	const ended = { ...read(OLD), state: "CLOSED" };
	S.reads.push(ended, ended);
	await checkOpponentMove();
	assert.deepEqual(S.over, [ended]);
	S.game.gameOver = true;
	await checkOpponentMove();
	assert.deepEqual(S.over, [ended]);
	assert.deepEqual(S.loaded, []);
});

test("on the opponent's turn a new board is still their move sliding in", async () => {
	S.game.opposingMove = true;
	S.reads.push(read(SAVED));
	await checkOpponentMove();
	assert.deepEqual(S.loaded, []);
	assert.deepEqual(S.slides, [["e2", "e4"]]);
});

test("a read that comes back while the player's next move is sliding or saving is dropped, not slid in as the opponent's", async () => {
	S.game.opposingMove = true; // LOCKED FOR THE PLAYER'S OWN MOVE
	S.inFlight = true;
	S.reads.push(read(SAVED));
	await checkOpponentMove();
	assert.deepEqual(S.slides, []);
	assert.deepEqual(S.loaded, []);
});

test("a read that started before the game changed is dropped", async () => {
	S.game.opposingMove = true;
	S.duringRead = () => { S.game.response = read(SAVED); }; // THE PLAYER'S MOVE WAS SAVED WHILE THE READ WAS OUT
	S.reads.push(read(SAVED));
	await checkOpponentMove();
	assert.deepEqual(S.slides, []);
	assert.deepEqual(S.loaded, []);
});

test("no answer asks again through the retry row, a refusal doesn't", async () => {
	S.reads.push(undefined);
	await checkOpponentMove();
	assert.equal(S.retries.length, 1);
	assert.equal(S.retries[0][0], "server");
	assert.equal(S.retries[0][2], checkOpponentMove);
	S.reads.push({ status: 404 });
	await checkOpponentMove();
	assert.equal(S.retries.length, 1);
});

test("a friend's move that landed but whose read fails goes back to the old board, facing the way it did", async () => {
	const before = { ...read(OLD), w_knight: '[{"from":null,"to":"g1"}]' };
	Object.assign(S.game, { response: before, opponentColor: "w", ai: false, moveObj: { from: "g1", to: "f3" }, tiles: [{}] });
	S.reads.push(undefined); // NO ANSWER
	await updateOpponentStateSlide(0);
	assert.equal(S.game.response.w_knight, '[{"from":null,"to":"g1"}]', "the knight's entry is still on g1");
	assert.deepEqual(S.refreshed, [S.game.response]);
	assert.equal(S.game.opposingMove, true, "still their turn");
	assert.equal(S.retries.length, 1);
});

/* ---- moves/index.js: a failed move checks the server ---- */

test("a failed move asks for the saved game after going back to the old board, with or without an answer", () => {
	const failed = functionSource(readSrc("js/gameplay/moves/index.js"), "moveFailed");
	const reset = failed.indexOf("refreshData(game.revert)");
	const check = failed.indexOf("checkOpponentMove()");
	assert.notEqual(check, -1, "it checks the server");
	assert.ok(check > reset, "after the old board is back");
	assert.doesNotMatch(failed, /if \(noAnswer\(response\)\) \{ checkOpponentMove/, "a refusal checks too: the board may be behind the server's");
});
