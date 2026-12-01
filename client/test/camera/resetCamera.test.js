// MENU > RESET VIEW GLIDES (three/camera/index.js resetCamera(color, true)): A cameraTurn LIKE FLIP BOARD'S THAT ENDS EXACTLY WHERE THE INSTANT RESET PUTS THE CAMERA. camera/ ON A STUBBED BOARD,
// AS client/test/camera/openingCamera.test.js: A RESOLVE HOOK SWAPS ITS index.js, pointer/index.js, room.js, monitor.js & autoLean.js FOR test/helpers/cameraStub.mjs PLUS A COUNTED stopGlide
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const reduce = { matches: false, addEventListener() {} }; // constants.js REDUCE: THE TESTS FLIP IT
global.window = { matchMedia: (q) => (/reduce/.test(q) ? reduce : { matches: false, addEventListener() {} }), addEventListener() {}, devicePixelRatio: 1 };
global.getComputedStyle = () => ({ paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0" });
global.stopGlides = 0;
const STUB = pathToFileURL(path.join(__dirname, "../helpers/cameraStub.mjs")).href;
const BOARD = "data:text/javascript," + encodeURIComponent(`export * from "${STUB}"; export function stopGlide() { globalThis.stopGlides++; }`);
const SWAPPED = new Set(["../index.js", "../pointer/index.js", "../room/room.js", "../monitor/monitor.js", "./autoLean.js"]);
registerHooks({
	resolve: (specifier, context, next) => (context.parentURL && /\/three\/camera\/(index|camera\.glide|camera\.lean|wheelZoom)\.js$/.test(context.parentURL) && SWAPPED.has(specifier)
		? { url: BOARD, shortCircuit: true } : next(specifier, context)),
});
const THREE = require("../../../node_modules/three/build/three.module.js");
const { BOARD_SIZE, FOV, MAX_DISTANCE, FLIP_MS, ZOOM_MS } = require("../../src/js/gameplay/three/constants.js");
const camera = require("../../src/js/gameplay/three/camera/index.js");
const board = require(path.join(__dirname, "../helpers/cameraStub.mjs"));

// camera/ ON A STUBBED BOARD (THE LIBRARY'S VIEW, A ROOM TO TURN), ITS CAMERA ORBITED TO azimuth, PANNED & ZOOMED
function mounted(side, azimuth) {
	const cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 1000);
	const controls = { target: new THREE.Vector3(), maxDistance: MAX_DISTANCE, maxTargetRadius: BOARD_SIZE / 2, minDistance: 12, update() { cam.lookAt(this.target); } };
	const room = new THREE.Group();
	const v = { camera: cam, controls, container: { clientWidth: 1440, clientHeight: 900 }, renderer: { setPixelRatio() {}, setSize() {} }, small: null, phone: false, side, room, tableArgs: null, table: null, cards: null, dealHome: null, pileBox: null, animations: { add() {} }, leaving: [], cameraTurn: null };
	board.setView(v);
	camera.resize();
	camera.placeCamera(camera.sideAngle(side));
	camera.setRoomSide(side);
	controls.target.set(2, 0, -1);
	cam.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(40, 0.7, azimuth)));
	cam.lookAt(controls.target);
	return v;
}
const at = (vec) => [vec.x, vec.y, vec.z];
const near = (a, b, msg) => a.forEach((n, i) => assert.ok(Math.abs(n - b[i]) < 1e-9, `${msg}: ${a} vs ${b}`));
function instant(side, azimuth, color) { // WHERE THE INSTANT RESET PUTS IT
	const v = mounted(side, azimuth);
	camera.resetCamera(color);
	return { position: at(v.camera.position), target: at(v.controls.target), room: v.room.rotation.y };
}

test("reset view glides: it starts where the camera is and ends exactly where the instant reset puts it, from either side to either side", () => {
	for (const [side, azimuth] of [["w", 0.4], ["w", 2.8], ["b", Math.PI - 0.3], ["b", -1.2]]) {
		for (const color of ["w", "b"]) {
			const want = instant(side, azimuth, color);
			const v = mounted(side, azimuth), was = at(v.camera.position);
			camera.resetCamera(color, true);
			assert.ok(v.cameraTurn && v.cameraTurn.reset, "a reset turn");
			assert.equal(v.side, color);
			camera.stepCamera(1000);
			near(at(v.camera.position), was, "no jump on the first frame");
			camera.stepCamera(1000 + v.cameraTurn.reset.duration / 2);
			assert.ok(v.cameraTurn, "still gliding halfway");
			camera.stepCamera(1000 + v.cameraTurn.reset.duration);
			assert.equal(v.cameraTurn, null, "landed");
			assert.deepEqual(at(v.camera.position), want.position, `${side} ${azimuth} -> ${color}: the position`);
			assert.deepEqual(at(v.controls.target), want.target, `${side} ${azimuth} -> ${color}: the target`);
			assert.equal(v.room.rotation.y, want.room, "the room on the side's angle");
		}
	}
});

test("reset view glides the short way round, a long turn over FLIP_MS and a short one over ZOOM_MS", () => {
	let v = mounted("w", -2.5);
	camera.resetCamera("b", true); // -2.5 -> PI THE SHORT WAY IS DOWN TO -PI
	assert.ok(Math.abs(v.cameraTurn.to + Math.PI) < 1e-9, `to ${v.cameraTurn.to}`);
	assert.equal(v.cameraTurn.reset.duration, ZOOM_MS);
	camera.stepCamera(0);
	camera.stepCamera(ZOOM_MS / 2);
	const offset = v.camera.position.clone().sub(v.controls.target);
	const mid = Math.atan2(offset.x, offset.z);
	assert.ok(mid < -2.5 && mid > -Math.PI, `halfway at ${mid}`);
	v = mounted("w", 0.3);
	camera.resetCamera("b", true);
	assert.equal(v.cameraTurn.reset.duration, FLIP_MS);
	v = mounted("w", 0.3);
	camera.resetCamera("w", true);
	assert.equal(v.cameraTurn.reset.duration, ZOOM_MS);
	assert.ok(Math.abs(v.cameraTurn.to) < 1e-9);
});

test("landTurn lands a reset glide at the default spot", () => {
	for (const color of ["w", "b"]) {
		const want = instant("w", 1.1, color);
		const v = mounted("w", 1.1);
		camera.resetCamera(color, true);
		camera.stepCamera(0);
		camera.stepCamera(100);
		camera.landTurn();
		assert.equal(v.cameraTurn, null);
		assert.deepEqual(at(v.camera.position), want.position);
		assert.deepEqual(at(v.controls.target), want.target);
		assert.equal(v.room.rotation.y, want.room);
	}
});

test("reset view stays instant with animate false or reduce motion", () => {
	const want = instant("w", 1.1, "b");
	for (const [animate, reduced] of [[false, false], [undefined, false], [true, true]]) {
		reduce.matches = reduced;
		try {
			const v = mounted("w", 1.1);
			camera.resetCamera("b", animate);
			assert.equal(v.cameraTurn, null);
			assert.deepEqual(at(v.camera.position), want.position);
			assert.deepEqual(at(v.controls.target), want.target);
		} finally { reduce.matches = false; }
	}
});

test("placeCamera stops the controls' glide before it updates them", () => {
	mounted("w", 0);
	const before = global.stopGlides;
	camera.placeCamera(0);
	assert.equal(global.stopGlides, before + 1);
});

test("placeCamera drops a pending wheel zoom: the last of a notch doesn't dolly on from the new spot", () => {
	const v = mounted("w", 0);
	v.wheelZoom = { pending: 0.2, last: 1000 };
	camera.placeCamera(0);
	assert.deepEqual(v.wheelZoom, { pending: 0, last: null });
});

test("a promotion deal framed after a pan to the edge lifts the pan limit to the frame's target, and its end puts it back", () => {
	const v = mounted("w", 0);
	v.room.updateMatrixWorld();
	const toColumn = new THREE.Vector3(-1, 0, 0).transformDirection(v.room.matrixWorld); // DEAL_SHIFT IS NEGATIVE: THE COLUMN'S AT -x
	v.controls.target.copy(toColumn).multiplyScalar(11); // PANNED NEAR THE PAN LIMIT, ON THE COLUMN'S SIDE
	v.camera.position.copy(v.controls.target).add(new THREE.Vector3(0, 12, 6)); // CLOSE IN: THE COLUMN IS OFF SCREEN
	v.camera.lookAt(v.controls.target);
	const limit = v.controls.maxTargetRadius;
	camera.frameDeal(false);
	assert.ok(v.dealHome, "framed");
	const radius = Math.hypot(v.controls.target.x, v.controls.target.z);
	assert.ok(radius > limit, `the frame's target (${radius}) is past the pan limit (${limit})`);
	assert.ok(v.controls.maxTargetRadius >= radius, `the limit (${v.controls.maxTargetRadius}) lets update() leave it there`);
	camera.unframeDeal(false);
	assert.equal(v.controls.maxTargetRadius, limit, "back to resize's limit");
});
