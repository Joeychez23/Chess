// The one pointer ray of 3D input: aimAt() casts it from the camera through a point on the canvas, squareUnder() reads the
// tile under it. Every pick (a square, a card, the glass, the table) aims it first
import { Raycaster, Vector2 } from "three";
import { view } from "../three.mount.js";
import { monitorIdle } from "../three.idle.js";
import { BOARD_SIZE, tileAt } from "../squares.js";

export const raycaster = new Raycaster();
export const pointer = new Vector2(); // Normalized device coords (-1..1)

/**
 * @description Aims the ray from the camera through a point on the page
 * @param  {[number]} x [clientX]
 * @param  {[number]} y [clientY]
 * @return {[Raycaster]} [the ray, aimed]
 */
export function aimAt(x, y) {
	const rect = view.renderer.domElement.getBoundingClientRect();
	pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
	raycaster.setFromCamera(pointer, view.camera);
	return raycaster;
}

/**
 * @description Which tile a pointer event is over. The board is picked by tile, never through a piece's body: a tall
 * piece in front doesn't take the tile behind it. Leaves the ray aimed at the pointer (board/motion.js dragPoint and
 * tileHover.js fade read it)
 * @param  {[PointerEvent|MouseEvent]} e [any event with clientX & clientY]
 * @return {[string|null]} ["e4", or null when it's off the board or nothing is mounted]
 */
export function squareUnder(e) {
	if (!view || !monitorIdle()) { return null; } // At the monitor the board takes no input
	const hit = aimAt(e.clientX, e.clientY).intersectObject(view.plane, false)[0];
	return hit ? tileAt(hit.point.x, hit.point.z, BOARD_SIZE) : null;
}
