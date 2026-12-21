/*
 *  reviewArrow3D.test.js  --  chess frontend tests
 *	The review's best move on the 3D board: the 3D frame (renderer/renderer.draw.js drawBoard) sends game.engineArrow to the board's
 *	arrow on a replay only, and only when it changed. The 3D board is a recorder; rendererState.state.shownArrow carries over between
 *	frames like it does between real ones
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { frame } = require("../helpers/drawBoardFrame.js");
const rendererState = require("../../src/js/gameplay/renderer/renderer.state.js");

const REPLAY = { readOnly: true };

beforeEach(() => { rendererState.state.shownArrow = null; }); // A view just mounted

test("a replay's best move is sent to the 3D arrow", () => {
	assert.deepEqual(frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } }).setArrow, [["e2", "e4"]]);
});

test("the same arrow on the next frame is not sent again", () => {
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.equal(frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } }).setArrow, undefined);
});

test("a changed best move is sent with the new squares", () => {
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.deepEqual(frame({ changes: { ...REPLAY, engineArrow: ["g1", "f3"] } }).setArrow, [["g1", "f3"]]);
});

test("no best move (a mate's last position, the start) hides a shown arrow", () => {
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.deepEqual(frame({ changes: { ...REPLAY, engineArrow: null } }).setArrow, [null]);
	assert.equal(frame({ changes: { ...REPLAY, engineArrow: null } }).setArrow, undefined, "already hidden");
});

test("a free board and a live game never get an arrow, and hide one only if it was shown", () => {
	assert.equal(frame({ changes: { freeBoard: true, engineArrow: ["e2", "e4"] } }).setArrow, undefined, "free board, none shown");
	assert.equal(frame({ changes: { engineArrow: ["e2", "e4"] } }).setArrow, undefined, "live game, none shown");
	assert.equal(frame({ changes: { readOnly: true, freeBoard: true, engineArrow: ["e2", "e4"] } }).setArrow, undefined, "read-only free board");
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: ["e2", "e4"] } }).setArrow, [null], "free board after a shown arrow");
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.deepEqual(frame({ changes: { engineArrow: ["e2", "e4"] } }).setArrow, [null], "live game after a shown arrow");
});

test("after a remount (shownArrow reset) the same arrow is sent again", () => {
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	rendererState.state.shownArrow = null;
	assert.deepEqual(frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } }).setArrow, [["e2", "e4"]]);
});
