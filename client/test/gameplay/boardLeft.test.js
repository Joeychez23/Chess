/*
 *  boardLeft.test.js  --  chess frontend tests
 *	The board-on-the-left layout's geometry (gameplay/layout/boardLeft.js): when it applies, where the board, the eval bar & the panel go,
 *	& the sheet mode that gives a narrow landscape window's board the room & opens the panel from the bottom
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");
const { wantsBoardLeft, boardLeftRects, propSpots, boardMode, sheetBoard, PEEK, MARGIN, PANEL_MAX } = require("../../src/js/gameplay/layout/boardLeft.js");
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);

test("applies to a landscape 2D page from 660px wide", () => {
	assert.equal(wantsBoardLeft(1440, 739, false), true);
	assert.equal(wantsBoardLeft(480, 400, false), true);
	assert.equal(wantsBoardLeft(479, 400, false), false);
	assert.equal(wantsBoardLeft(390, 844, false), false); // PORTRAIT
	assert.equal(wantsBoardLeft(800, 800, false), false); // SQUARE IS NOT LANDSCAPE
	assert.equal(wantsBoardLeft(1440, 739, true), false); // 3D
});
test("a laptop: the height sizes the board, the panel takes the rest in two columns", () => {
	const r = boardLeftRects(0, 0, 1440, 739);
	near(r.board.x, 12); near(r.board.y, 12); near(r.board.height, 715); near(r.board.width, 873.89);
	near(r.evalLeft, 891.89);
	near(r.panel.left, 909.89); near(r.panel.top, 12); near(r.panel.width, 518.11); near(r.panel.height, 715);
	assert.equal(r.twoColumns, true);
});
test("a small window: the panel shrinks to 260px before the board gives up width", () => {
	const r = boardLeftRects(0, 0, 1105, 700);
	near(r.board.width, 789); near(r.board.height, 645.55); near(r.board.y, 27.23);
	near(r.panel.left, 825); near(r.panel.width, 268); near(r.panel.height, 676);
	assert.equal(r.twoColumns, false);
});
test("a landscape tablet: the board takes the width the 260px panel leaves", () => {
	const r = boardLeftRects(0, 57, 1024, 711); // UNDER THE 57px BAR
	near(r.board.width, 708); near(r.board.height, 579.27); near(r.board.y, 57 + (711 - 579.27) / 2);
	near(r.panel.left, 744); near(r.panel.width, 268); near(r.panel.top, 69);
});
test("an ultrawide: the panel stops at 720px & the width left over is halved on both sides", () => {
	const r = boardLeftRects(0, 0, 2560, 1080);
	near(r.board.width, 1290.67); near(r.panel.width, 720);
	near(r.board.x, 262.67); near(2560 - r.panel.left - r.panel.width, 262.67);
	near(r.evalLeft - r.board.x - r.board.width, 6); near(r.panel.left - r.board.x - r.board.width, 24); // THE THREE KEEP THEIR GAPS
});
test("the board leaves the left edge only once the panel is at its widest, without a jump", () => {
	const full = 2 * MARGIN + (1000 - 2 * MARGIN) * 11 / 9 + 24 + PANEL_MAX; // THE PAGE THAT FITS EXACTLY AT 1000 HIGH
	near(boardLeftRects(0, 0, full - 50, 1000).board.x, MARGIN); near(boardLeftRects(0, 0, full - 50, 1000).panel.width, PANEL_MAX - 50);
	near(boardLeftRects(0, 0, full, 1000).board.x, MARGIN);
	near(boardLeftRects(0, 0, full + 10, 1000).board.x, MARGIN + 5);
});
test("the props stand in the middle of the clear table on each side, as big as a square makes them", () => {
	const r = boardLeftRects(40, 57, 3400, 1383);
	const spots = propSpots(r, 40, 3400, 170);
	near(spots.leftMiddle - 40, (r.board.x - 40) / 2);
	near(spots.rightMiddle, (r.panel.left + r.panel.width + 3440) / 2);
	assert.deepEqual([spots.square, spots.top, spots.height], [170, 69, 1359]);
});
test("no props where a side can't hold the cup", () => {
	const sides = (cw, ch, square) => propSpots(boardLeftRects(0, 0, cw, ch), 0, cw, square);
	assert.equal(sides(1440, 739, 88), null); // A LAPTOP: THE PANEL TAKES IT ALL
	assert.equal(sides(1920, 743, 89), null); // CENTRED, 148px A SIDE
	assert.ok(sides(2560, 1023, 124)); // 2560x1080 UNDER THE BAR
	const r = boardLeftRects(0, 0, 2560, 1080), side = r.board.x;
	assert.ok(propSpots(r, 0, 2560, (side - 16) / 2.2 - 0.01));
	assert.equal(propSpots(r, 0, 2560, (side - 16) / 2.2 + 0.01), null);
});
test("a phone on its side", () => {
	const r = boardLeftRects(0, 0, 844, 390);
	near(r.board.width, 447.33); near(r.panel.left, 483.33); near(r.panel.width, 348.67);
});
test("the safe area's insets shift everything", () => {
	const r = boardLeftRects(44, 10, 800, 380);
	near(r.board.x, 56); near(r.panel.top, 22);
});

test("the eval bar's room is the game's own", () => {
	const state = readSrc("js/gameplay/state/index.js");
	assert.equal(Number(state.match(/EVAL_BAR_ROOM = (\d+)/)[1]), require("../../src/js/gameplay/layout/boardLeft.js").EVAL_ROOM);
});

test("the mode: the bigger board wins between the side panel & the sheet, a tie goes to the side", () => {
	assert.equal(boardMode(1440, 682, false, true), "left");
	assert.equal(boardMode(1024, 711, false, true), "sheet"); // THE SHEET'S BOARD IS 722 WIDE, THE SIDE PANEL'S 708: THE BIGGER BOARD WINS
	assert.equal(boardMode(800, 643, false, true), "sheet");
	assert.equal(boardMode(1105, 643, false, true), "left"); // THE SIDE PANEL'S BOARD IS STILL THE HEIGHT'S
	assert.equal(boardMode(700, 682, false, true), "sheet");
	assert.equal(boardMode(700, 682, false, false), "left"); // /replay HAS NO SHEET
	assert.equal(boardMode(700, 682, true, true), "classic"); // 3D
	assert.equal(boardMode(390, 730, false, true), "classic"); // A PHONE: ITS BOARD ALREADY FILLS THE WIDTH
	assert.equal(boardMode(560, 625, false, true), "sheet"); // A NARROW WINDOW THAT ISN'T LANDSCAPE: THE OLD LAYOUT'S BOARD IS SMALL THERE
	assert.equal(boardMode(600, 500, false, true), "sheet"); // LANDSCAPE BUT TOO NARROW FOR THE SIDE PANEL
	assert.equal(boardMode(479, 700, false, true), "classic");
	assert.equal(boardMode(820, 1100, false, true), "classic"); // A PORTRAIT TABLET: THE PANEL FITS UNDER THE BOARD
	assert.equal(boardMode(560, 625, false, false), "classic"); // NO SHEET ON /replay
	assert.equal(boardMode(560, 625, true, true), "classic"); // 3D
});
test("the sheet board: all the height above the peek, room for the eval bar at its sides", () => {
	const b = sheetBoard(0, 0, 700, 682);
	near(b.height, 540); near(b.width, 660); near(b.x, 20); near(b.y, 23); // THE WIDTH IS THE LIMIT
	const short = sheetBoard(0, 57, 700, 300); // THE HEIGHT IS THE LIMIT
	near(short.height, 180); near(short.width, 220);
});
test("fuzz: every board fits its area, the sheet's leaves the peek & a margin free", () => {
	let seed = 42;
	const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
	for (let i = 0; i < 2000; i++) {
		const cw = 480 + rand() * 2520, ch = 300 + rand() * 1300, left = rand() * 50, top = rand() * 60;
		const mode = boardMode(cw, ch, false, true);
		if (mode == "classic") { continue; }
		const b = mode == "sheet" ? sheetBoard(left, top, cw, ch) : boardLeftRects(left, top, cw, ch).board;
		const at = `${mode} ${cw}x${ch}`;
		assert.ok(b.width > 0 && b.height > 0, at);
		assert.ok(b.x >= left && b.x + b.width <= left + cw + 1e-9, at);
		assert.ok(b.y >= top && b.y + b.height <= top + ch + 1e-9, at);
		if (mode == "left") {
			const { panel } = boardLeftRects(left, top, cw, ch);
			const right = left + cw - panel.left - panel.width;
			assert.ok(panel.left > b.x + b.width && panel.width <= PANEL_MAX, at);
			near(b.x - left, right); // CENTRED, OR 12 & 12
			assert.ok(right >= MARGIN - 1e-9, at);
		}
		if (mode == "sheet") { assert.ok(b.y + b.height <= top + ch - PEEK - MARGIN + 1e-9, at); }
	}
});

test("the sheet's peek height is the stylesheet's", () => {
	const css = readSrc("css/peekSheet.css");
	const heights = [...css.matchAll(/--panel-peek:\s*(\d+)px/g)].map((m) => Number(m[1])).filter(Boolean);
	assert.ok(heights.length > 0);
	for (const height of heights) { assert.equal(height, PEEK); }
});

test("a phone on its side keeps the side panel where its board is the bigger one", () => {
	assert.equal(boardMode(640, 247, false, true), "left"); // 640x360 ON /analysis: UNDER THE BAR, OVER THE STEP BAR
	assert.ok(boardLeftRects(0, 0, 640, 247).board.width > sheetBoard(0, 0, 640, 247).width * 1.5); // 273 WIDE AGAINST 155
	assert.equal(boardMode(600, 500, false, true), "sheet"); // NEARLY SQUARE: THE SHEET'S BOARD IS THE BIGGER ONE
});
