// THE 3D PIECES' FACING TURNS (three.facing.js turnTo): EASED OVER TURN_MS THE SHORT WAY ROUND, AFTER A DELAY, A NEWER TURN OR setYaw
// REPLACES ONE IN FLIGHT, REDUCE MOTION IS INSTANT, setFacing STAYS INSTANT BUT LEAVES A MATCHING TURN ALONE. A RESOLVE HOOK SWAPS
// three.mount.js FOR A data: MODULE (NO WebGL); THE REAL animations.js RUNNER STEPS THE TURNS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");

const MQ = { matches: false, addEventListener() {} };
global.window = { matchMedia: () => MQ, addEventListener() {}, devicePixelRatio: 1 }; // constants.js READS ITS MEDIA QUERIES AS IT LOADS
const STUB = `export let view = null;
	globalThis.__FACING_SET_VIEW = (v) => { view = v; };
	export function fileOf(square) { return square.charCodeAt(0) - 97; }
	export function requestRender() {}`;
registerHooks({
	resolve: (specifier, context, next) => (context.parentURL && /\/three\/three\.facing\.js$/.test(context.parentURL) && specifier === "./three.mount.js"
		? { url: "data:text/javascript," + encodeURIComponent(STUB), shortCircuit: true } : next(specifier, context)),
});
const { turnTo, setYaw, faceTravel, setFacing } = require("../../src/js/gameplay/three/three.facing.js");
const { createAnimations } = require("../../src/js/gameplay/three/animations.js");
const { TURN_MS } = require("../../src/js/gameplay/three/constants.js");
const setView = globalThis.__FACING_SET_VIEW;

const PI = Math.PI;
function piece(type, square, color = "w", y = 0) { return { userData: { type, square, color }, rotation: { y } }; }
// A FRESH VIEW WITH A REAL RUNNER, SET ON THE STUB'S LIVE view BINDING
function freshView(pieces = []) {
	const v = { animations: createAnimations(() => {}), pieces: new Map(pieces.map((m) => [m.userData.square, m])), held: null };
	setView(v);
	return v;
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("turnTo eases the short way round and lands exactly, clearing the turn", () => {
	const v = freshView();
	const m = piece("q", "d1", "w", 0.1);
	turnTo(m, 2 * PI - 0.1); // SHORT WAY: -0.2, NOT +6.08
	assert.equal(m.rotation.y, 0.1); // NOTHING MOVES TILL THE RUNNER STEPS
	assert.ok(m.userData.turn && m.userData.turn.yaw === 2 * PI - 0.1);
	v.animations.step(0);
	v.animations.step(TURN_MS / 2);
	assert.ok(near(m.rotation.y, 0), "halfway (smoothstep 0.5) is 0, got " + m.rotation.y);
	v.animations.step(TURN_MS);
	assert.ok(near(Math.cos(m.rotation.y), Math.cos(-0.1)) && near(Math.sin(m.rotation.y), Math.sin(-0.1)));
	assert.equal(m.userData.turn, null);
	assert.equal(m.userData.yaw, undefined); // turnTo DOESN'T STORE
});

test("turnTo waits out its delay before it turns", () => {
	const v = freshView();
	const m = piece("n", "b1", "w", 0);
	turnTo(m, PI, 100);
	v.animations.step(0);
	v.animations.step(90);
	assert.equal(m.rotation.y, 0);
	v.animations.step(100 + TURN_MS);
	assert.ok(near(Math.abs(m.rotation.y), PI));
});

test("a newer turn replaces the one in flight; the old one does nothing more", () => {
	const v = freshView();
	const m = piece("r", "a1", "w", 0);
	turnTo(m, PI);
	v.animations.step(0);
	v.animations.step(TURN_MS / 2);
	const mid = m.rotation.y;
	turnTo(m, 0);
	v.animations.step(TURN_MS / 2 + 1); // OLD TURN STEPS, NEW ONE STARTS ITS CLOCK
	assert.ok(near(m.rotation.y, mid), "the old turn must not write");
	v.animations.step(TURN_MS * 3);
	assert.ok(near(m.rotation.y, 0));
	assert.equal(m.userData.turn, null);
});

test("turnTo to the yaw already in flight, or already faced, does nothing", () => {
	const v = freshView();
	const m = piece("b", "c1", "w", 0);
	turnTo(m, 0);
	assert.equal(m.userData.turn, undefined);
	assert.equal(v.animations.active(), false);
	turnTo(m, PI);
	const token = m.userData.turn;
	turnTo(m, -PI); // SAME ANGLE MOD 2PI
	assert.equal(m.userData.turn, token);
});

test("setYaw cancels a turn in flight and sets the yaw at once", () => {
	const v = freshView();
	const m = piece("k", "e1", "w", 0);
	turnTo(m, PI);
	v.animations.step(0);
	v.animations.step(TURN_MS / 4);
	setYaw(m, 1, false);
	assert.equal(m.rotation.y, 1);
	assert.equal(m.userData.turn, null);
	v.animations.step(TURN_MS * 2);
	assert.equal(m.rotation.y, 1);
});

test("reduce motion, or no view / runner, turns at once", () => {
	freshView();
	const m = piece("q", "d1", "w", 0);
	MQ.matches = true;
	try { turnTo(m, PI); } finally { MQ.matches = false; }
	assert.equal(m.rotation.y, PI);
	assert.ok(!m.userData.turn);
	setView(null);
	const n = piece("q", "d1", "w", 0);
	turnTo(n, PI);
	assert.equal(n.rotation.y, PI);
	setView({});
	const o = piece("q", "d1", "w", 0);
	turnTo(o, PI);
	assert.equal(o.rotation.y, PI);
});

test("pawns never turn", () => {
	const v = freshView();
	const p = piece("p", "e2", "w", 0);
	turnTo(p, PI);
	setYaw(p, PI, true);
	faceTravel(p, "e2", "e4");
	assert.equal(p.rotation.y, 0);
	assert.ok(!p.userData.turn);
	assert.equal(v.animations.active(), false);
});

test("faceTravel stores the yaw and turns with the delay; a sideways rook keeps its facing", () => {
	const v = freshView();
	const n = piece("n", "b1", "w", PI);
	faceTravel(n, "b1", "c3", 50);
	assert.equal(n.userData.yaw, 0);
	assert.equal(n.rotation.y, PI);
	v.animations.step(0);
	v.animations.step(49);
	assert.equal(n.rotation.y, PI);
	v.animations.step(50 + TURN_MS);
	assert.ok(near(Math.cos(n.rotation.y), 1));
	const r = piece("r", "a1", "w", 0);
	faceTravel(r, "a1", "d1");
	assert.equal(r.userData.yaw, undefined);
	assert.ok(!r.userData.turn);
});

test("setFacing leaves a turn to the same yaw alone and snaps a different one", () => {
	const a = piece("q", "d4", "w", 0), b = piece("k", "e4", "w", 0);
	const v = freshView([a, b]);
	turnTo(a, PI); // up = PI: MATCHES
	turnTo(b, PI); // down = 0: DOESN'T
	const tokenA = a.userData.turn;
	setFacing({ w: { d4: "up", e4: "down" } });
	assert.equal(a.userData.yaw, PI);
	assert.equal(a.userData.turn, tokenA);
	assert.equal(a.rotation.y, 0); // STILL TURNING
	assert.equal(b.userData.yaw, 0);
	assert.equal(b.userData.turn, null);
	assert.equal(b.rotation.y, 0);
	v.animations.step(0);
	v.animations.step(TURN_MS);
	assert.ok(near(Math.abs(a.rotation.y), PI));
	assert.equal(b.rotation.y, 0);
});
