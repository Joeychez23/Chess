/*
 *  arrow.js  --  chess frontend
 *	3D Engine Arrow
 *	The engine's best move (a replay's review, the analysis board) as a flat, translucent arrow lying on the 3D board, the 2D engine arrow's blue. One mesh per
 *	mounted view: a new move swaps its geometry (the old one disposed), no move hides it. Part of the "three" chunk
 *
 */

import { Shape, ShapeGeometry, MeshBasicMaterial, Mesh } from "three";
import { center, fileOf, rowOf, CELL_SIZE } from "./squares.js";
import { MARK_TOP_Y } from "./constants.js";

export const ARROW_Y = MARK_TOP_Y + 0.009; // ABOVE EVERY HIGHLIGHT KIND'S MARKS (constants.js markY)
export const ARROW_COLOR = 0x3d8bd4; // THE 2D ENGINE ARROW'S BLUE (draw/index.js drawAnnotations)
const SHAFT_HALF = CELL_SIZE * 0.125; // SHAFT A QUARTER OF A CELL WIDE
const HEAD_HALF = CELL_SIZE * 0.3; // HEAD 0.6 OF A CELL WIDE
const HEAD_LENGTH = CELL_SIZE * 0.5;
const TIP_INSET = CELL_SIZE * 0.1; // THE TIP STOPS JUST SHORT OF THE END SQUARE'S CENTER
const OPACITY = 0.6;

/**
 * @description A flat arrow from one square's center toward another's, lying in the XZ plane at ARROW_Y
 * @param  {[string]} from ["e2"]
 * @param  {[string]} to ["e4"]
 * @return {[BufferGeometry]} [world coordinates, nothing to place]
 */
export function arrowGeometry(from, to) {
	const x = center(fileOf(from));
	const z = center(rowOf(from));
	const dx = center(fileOf(to)) - x;
	const dz = center(rowOf(to)) - z;
	const length = Math.hypot(dx, dz);
	const [ux, uz] = [dx / length, dz / length];
	const tip = length - TIP_INSET;
	const neck = tip - HEAD_LENGTH;
	// ALONG THE MOVE, ACROSS IT -> THE SHAPE'S (x, y) = (WORLD x, -WORLD z), SO rotateX(-PI / 2) LAYS IT FLAT FACING UP
	const point = (along, across) => [x + along * ux - across * uz, -(z + along * uz + across * ux)];
	const outline = [[0, -SHAFT_HALF], [neck, -SHAFT_HALF], [neck, -HEAD_HALF], [tip, 0], [neck, HEAD_HALF], [neck, SHAFT_HALF], [0, SHAFT_HALF]];
	const shape = new Shape();
	outline.forEach(([along, across], i) => {
		const [px, py] = point(along, across);
		if (i === 0) { shape.moveTo(px, py); } else { shape.lineTo(px, py); }
	});
	return new ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, ARROW_Y, 0);
}

/**
 * @description Shows a move's arrow on a view's board, or hides it. Keeps one mesh per view (view.arrow), added to its scene the first time
 * @param  {[object]} view [the mounted 3D view, { scene, arrow }]
 * @param  {[array]} squares [["e2", "e4"], null for no arrow]
 */
export function showArrow(view, squares) {
	let mesh = view.arrow;
	if (!squares || squares[0] === squares[1]) { // NO MOVE, OR NONE TO POINT ALONG (A LENGTH OF 0 HAS NO DIRECTION)
		if (mesh) { mesh.visible = false; }
		return;
	}
	const geometry = arrowGeometry(squares[0], squares[1]);
	if (!mesh) {
		mesh = new Mesh(geometry, new MeshBasicMaterial({ color: ARROW_COLOR, transparent: true, opacity: OPACITY, depthWrite: false }));
		mesh.name = "engineArrow";
		view.arrow = mesh;
		view.scene.add(mesh);
	} else {
		mesh.geometry.dispose();
		mesh.geometry = geometry;
	}
	mesh.visible = true;
}
