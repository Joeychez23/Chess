// Owns 3D board camera and framing behavior
import { view, requestRender } from "../three.mount.js";
import { monitorIdle } from "../three.idle.js";
import { setLabels } from "../board/board.js";
import { relayPlaques } from "../three.table.js";
import { fitCamera, spherical, corner, dealShift, UP, offset, glassCentre, glassSize, glassScale, glassNormal } from "./camera.scratch.js";
import { bisect } from "./bisect.js";
import { CARD_Y } from "../cardLayout.js";
import {
	PHONE_PIXEL_RATIO, SMALL_SCREEN, SMALL_FOV, FOV, MAX_TILT, MIN_DISTANCE, MAX_DISTANCE, SMALL_TILTS, FIT_NDC, PIECE_TOP,
	TAP_PX, BOARD_SIZE, CELL_SIZE, COLUMN_X, COLUMN_Z, DEAL_SHIFT, DEAL_NEAR, ZOOM_MS, NEAR, CAMERA_DISTANCE, CAMERA_HEIGHT,
	DESK_Y, ROOM_CAMERA_AIM, ROOM_CAMERA_DISTANCE, ROOM_CAMERA_HEIGHT, FLIP_MS, GLASS_CLEAR, REDUCE
} from "../constants.js";
import { MathUtils } from "three";
import { easeInOut } from "../../animate/timing.js";
import { turnRoom } from "../room/room.js";
import { zoomDistance } from "./zoom.js";
import { retryLean } from "./autoLean.js";
import { openingCamera } from "./openingCamera.js";
import { dealing, moveDealCamera, landDealEase, setNear, stopGlide } from "./camera.glide.js";
import { leanBack, takeLean, leanToHome } from "./camera.lean.js";
import { stopWheelZoom } from "./wheelZoom.js";

export { landDealEase } from "./camera.glide.js";
export { isCameraGesture } from "./camera.lean.js";

/* ---------------------------------------------------------------- */
// Mount
/* ---------------------------------------------------------------- */

// A Chess Cards game's opening spot is solved this long after a window drag's last resize (up to 20 ms a solve: not
// every frame)
export const CARD_SETTLE_MS = 100;
// The pixel density cap off a phone (a phone's is PHONE_PIXEL_RATIO), so 3x screens don't draw 9x the pixels
const MAX_PIXEL_RATIO = 2;

// Matches the drawing buffer and camera to the container (inside its safe area padding, css/board3D.css #board3D),
// pixel density capped so 3x phones don't draw 9x the pixels. A small screen also gets its camera limits for the new
// size. The ResizeObserver, orientationchange and the other callers keep a Chess Cards game's last opening spot mid-drag;
// only the settle timer's applySize(true) solves it for the new size
export function resize() {
	applySize(false);
}

// resize(), with `settled` true from the settle timer: the opening spot is solved for this size now
function applySize(settled) {
	const { renderer, camera, container, controls } = view;
	const style = getComputedStyle(container);
	const w = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
	const h = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
	if (!(w > 0 && h > 0)) { return; } // Hidden: keep the last size
	unframeDeal(false); // A deal is framed again below, for the new size: from its home as the new limits leave it
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, view.phone ? PHONE_PIXEL_RATIO : MAX_PIXEL_RATIO));
	renderer.setSize(w, h, false); // CSS sizes the canvas
	camera.aspect = w / h;
	camera.fov = SMALL_SCREEN.matches ? SMALL_FOV : FOV;
	camera.updateProjectionMatrix();
	// A new size: the plaques are laid again once the camera has settled (three.table.js relayPlaques)
	view.relayDue = view.relayDue || !(view.size && view.size.w === w && view.size.h === h);
	view.size = { w, h };
	view.small = SMALL_SCREEN.matches ? smallScreenCamera(h) : null;
	clearTimeout(view.cardSettle);
	const settling = !settled && view.table && view.cardSpotFor === view.table;
	// Mid-drag: the last size's spot
	if (settling) { view.cardSettle = setTimeout(() => applySize(true), CARD_SETTLE_MS); }
	else {
		view.cardSpot = cardHome(0);
		view.cardSpotFor = view.table;
	}
	const card = view.cardSpot; // A Chess Cards game: the limits also allow its opening spot for this size
	// No tilting or zooming out to where a square is under TAP_PX
	controls.maxPolarAngle = Math.max(view.small ? view.small.tilt : MAX_TILT, card ? card.tilt : 0);
	controls.maxDistance = Math.max(view.small ? Math.max(view.small.distance, MIN_DISTANCE) : MAX_DISTANCE, card ? card.distance : 0);
	// A narrow window's hand view looks past the board
	view.targetRadius = Math.max(BOARD_SIZE / 2, card ? Math.hypot(card.target.x, card.target.z) : 0);
	controls.maxTargetRadius = view.targetRadius;
	if (monitorIdle()) { controls.update(); } // A camera past the new limits (the phone was turned) moves inside them
	else { refitZoom(); } // At the monitor: the glass fills the new shape (the desk spot is clamped when it gets back, landHome)
	reframe();
	requestRender();
	if (!settling) { relayPlaques(); } // Not mid-drag: the camera is where the new limits leave it
}

/**
 * @description The small screen camera: the most tilted of SMALL_TILTS whose squares are TAP_PX tall at the distance
 * picked, or the steepest when none are (the biggest squares the screen allows: a phone on its side is about 8 squares
 * tall). The distance is the closest with room around the board & its pieces, or closer to make TAP_PX (edge pieces'
 * tops may go off screen), but never so close a square is off screen
 * @param  {[number]} h [the canvas's height in CSS pixels, view.camera has its new aspect & fov]
 * @return {[object]} { tilt, distance } [from straight down, from the center]
 */
function smallScreenCamera(h) {
	fitCamera.copy(view.camera);
	let fit;
	for (const tilt of SMALL_TILTS) {
		const squares = closest(tilt, () => cornersOnScreen(0, 1));
		const roomy = closest(tilt, () => cornersOnScreen(0, FIT_NDC) && cornersOnScreen(PIECE_TOP, 1));
		const tap = closest(tilt, () => smallestSquarePx(h) < TAP_PX); // Farther than this is under TAP_PX
		fit = { tilt, distance: Math.max(squares, Math.min(roomy, tap)) };
		aimFitCamera(tilt, fit.distance);
		if (smallestSquarePx(h) >= TAP_PX - 0.5) { break; } // TAP_PX, with half a pixel of slack
	}
	return fit;
}

// Puts fitCamera at tilt and distance from White's side (the board looks the same from Black's)
function aimFitCamera(tilt, distance) {
	fitCamera.position.setFromSpherical(spherical.set(distance, tilt, 0));
	fitCamera.lookAt(0, 0, 0);
	fitCamera.updateMatrixWorld();
}

// The closest distance at tilt where ok() is true (it must be true far away and false up close), found by halving 30
// times between 1 and 400
function closest(tilt, ok) {
	return bisect(1, 400, 30, function (distance) {
		aimFitCamera(tilt, distance);
		return ok();
	});
}

// A point projected onto a screen (project()'s) is inside ndc of it (1 is its edge)
function withinNdc(point, ndc) {
	return Math.abs(point.x) <= ndc && Math.abs(point.y) <= ndc;
}

// A point projected onto a screen is in front of the camera (z past 1 is behind it) & inside FIT_NDC
function inFrame(point) {
	return point.z < 1 && withinNdc(point, FIT_NDC);
}

// The board's 4 corners, y up, are inside ndc of fitCamera's screen (1 is its edge)
function cornersOnScreen(y, ndc) {
	return [-1, 1].every((x) => [-1, 1].every((z) => withinNdc(corner.set(x * BOARD_SIZE / 2, y, z * BOARD_SIZE / 2).project(fitCamera), ndc)));
}

// How tall the far row's squares are on fitCamera's screen in CSS pixels (the smallest: the tilt squashes the far side
// most)
function smallestSquarePx(h) {
	const back = corner.set(0, 0, -BOARD_SIZE / 2).project(fitCamera).y;
	const front = corner.set(0, 0, -BOARD_SIZE / 2 + CELL_SIZE).project(fitCamera).y;
	return Math.abs(back - front) / 2 * h;
}

/* ---------------------------------------------------------------- */
// Deal Framing
/* ---------------------------------------------------------------- */

// The card column's 4 corners, through the room's turn, are in front of camera and inside FIT_NDC of its screen
function columnInside(camera) {
	view.room.updateMatrixWorld();
	return COLUMN_X.every((x) => COLUMN_Z.every((z) => inFrame(corner.set(x, CARD_Y, z).applyMatrix4(view.room.matrixWorld).project(camera))));
}

// The whole card column is on the player's screen
function columnOnScreen() {
	view.camera.updateMatrixWorld();
	return columnInside(view.camera);
}

/**
 * @description Where the camera frames a deal from home: looking DEAL_SHIFT toward the column (in the room's turn),
 * from the closest point along home's view direction where the board's & the column's corners are all inside FIT_NDC
 * (closest()'s halving, on fitCamera)
 * @param  {[object]} home { position, target } [where the camera was before the deal]
 * @return {[object]} { position, target, near, distance } [world space, near: the camera's near plane there, distance:
 * from the target, what controls.maxDistance must allow]
 */
function framedSpot(home) {
	view.room.updateMatrixWorld();
	const target = dealShift.set(1, 0, 0).transformDirection(view.room.matrixWorld).multiplyScalar(DEAL_SHIFT).add(home.target).clone();
	return spotAlong(home, target, 1, () => cornersOnScreen(0, FIT_NDC) && columnInside(fitCamera));
}

/**
 * @description The closest spot looking at target along home's view direction where inside() holds for fitCamera there
 * (30 halvings between nearest and 400)
 * @param  {[object]} home { position, target }
 * @param  {[Vector3]} target [what the spot looks at]
 * @param  {[number]} nearest [the closest distance tried]
 * @param  {[function]} inside [() => boolean, reading fitCamera]
 * @return {[object]} { position, target, near, distance } [as framedSpot]
 */
function spotAlong(home, target, nearest, inside) {
	const along = home.position.clone().sub(home.target).normalize();
	fitCamera.copy(view.camera);
	const far = bisect(nearest, 400, 30, function (distance) {
		fitCamera.position.copy(target).addScaledVector(along, distance);
		fitCamera.lookAt(target);
		fitCamera.updateMatrixWorld();
		return inside();
	});
	return { position: target.clone().addScaledVector(along, far), target, near: DEAL_NEAR, distance: far };
}

// Where the player has the camera, as a deal's or an opened pile's home (view.dealHome): the lean's home when leaned in
// (takeLean)
function dealHomeFrom(lean) {
	const { camera, controls } = view;
	return {
		position: lean ? lean.position : camera.position.clone(),
		target: lean ? lean.target : controls.target.clone(),
		maxDistance: controls.maxDistance,
		back: false // back: on its way there (unframeDeal)
	};
}

// Moves the camera to frame the deal from view.dealHome, its zoom limit raised so it can stay there
function aimDeal(animate) {
	const spot = view.pileBox ? pileSpot(view.dealHome, view.pileBox) : framedSpot(view.dealHome);
	view.controls.maxDistance = Math.max(view.dealHome.maxDistance, spot.distance);
	// A target panned to the edge & shifted to the column can be off the board: update() would clamp it back (as framePile). Back in unframeDeal
	view.controls.maxTargetRadius = Math.max(view.targetRadius, Math.hypot(spot.target.x, spot.target.z));
	moveDealCamera(spot, animate, () => {});
}

/**
 * @description Frames a deal: when the card column isn't on screen (a phone's camera is fitted to the board) the camera
 * eases back & over until the board & the column both are, remembering where it was (view.dealHome). Nothing at the
 * monitor or with the column already on screen. A deal while the camera is still going back from the last one turns it
 * round to the frame, with the same home
 * @param  {[boolean]} animate [false cuts there (reduce motion)]
 */
export function frameDeal(animate) {
	if (!view.room || !monitorIdle()) { return; }
	const home = view.dealHome;
	if (home && !home.back && !view.pileBox) { return; } // Already framed, or on its way
	// An opened pile had the frame: it closes, the deal is framed from the same home
	if (view.pileBox) {
		view.pileBox = null;
		view.controls.maxTargetRadius = view.targetRadius;
		view.table.togglePile(null);
	}
	landTurn(); // Flip Board would take the camera elsewhere: the frame is worked out from where its turn ends
	if (home) { home.back = false; }
	else {
		const lean = takeLean(); // Leaned in (Auto Lean): the deal is framed from where the player had the camera, not the lean
		if (lean ? columnFrom(lean) : columnOnScreen()) {
			// The cards are in view from there: just back
			if (lean) { moveDealCamera({ position: lean.position, target: lean.target, near: NEAR }, animate, () => {}); }
			return;
		}
		view.dealHome = dealHomeFrom(lean);
	}
	aimDeal(animate);
}

/**
 * @description Ends a framed deal: the camera goes back exactly to where it was before it, & its zoom limit with it (an
 * orbit or zoom by hand while the cards were out is let go: the frame was the deal's). At the monitor it's where the
 * monitor hands the camera back to
 * @param  {[boolean]} animate [false cuts there]
 */
export function unframeDeal(animate) {
	const home = view.dealHome;
	if (!home) { // The promotion cards went back without a frame: Auto Lean may lean again
		retryLean();
		return;
	}
	const restore = function () {
		view.controls.maxDistance = home.maxDistance;
		view.controls.maxTargetRadius = view.targetRadius; // As resize set it: an opened pile's frame lifted it (framePile)
		view.dealHome = null;
		retryLean(); // The deal's or the opened pile's frame is over
	};
	if (!monitorIdle()) { // landHome() puts it there
		if (view.home) {
			view.home.position.copy(home.position);
			view.home.target.copy(home.target);
		}
		restore();
		return;
	}
	landTurn();
	home.back = true;
	moveDealCamera({ position: home.position, target: home.target, near: NEAR }, animate, restore);
}

/* ---------------------------------------------------------------- */
// Pile Framing
/* ---------------------------------------------------------------- */

/**
 * @description Where the camera reads an opened pile's column from (Chess Cards): looking at the column's middle from
 * the closest point along home's view direction where its 4 corners are inside FIT_NDC, never closer than the zoom limit
 * @param  {[object]} home { position, target } [where the camera was before the pile opened]
 * @param  {[object]} box { x0, x1, z0, z1 } [the column on the desk, room space (tableLayout.js columnBox)]
 * @return {[object]} { position, target, near, distance } [as framedSpot]
 */
function pileSpot(home, box) {
	view.room.updateMatrixWorld();
	const corners = [box.x0, box.x1].flatMap((x) =>
		[box.z0, box.z1].map((z) => corner.clone().set(x, DESK_Y, z).applyMatrix4(view.room.matrixWorld)));
	const target = corners[0].clone().add(corners[3]).multiplyScalar(0.5);
	return spotAlong(home, target, view.controls.minDistance, () => corners.every((p) => inFrame(corner.copy(p).project(fitCamera))));
}

/**
 * @description Frames an opened pile's column, or a hand card zoomed in on (cardTable.piles.js zoom), as a deal is framed,
 * with the same home (view.dealHome): the camera glides there, & back exactly where the player had it when the pile
 * closes or the zoom ends (unframeDeal). While it's framed Auto Lean stands down (leanIn: view.dealHome). Nothing at the
 * monitor or while the promotion cards are out
 * @param  {[object|null]} box [the column (tableLayout.js columnBox) or the card's footprint, again when it changed;
 * null: the pile closed]
 * @param  {[boolean]} animate [false cuts there (reduce motion)]
 */
export function framePile(box, animate) {
	if (!view || !view.room) { return; }
	if (!box) {
		if (view.pileBox) {
			view.pileBox = null;
			unframeDeal(animate);
		}
		return;
	}
	// shortcut: a pile opened by the keys meanwhile lies open unframed, open it again to frame it
	if (!monitorIdle() || dealing()) { return; }
	view.pileBox = box;
	// The column is off the board: the controls would pull the target back onto it at the first zoom or orbit (three
	// 0.187 OrbitControls.update clamps it). Back in unframeDeal
	view.controls.maxTargetRadius = Infinity;
	landTurn();
	if (view.dealHome) { view.dealHome.back = false; }
	else {
		view.dealHome = dealHomeFrom(takeLean()); // Leaned in (Auto Lean): home is where the player had the camera, as frameDeal
	}
	aimDeal(animate);
}

// After unframeDeal(false) for a new size, side or default spot: what was framed (a deal, or an opened pile) is framed
// again from there
function reframe() {
	if (dealing()) { frameDeal(false); }
	else if (view.pileBox) { framePile(view.pileBox, false); }
}

// The card column is on screen from spot { position, target } (columnOnScreen() for a camera that isn't there)
function columnFrom(spot) {
	fitCamera.copy(view.camera);
	fitCamera.position.copy(spot.position);
	fitCamera.lookAt(spot.target);
	fitCamera.updateMatrixWorld();
	return columnInside(fitCamera);
}

// The camera's near plane on the desk: a framed deal's is farther (DEAL_NEAR)
function deskNear() {
	return (view.dealHome && !view.dealHome.back ? DEAL_NEAR : NEAR);
}

// Flip Board during a framed deal: its home turns round the board's center as turnCamera() turns the camera, to angle
// around what it looks at
function turnDealHome(angle) {
	const { position, target } = view.dealHome;
	const by = angle - Math.atan2(position.x - target.x, position.z - target.z);
	position.applyAxisAngle(UP, by);
	target.applyAxisAngle(UP, by);
}

// A Chess Cards game's opening spot angle radians around the board, for the canvas's size (openingCamera.js); null in
// any other game, before the first size, or before the room has its table (no hand to show, and the baize stage's fog
// would swallow a board that far off)
function cardHome(angle) {
	return (view.table && view.size ? openingCamera({ fov: view.camera.fov, width: view.size.w, height: view.size.h, angle }) : null);
}

// Puts the camera at its default spot angle radians around the board from White's side (0 White, PI Black), looking at
// the board (the library's view: a little past its center). A small screen's is steeper and fits the board to it
// (smallScreenCamera). A Chess Cards game's shows the whole hand (cardHome): at a narrow window it can look past the
// board's far edge (resize's targetRadius)
export function placeCamera(angle) {
	const card = cardHome(angle);
	view.controls.target.set(0, 0, 0); // Undoes any pan
	if (card) {
		view.controls.target.copy(card.target);
		view.camera.position.copy(card.position);
	} else if (view.small) {
		view.camera.position.setFromSpherical(spherical.set(view.small.distance, view.small.tilt, angle));
	} else if (view.phone) {
		view.camera.position.set(CAMERA_DISTANCE * Math.sin(angle), CAMERA_HEIGHT, CAMERA_DISTANCE * Math.cos(angle));
	} else { // The library's view: the monitor across the board is in it
		view.controls.target.set(-ROOM_CAMERA_AIM * Math.sin(angle), 0, -ROOM_CAMERA_AIM * Math.cos(angle));
		view.camera.position.set(ROOM_CAMERA_DISTANCE * Math.sin(angle), ROOM_CAMERA_HEIGHT, ROOM_CAMERA_DISTANCE * Math.cos(angle));
	}
	stopGlide(); // A drag let go just before doesn't push it off the spot
	stopWheelZoom(); // Nor the last of a wheel notch
	view.controls.update(); // Looks at the target
}

// The camera's angle around what it looks at (0 White's side, PI Black's), wherever the player turned it
function cameraAzimuth() {
	offset.copy(view.camera.position).sub(view.controls.target);
	return Math.atan2(offset.x, offset.z);
}

// Turns the camera around what it looks at to angle, keeping the player's zoom, tilt and pan. turn (Flip Board's) also
// carries what it looks at round the board's center by the same angle: the library's view looks past the center, and
// from the other side that point is on the other side too
function turnCamera(angle, turn) {
	const { camera, controls } = view;
	spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));
	spherical.theta = angle;
	if (turn) { controls.target.copy(turn.target).applyAxisAngle(UP, angle - turn.from); }
	camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
	camera.lookAt(controls.target);
}

// Reset View's glide part of the way (k eased): what it looks at, its zoom, tilt & angle round it all together
function glideReset({ reset }, theta, k) {
	const { camera, controls } = view;
	controls.target.lerpVectors(reset.fromTarget, reset.toTarget, k);
	spherical.set(reset.fromRadius + (reset.toRadius - reset.fromRadius) * k, reset.fromPhi + (reset.toPhi - reset.fromPhi) * k, theta);
	camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
	camera.lookAt(controls.target);
}

// Turns the camera part of the way to its side (setSide), or glides it to its default spot (resetCamera), slow start
// and landing
export function stepCamera(now) {
	const turn = view.cameraTurn;
	if (turn.start === null) { turn.start = now; }
	const t = MathUtils.clamp((now - turn.start) / (turn.reset ? turn.reset.duration : FLIP_MS), 0, 1);
	const theta = turn.from + (turn.to - turn.from) * easeInOut(t);
	if (turn.reset) { glideReset(turn, theta, easeInOut(t)); } else { turnCamera(theta, turn); }
	// The room comes round with the camera: the board looks to turn on the desk
	if (view.room) { turnRoom(view.room, turn.roomFrom + (turn.roomTo - turn.roomFrom) * easeInOut(t)); }
	if (t >= 0.5) { setLabels(view.side); } // Side on to the board: the labels swap unseen
	if (t === 1) {
		view.cameraTurn = null;
		if (turn.reset) { placeCamera(sideAngle(view.side)); } // Exactly on the spot
		retryLean();
		// A deal framed from an orbited camera: the room turned by a different angle, frame it again
		if (view.dealHome && !view.dealHome.back) { aimDeal(true); }
		view.relayDue = true;
		// The prompt was laid as the turn began: an orbited camera lands elsewhere relative to the room
		relayPlaques();
		if (turn.reset) { reframe(); } // As the instant reset
	}
}

// A Flip Board turn in progress lands at once
export function landTurn() {
	if (!view.cameraTurn) { return; }
	if (view.cameraTurn.reset) { placeCamera(sideAngle(view.side)); } // Reset View's lands on its default spot
	else { turnCamera(view.cameraTurn.to, view.cameraTurn); }
	setLabels(view.side);
	setRoomSide(view.side);
	view.cameraTurn = null;
	view.relayDue = true;
	relayPlaques(); // As stepCamera's landing
}

// Around the board from White's side
export function sideAngle(color) {
	return (color === "b" ? Math.PI : 0);
}

// The room turns with the player's side, so the monitor is always across the board from them
export function setRoomSide(color) {
	if (view.room) { turnRoom(view.room, sideAngle(color)); }
}

/**
 * @description Where the camera sits to read the glass: square on to it, along its outward normal, far enough back
 * that it fills zoomDistance()'s share of the view. From the mesh's world matrix, so it follows the room as it turns
 * with the player's side
 * @return {[object]} { position, centre, near } [world space, near: the near plane that clips what's between the
 * camera & the glass]
 */
export function zoomSpot() {
	const { glass, camera } = view;
	glass.updateWorldMatrix(true, false);
	if (!glass.geometry.boundingBox) { glass.geometry.computeBoundingBox(); }
	const box = glass.geometry.boundingBox;
	box.getCenter(glassCentre);
	glass.localToWorld(glassCentre);
	box.getSize(glassSize);
	glass.getWorldScale(glassScale);
	const sizes = [0, 1, 2].map((i) => glassSize.getComponent(i) * Math.abs(glassScale.getComponent(i)));
	const thin = sizes.indexOf(Math.min(...sizes)); // The .glb has no normals: the glass's thinnest axis is its facing
	const [w, h] = sizes.filter((_, i) => i !== thin).sort((a, b) => b - a); // A 4:3 screen, wider than tall
	glassNormal.set(0, 0, 0).setComponent(thin, 1).transformDirection(glass.matrixWorld);
	// Outward is toward the board (the origin), across from the player
	if (glassNormal.x * glassCentre.x + glassNormal.z * glassCentre.z > 0) { glassNormal.negate(); }
	const distance = zoomDistance(w, h, camera.fov, camera.aspect);
	return {
		position: glassCentre.clone().addScaledVector(glassNormal, distance),
		centre: glassCentre.clone(),
		near: Math.max(NEAR, distance - GLASS_CLEAR)
	};
}

// Puts the camera at a spot, looking at its centre
export function setCameraAt({ position, centre, near }) {
	view.camera.position.copy(position);
	view.zoomLook.copy(centre);
	view.camera.lookAt(centre);
	setNear(near);
}

// Starts the camera's move to the glass, or back to the desk (from wherever it is: a zoom can turn back halfway)
export function zoomTo(back) {
	leanToHome();
	const to = back ? { position: view.home.position, centre: view.home.target, near: deskNear() } : zoomSpot();
	view.zoom = {
		from: view.camera.position.clone(),
		fromLook: view.zoomLook.clone(),
		fromNear: view.camera.near,
		to: to.position.clone(),
		toLook: to.centre.clone(),
		toNear: to.near,
		start: null,
		back
	};
}

// Moves the camera part of the way (now = Infinity lands it), slow start and landing, and tells the monitor when it
// arrives
export function stepZoom(now) {
	const zoom = view.zoom;
	if (zoom.start === null) { zoom.start = now; }
	const t = now === Infinity ? 1 : MathUtils.clamp((now - zoom.start) / ZOOM_MS, 0, 1);
	const along = MathUtils.smoothstep(t, 0, 1);
	view.camera.position.lerpVectors(zoom.from, zoom.to, along);
	view.zoomLook.lerpVectors(zoom.fromLook, zoom.toLook, along);
	view.camera.lookAt(view.zoomLook);
	setNear(zoom.fromNear + (zoom.toNear - zoom.fromNear) * along);
	if (t < 1) { return; }
	view.zoom = null;
	if (zoom.back) { view.monitor.left(); } // Idle: onMonitorShow() hands the camera back (landHome)
	else { view.monitor.arrived(); }
}

// The view changed shape at the monitor: the glass fills the new one
function refitZoom() {
	if (view.zoom && !view.zoom.back) {
		const spot = zoomSpot();
		view.zoom.to.copy(spot.position);
		view.zoom.toLook.copy(spot.centre);
		view.zoom.toNear = spot.near;
	} else if (!view.zoom && view.monitor.state === "zoomed") { setCameraAt(zoomSpot()); }
}

// Back on the desk: the camera where it was (a cut when the monitor went straight to idle), the controls on,
// leaveMonitor()'s promises resolved
export function landHome() {
	const { camera, controls } = view;
	view.zoom = null;
	leanToHome();
	if (view.home) {
		camera.position.copy(view.home.position);
		controls.target.copy(view.home.target);
		view.home = null;
	}
	setNear(deskNear());
	controls.enabled = true;
	controls.update(); // Looks at the target again, inside any new limits
	retryLean();
	// Cards dealt while the monitor was up (frameDeal waited for the desk): frame them now
	if (dealing() && !view.dealHome) { frameDeal(!REDUCE.matches); }
	view.leaving.splice(0).forEach((resolve) => resolve());
}

// Flip Board and Reset View take the camera from where the player has it: straight back to the desk from the monitor,
// not from Auto Lean's spot either, and from where a deal's camera move ends
function takeCameraForSide() {
	if (!monitorIdle()) { view.monitor.reset(); }
	leanBack(false);
	landDealEase();
}

// The instant landing on a side's default spot: the camera, the labels and the room there, a framed deal or pile framed
// again from it, Auto Lean asked again
function landAtSide(color) {
	placeCamera(sideAngle(color));
	setLabels(color);
	setRoomSide(color);
	reframe();
	retryLean();
}

/**
 * @description Puts the camera on a side of the board (Flip Board), turning it the short way around what it looks at
 * (keeping the player's zoom, tilt & pan) or setting it at its default at once. Pressing again mid-turn turns back from
 * where it is
 * @param  {[string]} color ['w' | 'b', the side the player looks from]
 * @param  {[boolean]} animate [false sets it at once (mount, reduce motion)]
 */
export function setSide(color, animate) {
	if (!view || view.side === color) { return; }
	takeCameraForSide();
	view.side = color;
	const angle = sideAngle(color);
	if (!animate) {
		view.cameraTurn = null;
		unframeDeal(false); // The side's default spot is a deal's new home
		landAtSide(color);
		return;
	}
	const from = cameraAzimuth();
	// Pressed again mid-turn: the room turns back from where it is
	const roomFrom = view.room ? view.room.rotation.y : sideAngle(color === "b" ? "w" : "b");
	view.cameraTurn = {
		from,
		to: from + Math.atan2(Math.sin(angle - from), Math.cos(angle - from)),
		start: null,
		roomFrom,
		roomTo: angle,
		target: view.controls.target.clone() // target: what the camera looked at as the turn began
	};
	if (view.dealHome) { turnDealHome(angle); } // A framed deal goes back to the new side
	requestRender();
}

/**
 * @description Puts the camera back at its default spot for a side (Reset View): at once, or gliding there as Flip
 * Board turns (stepCamera), from wherever it is
 * @param  {[string]} color ['w' | 'b', the side the player looks from]
 * @param  {[boolean]} animate [false sets it at once (mount, openCardCamera); reduce motion does too]
 */
export function resetCamera(color, animate = false) {
	if (!view) { return; }
	takeCameraForSide();
	const roomFrom = view.room ? view.room.rotation.y : sideAngle(view.side); // Mid-turn: the room comes round from where it is
	view.cameraTurn = null;
	unframeDeal(false); // The default spot is a deal's new home
	view.side = color;
	if (animate && !REDUCE.matches) {
		glideToReset(color, roomFrom);
		return;
	}
	landAtSide(color);
	requestRender();
}

// Starts Reset View's glide (a cameraTurn with reset): where it ends is where placeCamera puts the camera, worked out
// there and put back
function glideToReset(color, roomFrom) {
	const { camera, controls } = view;
	const position = camera.position.clone();
	const fromTarget = controls.target.clone();
	placeCamera(sideAngle(color));
	const to = spherical.setFromVector3(offset.copy(camera.position).sub(controls.target)).clone();
	const toTarget = controls.target.clone();
	camera.position.copy(position);
	controls.target.copy(fromTarget);
	controls.update();
	const from = spherical.setFromVector3(offset.copy(position).sub(fromTarget)).clone();
	const turnBy = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta)); // The short way
	view.cameraTurn = {
		from: from.theta,
		to: from.theta + turnBy,
		start: null,
		roomFrom,
		roomTo: sideAngle(color),
		target: fromTarget.clone(),
		reset: {
			fromTarget, toTarget, fromRadius: from.radius, toRadius: to.radius, fromPhi: from.phi, toPhi: to.phi,
			duration: Math.abs(turnBy) > Math.PI / 2 ? FLIP_MS : ZOOM_MS
		}
	};
	requestRender();
}

/**
 * @description A Chess Cards game's table was made (three.table.js setCardTable): the limits for its opening spot, & the
 * camera there. At the monitor the camera stays, & the opening spot is where it comes back to when it leaves
 */
export function openCardCamera() {
	resize();
	if (monitorIdle()) {
		resetCamera(view.side);
		return;
	}
	const card = cardHome(sideAngle(view.side));
	leanToHome(); // A lean's home would take its place on the way back (landHome)
	if (card && view.home) {
		view.home.position.copy(card.position);
		view.home.target.copy(card.target);
	}
}
