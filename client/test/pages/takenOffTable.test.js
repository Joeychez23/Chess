/*
 *  takenOffTable.test.js  --  chess frontend tests
 *	The taken pieces in the board-on-the-left layout (gameplay/draw/taken.js): with body.boardLeft the table has no trays & no +N
 *	(the panel's player rows show them), & the promotion picker is drawn on the board, a column down from the promotion square over a
 *	walnut veil. Outside the layout the trays are as before. taken.js mixes require & export: a load hook turns its require lines
 *	into imports & a resolve hook swaps every neighbour for a data: module that records through globalThis.__TAKEN
 *
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { registerHooks } = require("node:module");

const TARGET = pathToFileURL(path.join(__dirname, "../../src/js/gameplay/draw/taken.js")).href;
const G = globalThis.__TAKEN = { log: [], game: {}, lead: 0, boardLeft: false };
G.ctx = new Proxy({}, {
	get: (t, prop) => (...args) => G.log.push(["ctx." + String(prop), ...args]),
	set: (t, prop, value) => { G.log.push(["ctx." + String(prop) + "=", value]); return true; },
});
globalThis.document = { body: { classList: { contains: (name) => name === "boardLeft" && G.boardLeft } }, getElementById: () => null };
globalThis.getComputedStyle = (element) => ({ getPropertyValue: (name) => element === globalThis.document.body && name === "--walnut" ? " #23160e" : "" });

const SPRITES = ["wFrontKingImg", "wFrontQueenImg", "wFrontBishopBlackSqImg", "wRightKnightImg", "wFrontRookImg", "wFrontPawnImg",
	"wFrontKingShdw", "wFrontQueenShdw", "wFrontBishopShdw", "wRightKnightShdw", "wFrontRookShdw", "wFrontPawnShdw",
	"bFrontKingImg", "bFrontQueenImg", "bFrontBishopWhiteSqImg", "bRightKnightImg", "bFrontRookImg", "bFrontPawnImg",
	"bFrontKingShdw", "bFrontQueenShdw", "bFrontBishopShdw", "bRightKnightShdw", "bFrontRookShdw", "bFrontPawnShdw"];
const STUBS = {
	"../state/index.js": "const G = globalThis.__TAKEN; export const game = G.game; export const ctx = G.ctx; export const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0 }) }; export const EVAL_BAR_ROOM = 20;",
	"../utils/index.js": `const G = globalThis.__TAKEN;
		export function countStartPieces() { return { w: { king: 1, queen: 1, bishop: 2, knight: 2, rook: 2, pawn: 8 } }; }
		export function materialDiff() { return G.lead; }
		export function squareToTile(square, viewColor) { const file = square.charCodeAt(0) - 97, rank = Number(square[1]); return viewColor == 'b' ? { x: 7 - file, y: rank - 1 } : { x: file, y: 8 - rank }; }`,
	"../images/index.js": "export const images = new Proxy({}, { get: (t, n) => ({ image: { src: 'url:' + String(n) } }) });",
	"../sprites/index.js": SPRITES.map((name) => `export const ${name} = ${JSON.stringify(name)};`).join(" "),
	"../animate/index.js": "export function trayNudge() { return 0; }",
	"../input/pickerHit.js": "const G = globalThis.__TAKEN; export function pickerRowShift() { G.log.push(['pickerRowShift']); return 0; }",
};

registerHooks({
	resolve: (specifier, context, next) => {
		if (context.parentURL === TARGET && STUBS[specifier]) return { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true };
		return next(specifier, context);
	},
	load: (url, context, next) => {
		if (url !== TARGET) return next(url, context);
		const out = next(url, { ...context, format: "module" });
		const source = String(out.source).replace(/const (\{[^}]*\}) = require\(("[^"]+")\);/g, "import $1 from $2;");
		return { ...out, format: "module", source };
	},
});

const { setTakenPieceArr, renderTakenPieces, trayImageUrl } = require(path.join(__dirname, "../../src/js/gameplay/draw/taken.js"));

/** A wide 2D page with the eval bar shown, white to view & play */
function reset(extra = {}) {
	G.log.length = 0;
	G.lead = 0;
	for (const k of Object.keys(G.game)) delete G.game[k];
	Object.assign(G.game, {
		viewColor: "w", playerColor: "w", opponentColor: "b", widthGreater: true, evalBarShown: true, portraitBoard: false, currPromotion: false,
		tileWidth: 80, tileHeight: 70, xBoardOff: 100, yBoardOff: 50, xPieceOffset: 10, yPieceOffset: 8, tileX: -1, tileY: -1,
		startPieceCount: { w: { king: 1, queen: 1, bishop: 2, knight: 2, rook: 2, pawn: 8 }, b: { king: 1, queen: 1, bishop: 2, knight: 2, rook: 2, pawn: 8 } },
		wPieceCount: { king: 1, queen: 0, bishop: 2, knight: 1, rook: 2, pawn: 5 }, bPieceCount: { king: 1, queen: 1, bishop: 1, knight: 2, rook: 2, pawn: 8 },
	}, extra);
}
const drawn = () => G.log.filter(([call]) => call === "ctx.drawImage" || call === "ctx.fillText" || call === "ctx.fillRect");

test("setTakenPieceArr lists taken kings, queens, bishops, knights & rooks, never pawns", () => {
	reset();
	assert.deepEqual(setTakenPieceArr("w").map((p) => p.type), ["q", "n"]);
	assert.deepEqual(setTakenPieceArr("b").map((p) => p.type), ["b"]);
});

test("in the board-on-the-left layout the table has no taken pieces & no +N", () => {
	reset();
	G.boardLeft = true;
	G.lead = 4;
	const taken = setTakenPieceArr("w");
	renderTakenPieces(taken, "b", []);
	renderTakenPieces(setTakenPieceArr("b"), "w", []);
	assert.deepEqual(G.log, []);
	assert.equal(taken[0].x, undefined); // NO TRAY SQUARE: THE RESTART SLIDE HAS NO TRAY PIECE TO MOVE
});

test("outside the layout the wide trays & the +N are drawn as before", () => {
	reset();
	G.boardLeft = false;
	G.lead = 4;
	const taken = setTakenPieceArr("w");
	renderTakenPieces(taken, "w", []);
	assert.deepEqual(taken.map((p) => [p.x, p.y]), [[-2, 6], [-3, 6]]);
	assert.equal(drawn().filter(([call]) => call === "ctx.drawImage").length, 4);
	const plus = drawn().find(([call]) => call === "ctx.fillText");
	assert.equal(plus[1], "+4");
	assert.equal(plus[2], (-4 + 0.5) * 80 + 100 - 20); // THE EVAL BAR'S SHIFT
});

for (const [viewColor, to, column] of [["w", "e8", 4], ["b", "e1", 3], ["w", "a8", 0], ["b", "h1", 0]]) {
	test(`in the board-on-the-left layout the picker (${viewColor} to ${to}) is a column down from the promotion square, queen first`, () => {
		reset({ viewColor, playerColor: viewColor, opponentColor: viewColor == "w" ? "b" : "w", currPromotion: true, moveObj: { from: "x", to } });
		G.boardLeft = true;
		const picker = setTakenPieceArr(viewColor);
		renderTakenPieces(picker, viewColor == "w" ? "b" : "w", []);
		assert.deepEqual(picker.map((p) => [p.type, p.x, p.y]), [["q", column, 0], ["b", column, 1], ["n", column, 2], ["r", column, 3]]);
		assert.ok(!G.log.some(([call]) => call === "pickerRowShift"));
		const images = drawn().filter(([call]) => call === "ctx.drawImage");
		assert.equal(images.length, 8);
		assert.equal(images[1][2], column * 80 + 100 - 5); // NO EVAL BAR SHIFT ON THE BOARD
		assert.equal(images[1][1].src, `url:${viewColor}FrontQueenImg`);
	});
}

test("in the board-on-the-left layout the picker sits on a walnut veil at 72% over the 64 squares", () => {
	reset({ currPromotion: true, moveObj: { from: "e7", to: "e8" } });
	G.boardLeft = true;
	renderTakenPieces(setTakenPieceArr("w"), "b", []);
	const fill = G.log.findIndex(([call]) => call === "ctx.fillRect");
	assert.deepEqual(G.log[fill], ["ctx.fillRect", 100, 50, 640, 560]);
	assert.deepEqual(G.log.slice(0, fill).filter(([call]) => call !== "ctx.save"), [["ctx.fillStyle=", "#000"], ["ctx.fillStyle=", "#23160e"], ["ctx.globalAlpha=", 0.72]]); // #000 FIRST: THE FALLBACK IF THE CANVAS REFUSES THE TOKEN
	assert.ok(fill < G.log.findIndex(([call]) => call === "ctx.drawImage"));
	assert.deepEqual(G.log[fill + 1], ["ctx.globalAlpha=", 1]);
	assert.ok(!drawn().some(([call]) => call === "ctx.fillText")); // NO +N
});

test("outside the layout the picker stays in the tray row & clears the menu button", () => {
	reset({ currPromotion: true, moveObj: { from: "e7", to: "e8" } });
	G.boardLeft = false;
	const picker = setTakenPieceArr("w");
	renderTakenPieces(picker, "b", []);
	assert.deepEqual(picker.map((p) => [p.x, p.y]), [[-4, -1], [-3, -1], [-2, -1], [-1, -1]]);
	assert.ok(G.log.some(([call]) => call === "pickerRowShift"));
	assert.ok(!G.log.some(([call]) => call === "ctx.fillRect"));
});

test("trayImageUrl is the src of the piece image the tray draws, not its shadow", () => {
	assert.equal(trayImageUrl({ color: "w", type: "q" }), "url:wFrontQueenImg");
	assert.equal(trayImageUrl({ color: "b", type: "b" }), "url:bFrontBishopWhiteSqImg");
	assert.equal(trayImageUrl({ color: "b", type: "n" }), "url:bRightKnightImg");
});

test("in the board-on-the-left layout a promotion square on the board's bottom row runs the picker up the board", () => {
	reset({ viewColor: "b", playerColor: "w", opponentColor: "b", currPromotion: true, moveObj: { from: "e7", to: "e8" } }); // A BOARD VIEWED FROM THE OTHER SIDE
	G.boardLeft = true;
	const picker = setTakenPieceArr("w");
	renderTakenPieces(picker, "b", []);
	assert.deepEqual(picker.map((p) => [p.type, p.x, p.y]), [["q", 3, 7], ["b", 3, 6], ["n", 3, 5], ["r", 3, 4]]);
});

test("in the board-on-the-left layout a premove's picker is on its own promotion square, not the opponent's last move", () => {
	reset({ currPromotion: true, moveObj: { from: "d7", to: "d5" }, premovePromotion: { from: "b7", to: "b8" } }); // moveObj: THE OPPONENT'S MOVE
	G.boardLeft = true;
	const picker = setTakenPieceArr("w");
	renderTakenPieces(picker, "b", []);
	assert.deepEqual(picker.map((p) => [p.x, p.y]), [[1, 0], [1, 1], [1, 2], [1, 3]]);
});
