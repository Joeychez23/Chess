/*
 *  orbitControls.js  --  chess frontend test helper
 *	What the camera tests need to drive three's real OrbitControls in node: a fake canvas, its private state numbers & a glide let go.
 *	ORBIT_STATE & letGo mirror three 0.187's OrbitControls.js (_STATE, _sphericalDelta, _panOffset): check them on a three upgrade.
 *
 */

const ORBIT_STATE = { NONE: -1, ROTATE: 0, PAN: 2, TOUCH_DOLLY_ROTATE: 6 };

// A FAKE CANVAS THAT KEEPS ITS LISTENERS IN canvas.on[type], SO A TEST CAN FIRE THE CONTROLS' OWN HANDLERS
function fakeCanvas() {
	const on = {}, add = (type, fn) => { (on[type] = on[type] || []).push(fn); };
	return { on, style: {}, addEventListener: add, removeEventListener() {}, ownerDocument: { addEventListener() {}, removeEventListener() {} }, getRootNode() { return { addEventListener() {}, removeEventListener() {} }; },
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), clientWidth: 800, clientHeight: 600, setPointerCapture() {}, releasePointerCapture() {} };
}

// A DRAG LET GO WITH SPEED LEFT: WHAT OrbitControls' rotateLeft / pan LEAVE IN ITS DAMPING STATE
function letGo(controls) {
	controls._sphericalDelta.theta = 0.2;
	controls._panOffset.set(1, 0, 0);
}

module.exports = { ORBIT_STATE, fakeCanvas, letGo };
