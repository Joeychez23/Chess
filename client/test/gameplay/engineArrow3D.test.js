/*
 *  engineArrow3D.test.js  --  chess frontend tests
 *	The engine's best move on the 3D board, a replay's review's or the analysis board's: the 3D frame (renderer/renderer.draw.js drawBoard) sends game.engineArrow to the board's
 *	arrow, never a live game's, and only when it changed. The 3D board is a recorder; rendererState.state.shownArrow carries over between
 *	frames like it does between real ones
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { frame } = require("../helpers/drawBoardFrame.js");
const rendererState = require("../../src/js/gameplay/renderer/renderer.state.js");

const REPLAY = { readOnly: true };

beforeEach(() => { rendererState.state.shownArrow = ""; }); // A view just mounted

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

test("the analysis board's best move is sent to the arrow too, through a step and the engine's next answer", () => {
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: ["e2", "e4"] } }).setArrow, [["e2", "e4"]]);
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: null } }).setArrow, [null], "a new position, no answer yet");
	assert.deepEqual(frame({ changes: { freeBoard: true, engineArrow: ["g1", "f3"] } }).setArrow, [["g1", "f3"]]);
});

test("a live game never gets an arrow, and hides one only if it was shown", () => {
	assert.equal(frame({ changes: { engineArrow: ["e2", "e4"] } }).setArrow, undefined, "none shown");
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	assert.deepEqual(frame({ changes: { engineArrow: ["e2", "e4"] } }).setArrow, [null], "after a shown arrow");
});

test("after a remount (shownArrow reset) the same arrow is sent again", () => {
	frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } });
	rendererState.state.shownArrow = "";
	assert.deepEqual(frame({ changes: { ...REPLAY, engineArrow: ["e2", "e4"] } }).setArrow, [["e2", "e4"]]);
});
