// CAMERA DAMPING: createControls TURNS ON OrbitControls' DAMPING (OFF FOR REDUCED MOTION), stopGlide ZEROES A GLIDE LET GO SO A SCRIPTED
// CAMERA MOVE ISN'T PUSHED BY IT, & A GLIDE'S "change" AFTER "end" STARTS NO GESTURE. THE REAL OrbitControls OVER A FAKE CANVAS; A RESOLVE
// HOOK SWAPS THE pointer/ FILES' IMPORTS FOR data: MODULES (NO WebGL): helpers/pointerStubs.js
const { test } = require("node:test");
const assert = require("node:assert/strict");

const media = { matches: false, addEventListener() {} }; // ONE OBJECT FOR EVERY QUERY: A TEST FLIPS REDUCE.matches THROUGH IT
global.window = { matchMedia: () => media, addEventListener() {}, devicePixelRatio: 1 };
const { installPointerStubs } = require("../helpers/pointerStubs.js");
const { ORBIT_STATE, fakeCanvas, letGo } = require("../helpers/orbitControls.js");
const view = installPointerStubs();
const THREE = require("../../../node_modules/three/build/three.module.js");
const { DAMPING, DRAG_PX } = require("../../src/js/gameplay/three/constants.js");
const { createControls } = require("../../src/js/gameplay/three/pointer/index.js");
const { stopGlide } = require("../../src/js/gameplay/three/camera/camera.glide.js");

function setup() {
	for (const k of Object.keys(view)) { delete view[k]; }
	const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500);
	camera.position.set(0, 40, 30);
	Object.assign(view, { side: "w", pointerType: "mouse", press: { x: 100, y: 100, time: 0 }, pointerAt: { x: 100, y: 100 }, controlsActive: false, cameraGesture: false, camera });
	const controls = createControls(camera, fakeCanvas());
	view.controls = controls;
	controls.update();
	return { controls, camera };
}

test("createControls turns damping on with DAMPING as its factor", () => {
	media.matches = false;
	const { controls } = setup();
	assert.equal(controls.enableDamping, true);
	assert.equal(controls.dampingFactor, DAMPING);
});

test("reduced motion: createControls leaves damping off", () => {
	media.matches = true;
	try {
		const { controls } = setup();
		assert.equal(controls.enableDamping, false);
	} finally { media.matches = false; }
});

test("a drag let go glides on over the next updates", () => {
	const { controls, camera } = setup();
	letGo(controls);
	controls.update();
	const after1 = camera.position.clone();
	controls.update();
	assert.ok(camera.position.distanceTo(after1) > 1e-4, "the camera keeps moving on the second update");
});

test("stopGlide zeroes the glide: the next updates leave the camera where it is", () => {
	const { controls, camera } = setup();
	letGo(controls);
	stopGlide();
	assert.deepEqual([controls._sphericalDelta.theta, controls._sphericalDelta.phi, controls._sphericalDelta.radius], [0, 0, 0]);
	assert.deepEqual(controls._panOffset.toArray(), [0, 0, 0]);
	const before = camera.position.clone();
	controls.update();
	controls.update();
	assert.ok(camera.position.distanceTo(before) < 1e-9);
});

test("stopGlide with no view controls does nothing", () => {
	setup();
	delete view.controls;
	assert.doesNotThrow(() => stopGlide());
});

test("a glide's change events after end start no camera gesture", () => {
	const { controls } = setup();
	controls.state = ORBIT_STATE.PAN; // A LEFT PRESS THE CONTROLS TOOK, A WOBBLE UNDER DRAG_PX
	controls.dispatchEvent({ type: "start" });
	controls.dispatchEvent({ type: "end" });
	controls.state = ORBIT_STATE.NONE;
	view.pointerAt = { x: 100 + DRAG_PX + 5, y: 100 }; // THE MOUSE MOVES OFF AFTER THE RELEASE WHILE THE CAMERA GLIDES
	controls.dispatchEvent({ type: "change" });
	assert.equal(view.cameraGesture, false);
	assert.equal(Boolean(view.leanMoved), false);
});
