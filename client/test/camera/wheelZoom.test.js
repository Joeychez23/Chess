// THE EASED WHEEL ZOOM (camera/wheelZoom.js): A WHEEL NOTCH'S DOLLY IS SPREAD OVER A FEW FRAMES INSTEAD OF ONE JUMP. THE REAL OrbitControls OVER A FAKE CANVAS;
// A RESOLVE HOOK SWAPS wheelZoom.js'S ../index.js & ../pointer/index.js FOR data: MODULES (NO WebGL), AS lean-cameraGestures DOES
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const reduce = { matches: false, addEventListener() {} };
global.window = { matchMedia: (q) => (/reduced-motion/.test(q) ? reduce : { matches: false, addEventListener() {} }), addEventListener() {}, devicePixelRatio: 1 }; // constants.js READS ITS MEDIA QUERIES AS IT LOADS
const STUBS = {
	"../index.js": `export const view = globalThis.__WZ_VIEW = {};
		export function requestRender() { globalThis.__WZ_RENDERS = (globalThis.__WZ_RENDERS || 0) + 1; }`,
	"../pointer/index.js": "export function monitorIdle() { return globalThis.__WZ_IDLE !== false; }",
};
registerHooks({
	resolve: (specifier, context, next) => (context.parentURL && /\/three\/camera\/wheelZoom\.js$/.test(context.parentURL) && STUBS[specifier]
		? { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true } : next(specifier, context)),
});
const THREE = require("../../../node_modules/three/build/three.module.js");
const { OrbitControls } = require("../../../node_modules/three/examples/jsm/controls/OrbitControls.js");
const { onWheelZoom, stepWheelZoom, stopWheelZoom } = require("../../src/js/gameplay/three/camera/wheelZoom.js");
const view = global.__WZ_VIEW;

function fakeCanvas() {
	return { style: {}, addEventListener() {}, removeEventListener() {}, ownerDocument: { addEventListener() {}, removeEventListener() {} }, getRootNode() { return { addEventListener() {}, removeEventListener() {} }; },
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), clientWidth: 800, clientHeight: 600, setPointerCapture() {}, releasePointerCapture() {} };
}
function setup() {
	for (const k of Object.keys(view)) { delete view[k]; }
	reduce.matches = false;
	global.__WZ_IDLE = true;
	global.__WZ_RENDERS = 0;
	const camera = new THREE.PerspectiveCamera(50, 4 / 3, 0.1, 500);
	camera.position.set(0, 30, 40); // DISTANCE 50
	const controls = new OrbitControls(camera, fakeCanvas());
	controls.minDistance = 10;
	controls.maxDistance = 100;
	controls.update();
	const events = [];
	controls.addEventListener("start", () => events.push("start"));
	controls.addEventListener("end", () => events.push("end"));
	view.camera = camera;
	view.controls = controls;
	return { camera, controls, events };
}
const distance = () => view.camera.position.distanceTo(view.controls.target);
const wheelEvent = (over = {}) => {
	const e = { deltaY: 100, deltaMode: 0, ctrlKey: false, clientX: 400, clientY: 300, prevented: false, stopped: false,
		preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...over };
	return e;
};
// RUNS FRAMES 16 ms APART UNTIL NOTHING MOVES; RETURNS HOW MANY MOVED
function settle(start = 1000) {
	let n = 0, now = start;
	while (stepWheelZoom(now) && n < 1000) { n++; now += 16; }
	return n;
}

test("one 100-delta notch reaches the same 5% OrbitControls gives, over several frames", () => {
	setup();
	onWheelZoom(wheelEvent({ deltaY: -100 })); // NEGATIVE: CLOSER
	assert.equal(distance(), 50, "nothing moves until a frame");
	assert.equal(stepWheelZoom(1000), true);
	const first = distance();
	assert.ok(first < 50 && first > 50 * 0.95, `the first frame takes only part of it (${first})`);
	const frames = settle(1016);
	assert.ok(frames >= 3, `spread over several frames (${frames})`);
	assert.ok(Math.abs(distance() - 50 * 0.95) < 1e-3, `ends at 5% closer (${distance()})`);
	assert.equal(stepWheelZoom(2000), false, "nothing pending: no move");
});

test("a positive delta zooms out by the same factor", () => {
	setup();
	onWheelZoom(wheelEvent({ deltaY: 100 }));
	settle();
	assert.ok(Math.abs(distance() - 50 / 0.95) < 1e-3, `${distance()}`);
});

test("many small trackpad deltas add up to one notch", () => {
	setup();
	for (let i = 0; i < 10; i++) { onWheelZoom(wheelEvent({ deltaY: -10 })); }
	settle();
	assert.ok(Math.abs(distance() - 50 * 0.95) < 1e-3, `${distance()}`);
});

test("the pending zoom is clamped to minDistance and maxDistance", () => {
	setup();
	for (let i = 0; i < 200; i++) { onWheelZoom(wheelEvent({ deltaY: -100 })); }
	assert.ok(view.wheelZoom.pending >= Math.log(10 / 50) - 1e-9, "pending stops at minDistance");
	settle();
	assert.ok(Math.abs(distance() - 10) < 1e-3, `${distance()}`);
	for (let i = 0; i < 200; i++) { onWheelZoom(wheelEvent({ deltaY: 100 })); }
	settle(5000);
	assert.ok(Math.abs(distance() - 100) < 1e-3, `${distance()}`);
});

test("a wheel dispatches start then end and takes the event from the canvas", () => {
	const { events } = setup();
	const e = wheelEvent();
	onWheelZoom(e);
	assert.deepEqual(events, ["start", "end"]);
	assert.equal(e.prevented, true);
	assert.equal(e.stopped, true);
	assert.equal(global.__WZ_RENDERS, 1, "asks for a frame");
});

test("the event is left alone in each guard case", () => {
	const cases = {
		"no view controls": () => { delete view.controls; },
		"a monitor zoom": () => { view.zoom = {}; },
		"the monitor is in use": () => { global.__WZ_IDLE = false; },
		"controls off": () => { view.controls.enabled = false; },
		"zoom off": () => { view.controls.enableZoom = false; },
		"a drag is on": () => { view.controls.state = 0; },
	};
	for (const [name, set] of Object.entries(cases)) {
		const { events } = setup();
		set();
		const e = wheelEvent();
		onWheelZoom(e);
		assert.equal(e.prevented, false, name);
		assert.equal(e.stopped, false, name);
		assert.deepEqual(events, [], name);
		assert.equal(Boolean(view.wheelZoom && view.wheelZoom.pending), false, name);
	}
});

test("reduce motion applies the whole notch at once", () => {
	setup();
	reduce.matches = true;
	onWheelZoom(wheelEvent({ deltaY: -100 }));
	assert.ok(Math.abs(distance() - 50 * 0.95) < 1e-6, `${distance()}`);
	assert.equal(stepWheelZoom(1000), false);
});

test("ctrlKey (a pinch) scales x10, deltaMode 1 x16, deltaMode 2 x100", () => {
	const cases = [[{ deltaY: -10, ctrlKey: true }, 100], [{ deltaY: -1, deltaMode: 1 }, 16], [{ deltaY: -1, deltaMode: 2 }, 100]];
	for (const [over, dy] of cases) {
		setup();
		onWheelZoom(wheelEvent(over));
		assert.ok(Math.abs(view.wheelZoom.pending - -dy * 0.01 * Math.log(1 / 0.95)) < 1e-12, JSON.stringify(over));
	}
});

test("a monitor zoom, a camera turn or a deal ease drops the pending zoom", () => {
	for (const key of ["zoom", "cameraTurn", "dealEase"]) {
		setup();
		onWheelZoom(wheelEvent());
		view[key] = {};
		assert.equal(stepWheelZoom(1000), false, key);
		assert.equal(view.wheelZoom.pending, 0, key);
		assert.equal(distance(), 50, key);
	}
});

test("stopWheelZoom drops anything pending", () => {
	setup();
	onWheelZoom(wheelEvent());
	stopWheelZoom();
	assert.equal(stepWheelZoom(1000), false);
	assert.equal(distance(), 50);
});

test("a long frame gap takes more of the zoom, and the first frame after a rest steps as a fresh one", () => {
	setup();
	onWheelZoom(wheelEvent({ deltaY: -100 }));
	const before = distance();
	stepWheelZoom(1000);
	const firstStep = before - distance();
	assert.equal(stepWheelZoom(2000), true); // A WHOLE SECOND LATER: ALL BUT NOTHING LEFT
	assert.ok(Math.abs(view.wheelZoom.pending) < 1e-4);
	settle(3000);
	onWheelZoom(wheelEvent({ deltaY: -100 }));
	const again = distance();
	stepWheelZoom(60000); // LONG AFTER THE LAST GLIDE: STILL ONE FRAME'S SHARE, NOT THE GAP'S
	assert.ok(Math.abs((again - distance()) / again - firstStep / before) < 1e-9);
});

test("a wheel turned with Control held is not a pinch: no x10", () => {
	const { controls } = setup();
	controls._controlActive = true; // OrbitControls' OWN KEYDOWN SETS IT
	onWheelZoom(wheelEvent({ deltaY: -100, ctrlKey: true }));
	assert.ok(Math.abs(view.wheelZoom.pending - Math.log(0.95)) < 1e-12);
});
