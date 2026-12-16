/*
 *  premoveInput.test.js  --  chess frontend tests
 *	The premove input handlers loaded & run (input/index.js, input/keys.js choosePromotion): a click or a drag queues a premove, a click off
 *	the player's pieces or a right click cancels it, a pawn to the last rank opens the picker & the picked piece is queued with it.
 *	The page's neighbours are stubbed; the board (chess.js), the premove queue (premove/queue.js) & its rules are the real ones
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { Chess } = require("chess.js");
const { stubImportsOf } = require("../helpers/importStubs.js");
const { SRC } = require("../helpers/source.js");

const P = globalThis.__PREMOVE_INPUT = { game: {}, chess: new Chess(), slides: [], picked: [], refreshed: [] };
const QUEUE = pathToFileURL(path.join(SRC, "js/gameplay/premove/queue.js")).href;
const PREMOVE = `import queue from "${QUEUE}"; const P = globalThis.__PREMOVE_INPUT;
	const premove = queue.createPremove({ game: P.game, chessInst: new Proxy({}, { get: (t, name) => (...args) => P.chess[name](...args) }), startSlide: (from, to) => P.slides.push([from, to]) });
	export const canPremoveNow = premove.canPremoveNow, queuePremove = premove.queuePremove, clearPremove = premove.clearPremove, firePremove = premove.firePremove;`;
const STATE = "const P = globalThis.__PREMOVE_INPUT; export const game = P.game; export const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };"
	+ " export const validateState = new Proxy({}, { get: () => () => null }); export const chessInst = new Proxy({}, { get: (t, name) => (...args) => P.chess[name](...args) });";

stubImportsOf("/gameplay/input/index.js", {
	"../state/index.js": STATE,
	"../renderer/index.js": "export const VIEWS = { TWO_D: '2d', THREE_D: '3d' }; export function currentView() { return '2d'; } export function squareUnder3D() { return null; } export function isCameraGesture() { return false; } export function monitorState3D() { return null; }",
	"../moves/index.js": "export async function validateMove() { globalThis.__PREMOVE_INPUT.sent = true; }",
	"../moves/board.js": "export function refreshData(r) { globalThis.__PREMOVE_INPUT.refreshed.push(r); } export function startSlide() {}",
	"../menu/index.js": "export function closeMenu() { globalThis.__PREMOVE_INPUT.game.menuToggled = false; }",
	"../premove/index.js": PREMOVE,
	"./keys.js": "const P = globalThis.__PREMOVE_INPUT; export const remoteNavBox = null; export async function choosePromotion(type) { P.picked.push(type); } export function holdPremovePromotion(move) { P.game.premovePromotion = { from: move.from, to: move.to }; }",
	"../draw/trays.js": "export function trayNudge() { return 0; }",
});
stubImportsOf("/gameplay/input/keys.js", {
	"../state/index.js": STATE + " export const OVERRIDE_REMOTE_ONLY = false;",
	"../renderer/index.js": "export function isCameraGesture() { return false; } export function onCardPick() {}",
	"../moves/index.js": "export async function validateMove() { globalThis.__PREMOVE_INPUT.sent = true; }",
	"../moves/board.js": "export function refreshData(r) { globalThis.__PREMOVE_INPUT.refreshed.push(r); }",
	"../menu/index.js": "export function openMenu() {}",
	"../../pages/utils/nav.js": "export function menuItems() { return []; } export function itemForKey() { return null; } export function typedIn() { return false; }",
	"../premove/index.js": PREMOVE,
	"./index.js": "export function handleCanvasClick() {}",
});

global.window = { addEventListener() { }, removeEventListener() { } };
global.document = { body: { classList: { contains: () => false } }, getElementById: () => null };
const input = require("../../src/js/gameplay/input/index.js");
const { choosePromotion } = require("../../src/js/gameplay/input/keys.js");

const SIZE = 10; // A SQUARE IS 10 PIXELS, THE BOARD AT 0, 0: A POINTER AT A SQUARE'S MIDDLE IS (column * 10 + 5, row * 10 + 5)

/** The tiles the 2D board drew from this position (white at the bottom): row by row on screen, each with its square & own place */
function drawnTiles(chess) {
	return chess.board().flat().map((piece, index) => ({ ...(piece || {}), x: index % 8, y: Math.floor(index / 8), originX: index % 8, originY: Math.floor(index / 8), isHovering: false, isClicked: false, isMousedown: false }));
}

/** White's page on black's turn (a premove may be queued) after loading this position */
function page(fen, changes = {}) {
	P.chess = new Chess(fen);
	for (const key of Object.keys(P.game)) { delete P.game[key]; }
	Object.assign(P.game, { playerColor: "w", opponentColor: "b", viewColor: "w", tiles: drawnTiles(P.chess), premove: null, premovePromotion: null,
		menuToggled: false, opposingMove: true, currSlide: false, currPromotion: false, clickedTile: false, mousedownTile: false, annotations: [],
		tileWidth: SIZE, tileHeight: SIZE, xBoardOff: 0, yBoardOff: 0, response: { state: "OPEN" }, refresh: false }, changes);
	P.slides = []; P.picked = []; P.refreshed = []; P.sent = false;
}

function at(square, button = 0) {
	const column = square.charCodeAt(0) - 97, row = 8 - Number(square[1]);
	return { clientX: column * SIZE + 5, clientY: row * SIZE + 5, button, preventDefault() { }, stopPropagation() { } };
}

/** A quick click as the page gets it: the mouse moves there, goes down, comes up & the click follows */
async function click(square) {
	const e = at(square);
	input.handleMouseMove(e);
	await input.handleMouseDown(e);
	await input.handleMouseUp(e);
	await input.handleCanvasClick(e);
}

const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

beforeEach(() => page(AFTER_E4));

test("on the opponent's turn a click on a piece then a square queues the premove, nothing is sent", async () => {
	await click("g1");
	assert.equal(P.game.clickedTile.square, "g1", "picked up");
	await click("f3");
	assert.deepEqual(P.game.premove, { from: "g1", to: "f3" });
	assert.equal(P.sent, false);
	assert.deepEqual(P.slides, []);
	assert.equal(P.game.clickedTile, false, "put back down");
});

test("a drag let go on a square queues the premove", async () => {
	input.handleMouseMove(at("g1"));
	await input.handleMouseDown(at("g1"));
	P.game.tiles[62].isClicked = true; // THE FRAMES OF A HELD PRESS MAKE IT A DRAG (draw/index.js handleDragHold)
	input.handleMouseMove(at("f3"));
	await input.handleMouseUp(at("f3"));
	P.game.tiles[62].isHovering = true; // THE HELD PIECE FOLLOWS THE POINTER, SO IT IS THE HOVERED ONE WHEN THE CLICK COMES
	await input.handleCanvasClick(at("f3"));
	assert.deepEqual(P.game.premove, { from: "g1", to: "f3" });
});

test("a click with nothing in hand on an empty square or an opponent's piece cancels the queued premove", async () => {
	for (const square of ["e5", "e7"]) {
		page(AFTER_E4, { premove: { from: "g1", to: "f3" } });
		await input.handleCanvasClick(at(square));
		assert.equal(P.game.premove, null, square);
	}
});

test("a click on one of the player's pieces picks it up and keeps the queued premove", async () => {
	page(AFTER_E4, { premove: { from: "g1", to: "f3" } });
	await click("d2");
	assert.deepEqual(P.game.premove, { from: "g1", to: "f3" });
	assert.equal(P.game.clickedTile.square, "d2");
});

test("a click on the piece that just moved, while its move saves, keeps the queued premove", async () => {
	page("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { moveSaving: true, premove: { from: "g1", to: "f3" } });
	P.chess.move("e4"); // THE DRAWN BOARD TAKES THE MOVE (validateMove), THE TILES STAY UNTIL THE SERVER ANSWERS: e4'S TILE IS STILL EMPTY
	assert.equal(P.game.tiles[36].type, undefined);
	await input.handleCanvasClick(at("e4"));
	assert.deepEqual(P.game.premove, { from: "g1", to: "f3" });
});

test("a right click cancels the queued premove and draws no mark; with the menu open it stays", async () => {
	page(AFTER_E4, { premove: { from: "g1", to: "f3" } });
	await input.handleMouseDown(at("e5", 2));
	await input.handleMouseUp(at("e5", 2));
	assert.equal(P.game.premove, null);
	assert.deepEqual(P.game.annotations, []);
	page(AFTER_E4, { premove: { from: "g1", to: "f3" }, menuToggled: true });
	await input.handleMouseUp(at("e5", 2));
	assert.deepEqual(P.game.premove, { from: "g1", to: "f3" });
});

test("a pawn premoved to the last rank opens the picker and the piece picked is queued with it", async () => {
	page("1k6/P7/8/8/8/8/8/K7 b - - 0 1", { premove: { from: "a1", to: "b1" } });
	await click("a7");
	await click("a8");
	assert.equal(P.game.currPromotion, true, "the picker opens");
	assert.deepEqual(P.game.premovePromotion, { from: "a7", to: "a8" });
	assert.equal(P.game.premove, null, "the new premove replaces the queued one");
	await choosePromotion("r");
	assert.deepEqual(P.game.premove, { from: "a7", to: "a8", promotion: "r" });
	assert.equal(P.game.currPromotion, false);
	assert.equal(P.game.premovePromotion, null);
	assert.equal(P.sent, false, "the player's move is never sent");
});

test("the picker's piece queues nothing once the opponent's move has landed and it is the player's turn", async () => {
	page("1k6/P7/8/8/8/8/8/K7 w - - 0 1", { currPromotion: true, premovePromotion: { from: "a7", to: "a8" }, opposingMove: false });
	await choosePromotion("q");
	assert.equal(P.game.premove, null);
	assert.equal(P.game.currPromotion, false);
	assert.equal(P.sent, false);
});
