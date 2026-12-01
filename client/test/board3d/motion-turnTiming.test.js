// WHEN three/board/motion.js TURNS A PIECE: animateMove HANDS faceTravel THE SLIDE'S OWN DELAY (A KNIGHT TURNS AS IT HOPS, NOT ITS PAUSE EARLY), & A HELD PIECE
// (liftHeld, putDownHeld) TURNS THROUGH turnTo (EASED), NOT setYaw (INSTANT). SAME STUBBED BOARD AS test/cards/boardStep.test.js; THE STUB LOGS ITS TURN CALLS (calls)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

global.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) }; // constants.js READS REDUCE MOTION AS IT LOADS
const STUB = path.join(__dirname, "../helpers/threeStub.mjs");
registerHooks({
	resolve: (specifier, context, next) => (context.parentURL && context.parentURL.endsWith("/three/board/motion.js") && (specifier === "../index.js" || specifier === "./pieces.js")
		? { url: pathToFileURL(STUB).href, shortCircuit: true } : next(specifier, context)),
});
const { animateMove, finishAnims, setHeld, putDownHeld } = require("../../src/js/gameplay/three/board/motion.js");
const { slideDelay } = require("../../src/js/gameplay/animate/timing.js");
const board = require(STUB);

// A BOARD WITH THESE PIECES ({ e2: "wp" }) AS THE VIEW, & THE CALL LOG EMPTIED
function setup(pieces) {
	const v = { pieces: new Map(), anims: new Set(), arriving: new Set(), taken: new Map(), held: null, lost: false, pointerAt: { x: 0, y: 0 } };
	board.setView(v);
	for (const [square, code] of Object.entries(pieces)) { board.place(board.addPiece(code[1], code[0]), square); }
	board.calls.length = 0;
	return v;
}
const named = (name) => board.calls.filter((call) => call[0] === name);

test("animateMove: faceTravel gets the slide's delay, the knight's pause for a knight, none for a rook", () => {
	let v = setup({ g1: "wn" });
	const knight = v.pieces.get("g1");
	animateMove("g1", "f3");
	assert.deepEqual(named("faceTravel"), [["faceTravel", knight, "g1", "f3", slideDelay(true)]]);
	assert.ok(slideDelay(true) > 0, "a knight waits before it hops");
	finishAnims();
	v = setup({ a1: "wr" });
	const rook = v.pieces.get("a1");
	animateMove("a1", "a4");
	assert.deepEqual(named("faceTravel"), [["faceTravel", rook, "a1", "a4", slideDelay(false)]]);
	finishAnims();
});

test("animateMove: a piece already standing on its target (a Chess Cards drop) turns with no delay", () => {
	const v = setup({ g1: "wn" });
	const knight = v.pieces.get("g1");
	knight.position.set(board.center(board.fileOf("f3")), 0, board.center(board.rowOf("f3")));
	animateMove("g1", "f3");
	assert.deepEqual(named("faceTravel"), [["faceTravel", knight, "g1", "f3", 0]]);
	finishAnims();
});

test("liftHeld on its own line & putDownHeld turn the held piece through turnTo, never setYaw", () => {
	const v = setup({ d1: "wq" });
	const queen = v.pieces.get("d1");
	queen.userData.yaw = 1.25;
	setHeld("d1", false);
	assert.deepEqual(named("turnTo"), [["turnTo", queen, 1.25]], "lifted: it turns back to its stored facing");
	board.calls.length = 0;
	putDownHeld();
	assert.deepEqual(named("turnTo"), [["turnTo", queen, 1.25]], "put down: it turns back to its stored facing");
	assert.equal(named("setYaw").length, 0);
	assert.equal(v.held, null);
});
