// AUTO LEAN & THE PLAYER'S OWN CAMERA GESTURES: pointer/index.js SETS view.leanMoved, camera/camera.lean.js READS & CLEARS IT.
// TWO TEST GROUPS MERGED BY FEATURE, EACH IN ITS OWN BLOCK WITH ITS OWN STUBS (TWO DIFFERENT view OBJECTS); THE TESTS & THEIR NAMES ARE UNCHANGED
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { installPointerStubs } = require("../helpers/pointerStubs.js");
const { installCameraStubs } = require("../helpers/cameraStubHook.js");
const { ORBIT_STATE, fakeCanvas } = require("../helpers/orbitControls.js");

global.window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, devicePixelRatio: 1 }; // constants.js READS ITS MEDIA QUERIES AS IT LOADS
global.getComputedStyle = () => ({ paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0" });
const THREE = require("../../../node_modules/three/build/three.module.js");

/* ================================================================ */
// pointer/index.js SETS THE FLAG
/* ================================================================ */
{
// pointer/index.js SETS view.leanMoved ONLY WHEN THE PLAYER REALLY MOVES THE CAMERA: A DRAG PAST DRAG_PX, ANY TWO-FINGER TOUCH, A WHEEL OR TRACKPAD ZOOM.
// createControls ON THE REAL OrbitControls OVER A FAKE CANVAS, THE pointer/ FILES' WebGL IMPORTS STUBBED (helpers/pointerStubs.js)
const view = installPointerStubs();
const { DRAG_PX } = require("../../src/js/gameplay/three/constants.js");
const { createControls } = require("../../src/js/gameplay/three/pointer/index.js");

function setup() {
	for (const k of Object.keys(view)) { delete view[k]; }
	const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500);
	camera.position.set(0, 40, 30);
	const canvas = fakeCanvas();
	Object.assign(view, { side: "w", pointerType: "mouse", press: { x: 100, y: 100, time: 0 }, pointerAt: { x: 100, y: 100 }, controlsActive: false, cameraGesture: false });
	const controls = createControls(camera, canvas);
	view.controls = controls;
	return { controls, canvas };
}
const wheel = (canvas) => { for (const fn of canvas.on.wheel) { fn({ deltaY: 100, deltaMode: 0, clientX: 400, clientY: 300, ctrlKey: false, preventDefault() {} }); } };

test("a wheel zoom over the canvas sets view.leanMoved", () => {
	const { canvas } = setup();
	assert.equal(Boolean(view.leanMoved), false);
	wheel(canvas);
	assert.equal(view.leanMoved, true);
});

test("a trackpad pinch (a ctrl wheel) sets view.leanMoved", () => {
	const { canvas } = setup();
	for (const fn of canvas.on.wheel) { fn({ deltaY: 3, deltaMode: 0, clientX: 400, clientY: 300, ctrlKey: true, preventDefault() {} }); }
	assert.equal(view.leanMoved, true);
});

test("a wheel while the controls are off (zoomed on the monitor) sets nothing", () => {
	const { canvas, controls } = setup();
	controls.enabled = false;
	wheel(canvas);
	assert.equal(Boolean(view.leanMoved), false);
});

test("a mouse press whose camera moves 1 px (a wobbling click-to-move) leaves view.leanMoved unset", () => {
	const { controls } = setup();
	controls.state = ORBIT_STATE.PAN; // A LEFT PRESS THE CONTROLS TOOK
	controls.dispatchEvent({ type: "start" });
	view.pointerAt = { x: 101, y: 100 };
	controls.dispatchEvent({ type: "change" });
	controls.dispatchEvent({ type: "end" });
	assert.equal(Boolean(view.leanMoved), false);
	assert.equal(view.cameraGesture, false);
});

test("a mouse drag past DRAG_PX sets view.leanMoved, with cameraGesture", () => {
	const { controls } = setup();
	controls.state = ORBIT_STATE.PAN;
	controls.dispatchEvent({ type: "start" });
	assert.equal(Boolean(view.leanMoved), false);
	view.pointerAt = { x: 100 + DRAG_PX + 1, y: 100 };
	controls.dispatchEvent({ type: "change" });
	assert.equal(view.cameraGesture, true);
	assert.equal(view.leanMoved, true);
});

test("a two-finger touch sets view.leanMoved as it starts", () => {
	const { controls } = setup();
	view.pointerType = "touch";
	controls.state = ORBIT_STATE.TOUCH_DOLLY_ROTATE;
	controls.dispatchEvent({ type: "start" });
	assert.equal(view.cameraGesture, true);
	assert.equal(view.leanMoved, true);
});

test("pointer.js never clears the flag (camera.js's leanIn does)", () => {
	const { controls } = setup();
	view.leanMoved = true;
	controls.state = ORBIT_STATE.PAN;
	controls.dispatchEvent({ type: "start" });
	controls.dispatchEvent({ type: "change" });
	controls.dispatchEvent({ type: "end" });
	assert.equal(view.leanMoved, true);
});
}

/* ================================================================ */
// camera/camera.lean.js READS & CLEARS IT
/* ================================================================ */
{
// AUTO LEAN'S WAY BACK IS FORGOTTEN ONLY WHEN THE PLAYER REALLY MOVED THE CAMERA (view.leanMoved, SET BY pointer/index.js), NOT WHEN A CLICK'S 1 px WOBBLE PANNED IT.
// camera/ ON A STUBBED BOARD (helpers/cameraStubHook.js), autoLean.js A MODULE THAT HANDS THE TEST camera.lean.js'S lean & back CALLBACKS
const board = installCameraStubs({ autoLean: `
	export function setLeanCamera(c) { globalThis.leanCamera = c; }
	export const leanSpot = ({ home }) => globalThis.leanSpot(home);
	export function retryLean() {}
` });
require("../../src/js/gameplay/three/camera/index.js");
require("../../src/js/gameplay/three/camera/camera.lean.js").registerLeanCamera(); // three.mount.js DOES THIS AT LOAD; IT IS STUBBED HERE

const HOME = new THREE.Vector3(0, 40, 30), LEANED = new THREE.Vector3(0, 20, 15);
globalThis.leanSpot = () => ({ position: LEANED.clone(), target: new THREE.Vector3(0, 0, 0) });
const lean = () => globalThis.leanCamera;
let animations, view;

beforeEach(() => {
	animations = [];
	const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 1000);
	camera.position.copy(HOME);
	view = { camera, controls: { target: new THREE.Vector3(0, 0, 0), minDistance: 5, maxDistance: 200 }, animations: { add: (t) => animations.push(t) } };
	board.setView(view);
	board.setIdle(true);
});
const land = () => animations.splice(0).forEach((t) => t.update(1)); // EVERY GLIDE LANDS
function leanedIn() {
	lean().lean();
	land();
	assert.ok(view.camera.position.distanceTo(LEANED) < 1e-9, "leaned in");
}
const wobble = () => { view.camera.position.x += 0.05; }; // ABOUT 2 px OF PAN AT 1280x720 (1 px IS 0.024 TO 0.043)

test("a click's tiny pan with leanMoved false still goes back to where the player had it", () => {
	leanedIn();
	wobble();
	lean().back();
	land();
	assert.ok(view.camera.position.distanceTo(HOME) < 1e-9, "back home");
	assert.equal(view.leanHome, null);
});

test("leanMoved undefined counts as false", () => {
	leanedIn();
	delete view.leanMoved;
	wobble();
	lean().back();
	land();
	assert.ok(view.camera.position.distanceTo(HOME) < 1e-9, "back home");
});

test("with leanMoved true the home is forgotten and the camera stays where the player put it", () => {
	leanedIn();
	view.leanMoved = true;
	wobble();
	const there = view.camera.position.clone();
	lean().back();
	land();
	assert.equal(view.leanHome, null);
	assert.ok(view.camera.position.distanceTo(there) < 1e-9, "stays put");
});

test("a new lean clears the flag", () => {
	view.leanMoved = true;
	lean().lean();
	assert.equal(view.leanMoved, false);
	land();
	lean().back();
	land();
	assert.ok(view.camera.position.distanceTo(HOME) < 1e-9, "back home");
});

test("the player taking the camera mid lean still keeps it there", () => {
	lean().lean();
	view.cameraGesture = true;
	animations[0].update(0.5);
	assert.equal(view.leanHome, null);
	assert.equal(view.dealEase, null);
});

test("a wheel zoom mid lean (leanMoved, no cameraGesture) takes the camera too: the glide stops there, no home is kept", () => {
	lean().lean();
	animations[0].update(0.5);
	view.leanMoved = true; // pointer/index.js: THE CONTROLS TOOK A WHEEL
	view.camera.position.y -= 3; // THE ZOOM
	const there = view.camera.position.clone();
	animations[0].update(0.6);
	assert.equal(view.leanHome, null);
	assert.equal(view.dealEase, null);
	assert.ok(view.camera.position.distanceTo(there) < 1e-9, "stays where the zoom put it");
});

test("the way back asked mid glide in goes home whatever the flag says (the dealEase guard)", () => {
	lean().lean();
	animations[0].update(0.5);
	lean().back();
	land();
	assert.ok(view.camera.position.distanceTo(HOME) < 1e-9, "back home");
});
}

test("the scene hands Auto Lean its camera once, at three.mount.js's top level, after the view is declared", () => {
	const mount = require("../helpers/source.js").readSrc("js/gameplay/three/three.mount.js");
	assert.equal(mount.match(/^registerLeanCamera\(\);/gm).length, 1); // TOP LEVEL, SO IT RUNS AFTER pieces.js's MODELS ARE AWAITED: A CLICK BEFORE THAT MOVES NO CAMERA
	assert.ok(mount.indexOf("export let view = null;") < mount.search(/^registerLeanCamera\(\);/m));
});
