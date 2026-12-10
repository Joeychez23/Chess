/*
 *  promotionPicker.test.js  --  chess frontend tests
 *	The 2D promotion picker (gameplay/input/pickerHit.js): a picker piece's click area is the rectangle its art is drawn in, which
 *	piece a click is on, & how many rows the picker moves down to keep its art clear of the menu button
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pickerArtRect, pickerPieceAt, pickerPointTile, pickerRowShift } = require("../../src/js/gameplay/input/pickerHit.js");

// THE REAL RATIOS (layout/index.js renderBoard): xPieceOffset = 8 tileWidth / 5.75, yPieceOffset = 8 tileHeight / 4.25
const metrics = { tileWidth: 80, tileHeight: 80, xBoardOff: 0, yBoardOff: 0, xPieceOffset: 640 / 5.75, yPieceOffset: 640 / 4.25, nudge: () => 0 };
const queen = { color: "w", type: "q", x: 9, y: 0 }; // ART x 729.8 - 790.2, y -52.7 - 72.5
const rook = { color: "w", type: "r", x: 9, y: 1 }; // ART y 27.3 - 152.5

// renderBoard's layout with no safe area: a large landscape board or a portrait one (board PNG 2293x1938, raw board 1888x1588)
function layout(cw, ch, nudge) {
	const boardHeight = cw > ch ? ch / 1.2 : (9 * Math.min(cw * 0.98, ch * 0.8)) / 11;
	const bw = ((11 * boardHeight) / 9) * 1888 / 2293, bh = boardHeight * 1588 / 1938;
	return { tileWidth: bw / 8, tileHeight: bh / 8, xBoardOff: (cw - bw * 0.985) / 2, yBoardOff: (ch - bh) / 2, xPieceOffset: bw / 5.75, yPieceOffset: bh / 4.25, nudge };
}

test("a click on the top of a picker piece's drawn art picks it", () => {
	assert.equal(pickerPieceAt({ x: 760, y: -50 }, [queen, rook], metrics), queen);
});

test("a click on the empty space above a picker piece's art picks nothing", () => {
	assert.equal(pickerPieceAt({ x: 760, y: -60 }, [queen, rook], metrics), null);
	assert.equal(pickerPointTile({ x: 760, y: -60 }, [queen, rook], metrics).y, -1); // THE TILE ABOVE, NOT THE PICKER'S
});

test("a click in a picker piece's square picks it", () => {
	assert.equal(pickerPieceAt({ x: 760, y: 20 }, [queen, rook], metrics), queen);
	assert.deepEqual(pickerPointTile({ x: 760, y: 20 }, [queen, rook], metrics), { x: 9, y: 0 });
});

test("a click beside a picker piece's art but in its square's width picks it", () => {
	assert.equal(pickerPieceAt({ x: 722, y: 40 }, [queen], metrics), queen); // THE WHOLE SQUARE ACROSS: A PHONE'S TAP TARGET
	assert.equal(pickerPieceAt({ x: 722, y: -50 }, [queen], metrics), queen);
	assert.equal(pickerPieceAt({ x: 719, y: 40 }, [queen], metrics), null); // THE NEXT SQUARE
});

test("a click in a picker piece's square below its art picks nothing", () => {
	assert.equal(pickerPointTile({ x: 760, y: 76 }, [queen], metrics), null);
});

test("a click beside the picker picks nothing", () => {
	assert.equal(pickerPieceAt({ x: 700, y: 40 }, [queen, rook], metrics), null);
	assert.deepEqual(pickerPointTile({ x: 700, y: 40 }, [queen, rook], metrics), { x: 8, y: 0 });
});

test("where two picker pieces' art overlaps the one drawn later is picked", () => {
	assert.equal(pickerPieceAt({ x: 760, y: 50 }, [queen, rook], metrics), rook);
	assert.equal(pickerPieceAt({ x: 760, y: 50 }, [rook, queen], metrics), queen);
});

test("the bottom tray's nudge moves the picker's click area down with it", () => {
	const nudged = { ...metrics, nudge: (row) => row === 9 ? 0.2 : 0 };
	const piece = { color: "w", type: "q", x: 0, y: 9 }; // ART TOP 683.3 NUDGED, 667.3 NOT
	assert.equal(pickerPieceAt({ x: 40, y: 675 }, [piece], nudged), null);
	assert.equal(pickerPieceAt({ x: 40, y: 690 }, [piece], nudged), piece);
	assert.equal(pickerPieceAt({ x: 40, y: 675 }, [piece], metrics), piece);
});

test("on a phone a tap on the board's bottom row never picks a picker piece in the bottom tray", () => {
	const phone = layout(390, 844, (row) => row === 9 ? 0.2 : 0);
	const picker = ["q", "b", "n", "r"].map((type, i) => ({ color: "w", type, x: i, y: 9 }));
	for (let x = 0; x < 8; x++) {
		for (const row of [7.05, 7.5, 7.95]) {
			const point = { x: phone.xBoardOff + (x + 0.5) * phone.tileWidth, y: phone.yBoardOff + row * phone.tileHeight };
			assert.equal(pickerPieceAt(point, picker, phone), null, `column ${x}, row ${row}`);
			assert.deepEqual(pickerPointTile(point, picker, phone), { x, y: 7 }, `column ${x}, row ${row}`);
		}
	}
	const crown = pickerArtRect(0, 9, phone); // THE QUEEN IS STILL PICKED AT THE TOP OF HER ART
	assert.equal(pickerPieceAt({ x: (crown.left + crown.right) / 2, y: crown.top + 1 }, picker, phone), picker[0]);
});

test("the picker moves down until its art clears the menu button", () => {
	const button = { left: 740, top: -200, right: 780, bottom: 80 };
	assert.equal(pickerRowShift(9, -1, 4, metrics, button), 3); // ART TOP -132.7, -52.7, 27.3 OVERLAP, 107.3 CLEARS
	assert.equal(pickerRowShift(9, -1, 4, metrics, null), 0);
	assert.equal(pickerRowShift(9, -1, 4, metrics, { left: 0, top: 0, right: 100, bottom: 60 }), 0);
});

test("at 1600x900 the picker moves down when its squares clear the menu button but its art does not", () => {
	const wide = layout(1600, 900, () => 0);
	const button = { left: 1536, top: 14, right: 1584, bottom: 62 }; // #optBtn, THE CANVAS STARTS AT 0, 0
	const squareTop = wide.yBoardOff - wide.tileHeight; // ROW -1, COLUMNS 8 - 11
	const squareOverlaps = [8, 9, 10, 11].some((x) => {
		const left = wide.xBoardOff + x * wide.tileWidth;
		return left < button.right && left + wide.tileWidth > button.left && squareTop < button.bottom && squareTop + wide.tileHeight > button.top;
	});
	assert.equal(squareOverlaps, false);
	const shift = pickerRowShift(8, -1, 4, wide, button);
	assert.ok(shift >= 1, `shift ${shift}`);
	for (let i = 0; i < 4; i++) {
		const art = pickerArtRect(8 + i, -1 + shift, wide);
		assert.ok(!(art.left < button.right && art.right > button.left && art.top < button.bottom && art.bottom > button.top), `piece ${i}`);
	}
});

test("at 1600x900 the menu button in the top left leaves the picker where it is", () => {
	const wide = layout(1600, 900, () => 0);
	const button = { left: 8, top: 6, right: 52, bottom: 50 }; // #optBtn FROM v1.39.0: TOP LEFT, 44PX (nav.css)
	assert.equal(pickerRowShift(8, -1, 4, wide, button), 0);
});

/* ---- the board-on-the-left layout: the picker on the board (input/index.js's click path on a stub page) ---- */

const fs = require("node:fs");
const path = require("node:path");

/** input/index.js's 2D click path (getCanvasPoint to handleCanvasClick) on a stub page, with or without body.boardLeft. Records each choosePromotion & each step into the move handler */
function clickPage(boardLeft, picker) {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/input/index.js"), "utf8");
	const grab = (name) => {
		const start = source.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
		assert.notEqual(start, -1, `${name} is in input/index.js`);
		return source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
	};
	const game = { ...metrics, nudge: undefined, playerColor: "w", viewColor: "w", currPromotion: true, cards3D: false, menuToggled: false, bTakenPieces: picker, wTakenPieces: [], tiles: [], currSlide: false };
	const calls = { chosen: [], moveHandler: 0 };
	const scope = {
		game, canvas: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
		document: { body: { classList: { contains: (name) => name === "boardLeft" && boardLeft } } },
		pickerPointTile, trayNudge: () => 0, OFF_3D_BOARD: { x: -100, y: 0 }, currentView: () => "2d", VIEWS: { THREE_D: "3d" },
		squareUnder3D: () => null, squareToTile: () => null, isCameraGesture: () => false, closeMenu() {}, handleMouseMove() {}, CARD_ORDER: [], remoteNavBox: null,
		choosePromotion: async (type) => { calls.chosen.push(type); },
		canPremoveNow: () => { calls.moveHandler++; return false; }, tileToSquare: () => { calls.moveHandler++; return null; },
	};
	const names = ["getCanvasPoint", "pointerTile", "canvasTile", "pickerTile", "setPointerTile", "handleCanvasClick"];
	const { handleCanvasClick } = new Function(...Object.keys(scope), `${names.map(grab).join("\n")} return { handleCanvasClick };`)(...Object.values(scope));
	const click = (x, y) => handleCanvasClick({ preventDefault() {}, stopPropagation() {}, clientX: x, clientY: y });
	return { game, calls, click };
}

// THE PICKER ON THE BOARD: A COLUMN DOWN FROM THE PROMOTION SQUARE (e8 FOR WHITE), QUEEN FIRST
const onBoard = ["q", "b", "n", "r"].map((type, i) => ({ color: "w", type, x: 4, y: i }));

test("in the board-on-the-left layout a click anywhere in a picker square picks that square's piece", async () => {
	for (let i = 0; i < 4; i++) {
		for (const part of [0.1, 0.5, 0.9]) {
			const { calls, click } = clickPage(true, onBoard);
			await click(4.5 * 80, (i + part) * 80);
			assert.deepEqual(calls.chosen, [onBoard[i].type], `square ${i}, ${part} down`);
			assert.equal(calls.moveHandler, 0);
		}
	}
});

test("in the board-on-the-left layout a click elsewhere while the picker is up does nothing, as it does in the trays today", async () => {
	for (const [x, y] of [[0.5 * 80, 5.5 * 80], [4.5 * 80, 4.5 * 80], [5.5 * 80, 0.5 * 80], [-30, 300], [900, 300]]) {
		const { game, calls, click } = clickPage(true, onBoard);
		await click(x, y);
		assert.deepEqual(calls.chosen, [], `${x}, ${y}`);
		assert.equal(calls.moveHandler, 0);
		assert.equal(game.currPromotion, true); // THE PICKER STAYS UP
	}
});

test("outside the layout a click on the board while the tray picker is up does nothing", async () => {
	const tray = ["q", "b", "n", "r"].map((type, i) => ({ color: "w", type, x: 8 + i, y: -1 }));
	const { game, calls, click } = clickPage(false, tray);
	await click(0.5 * 80, 5.5 * 80);
	assert.deepEqual(calls.chosen, []);
	assert.equal(calls.moveHandler, 0);
	assert.equal(game.currPromotion, true);
});

test("outside the layout a click on a tray picker piece's art picks it, as before", async () => {
	const { calls, click } = clickPage(false, [queen, rook]);
	await click(760, 20);
	assert.deepEqual(calls.chosen, ["q"]);
});
