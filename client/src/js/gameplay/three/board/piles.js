// The taken pieces' piles on the desk (the baize table without the room): which mesh stands in which pile spot, the
// flights there and the piles moved onto the desk when the room comes in
import { view, removePiece, requestRender } from "../three.mount.js";
import { pileSpots } from "../cardTable/takenPiles.js"; // Where the taken pieces stand on the desk
import { updateShadow, shadeOnGround } from "./pieces.js";
import { addPiece } from "./placement.js";
import { animate } from "./motion.js";
import { CELL_SIZE, DESK_Y } from "../constants.js";

// The baize table's height when the room isn't in
function pileY() {
	return (view.room ? DESK_Y : view.surroundings.userData.table.position.y);
}

// A mesh takes its pile spot (view.taken), turned as the spot says
function claimSpot(mesh, spot) {
	view.taken.set(spot.key, mesh);
	mesh.userData.spot = spot.key;
	mesh.userData.yaw = undefined;
	mesh.userData.turn = null; // A FACING TURN STILL RUNNING (turnTo) WOULD TURN IT OFF ITS SPOT
	mesh.rotation.y = spot.yaw;
}

// Puts a mesh where its pile spot says, on the desk (or the table)
function settle(mesh, spot) {
	claimSpot(mesh, spot);
	mesh.userData.ground = pileY();
	mesh.position.set(spot.x, mesh.userData.ground, spot.z);
	updateShadow(mesh);
	shadeOnGround(mesh);
}

/**
 * @description The room came in: the piles stand on the desk now, not the baize, and a piece on its way there lands on it.
 * Or it went out again (three.mount.js removeRoom): they stand on the baize
 * @param  {[object]} mountedView [the view the room was added to]
 */
export function regroundPiles(mountedView) {
	const ground = pileY();
	for (const mesh of mountedView.taken.values()) {
		mesh.userData.ground = ground;
		mesh.position.y = ground;
		updateShadow(mesh);
		shadeOnGround(mesh);
	}
	for (const anim of mountedView.anims) {
		if (anim.y1 !== 0 && anim.mesh.userData.spot) { anim.y1 = ground; }
	}
}

// The order of the piles' slots: far0, far1, ..., near0, ...
export function slotOf(key) {
	return Number(key.replace(/\D/g, ""));
}

/**
 * @description Stands the taken pieces in their piles on the desk (the baize table without the room). A piece
 * animateMove() just took off the board flies to its spot, a new one appears in place, one already in a right spot
 * stays. The rest are removed
 * @param  {[object[]]} captures [{ type, color }, in capture order, color is the taken piece's (gameplay/captures)]
 * @param  {[string|null]} playerColor ["w" or "b", the side the room is turned to, null counts as White]
 */
export function setTaken(captures, playerColor) {
	if (!view) { return; }
	const spots = pileSpots(captures, playerColor);
	const wanted = new Map(spots.map((spot) => [spot.key, spot]));
	for (const [key, mesh] of [...view.taken]) {
		const spot = wanted.get(key);
		if (spot && spot.type === mesh.userData.type && spot.color === mesh.userData.color) { continue; }
		view.taken.delete(key);
		// A flight to a spot that's gone
		for (const anim of [...view.anims]) {
			if (anim.mesh === mesh) {
				view.anims.delete(anim);
				anim.done();
			}
		}
		removePiece(mesh);
	}
	for (const spot of spots) {
		if (view.taken.has(spot.key)) { continue; }
		const arrived = [...view.arriving].find((mesh) => mesh.userData.type === spot.type && mesh.userData.color === spot.color);
		if (!arrived) {
			settle(addPiece(spot.type, spot.color), spot);
			continue;
		}
		view.arriving.delete(arrived);
		const { delay, duration } = arrived.userData.flight;
		claimSpot(arrived, spot);
		animate(arrived, spot.x, spot.z, { y1: pileY(), arc: CELL_SIZE * 1.5, delay, duration, onEnd: () => settle(arrived, spot) });
	}
	view.arriving.forEach(removePiece); // Not taken any more
	view.arriving.clear();
	requestRender();
}
