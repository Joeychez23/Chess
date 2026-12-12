// The eased wheel zoom: a wheel notch's dolly closes on its goal over a few frames (WHEEL_ZOOM_MS) instead of
// OrbitControls' one-frame jump. The amount is kept in log distance, so notches and trackpad deltas add up
import { view, requestRender } from "../three.mount.js";
import { monitorIdle } from "../three.idle.js";
import { scriptedMove } from "./camera.glide.js";
import { WHEEL_ZOOM_MS, REDUCE } from "../constants.js";

const NOTCH = Math.log(1 / 0.95); // ONE 100-DELTA NOTCH: OrbitControls' 5%
const DONE = 1e-4; // UNDER THIS MUCH LEFT, THE LAST FRAME TAKES IT ALL

/* ---------------------------------------------------------------- */
// Wheel
/* ---------------------------------------------------------------- */

// The container's capture-phase wheel listener: takes the wheel from OrbitControls' own (on the canvas below) and
// adds it to the pending zoom
export function onWheelZoom(e) {
	if (!view || !view.controls || view.zoom || !monitorIdle()) { return; }
	const { controls, camera } = view;
	if (!controls.enabled || !controls.enableZoom || controls.state !== -1) { return; } // OrbitControls ignores it too
	e.preventDefault();
	e.stopPropagation();
	// As OrbitControls' _customWheelEvent
	let dy = e.deltaY;
	if (e.deltaMode === 1) { dy *= 16; }
	else if (e.deltaMode === 2) { dy *= 100; }
	// A TRACKPAD PINCH, NOT A WHEEL TURNED WITH CONTROL HELD. shortcut: private OrbitControls field (three 0.187), recheck on a three upgrade
	if (e.ctrlKey && !controls._controlActive) { dy *= 10; }
	const zoom = view.wheelZoom || (view.wheelZoom = { pending: 0, last: null });
	const distance = Math.min(Math.max(camera.position.distanceTo(controls.target), controls.minDistance), controls.maxDistance); // update() CLAMPS IT FIRST
	const step = controls.zoomSpeed * dy * 0.01 * NOTCH; // POSITIVE: FARTHER
	zoom.pending = Math.min(Math.max(zoom.pending + step, Math.log(controls.minDistance / distance)), Math.log(controls.maxDistance / distance));
	// As OrbitControls' onMouseWheel: pointer/index.js cancels a Flip Board turn and sets view.leanMoved on these
	controls.dispatchEvent({ type: "start" });
	controls.dispatchEvent({ type: "end" });
	if (REDUCE.matches) {
		const amount = zoom.pending;
		zoom.pending = 0;
		controls.dollyIn(Math.exp(amount));
	} else { requestRender(); }
}

/* ---------------------------------------------------------------- */
// Frame
/* ---------------------------------------------------------------- */

// Called by frame() before its controls update: moves the camera a share of what's pending. True when it moved (its
// dollyIn already ran the controls' update)
export function stepWheelZoom(now) {
	const zoom = view && view.wheelZoom;
	if (!zoom || !zoom.pending) {
		if (zoom) { zoom.last = null; }
		return false;
	}
	if (scriptedMove() || !monitorIdle()) { // A SCRIPTED MOVE TAKES THE CAMERA
		stopWheelZoom();
		return false;
	}
	const dt = zoom.last === null ? 1000 / 60 : now - zoom.last;
	zoom.last = now;
	const share = 1 - Math.exp(-dt / WHEEL_ZOOM_MS);
	let amount = zoom.pending * share;
	if (Math.abs(zoom.pending - amount) < DONE) { amount = zoom.pending; }
	zoom.pending -= amount;
	view.controls.dollyIn(Math.exp(amount)); // radius * exp(amount), and its update() fires "change"
	return true;
}

// Drops anything pending (unmount, context lost)
export function stopWheelZoom() {
	if (view && view.wheelZoom) { view.wheelZoom.pending = 0; view.wheelZoom.last = null; }
}
