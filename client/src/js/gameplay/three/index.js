/*
 *  index.js  --  chess frontend
 *	3D Board
 *	The three.js board. Never imported statically: load.js pulls it in with import() when the player turns 3D on, so webpack
 *	puts it & three.js in their own "three" chunk & 2D players never download them. Named imports only, so the rest of
 *	three.js is tree-shaken out. It knows no chess rules & no socket: it only draws what it's told & reports squares.
 *	The board lies in the XZ plane centered on the origin, a1 bottom-left from White's side (+Z faces the camera)
 *
 */

import { Mesh } from "three";

import { view, removePiece, requestRender } from "./three.mount.js"; // mount() and unmount(), the room and the frame loop
import { showArrow } from "./arrow.js"; // The engine's best-move arrow (#584)
export { view, removePiece, requestRender, mount, whenDrawn, unmount } from "./three.mount.js";
export { yawToward, yawSide, storedYaw, setYaw, faceTravel, setFacing, turnTo } from "./three.facing.js"; // Which way a piece faces
import { fileOf, rowOf, center } from "./squares.js";
export { fileOf, rowOf, center, toCell } from "./squares.js";
import { place, addPiece } from "./board/placement.js";
export { place, addPiece } from "./board/placement.js";
export { setTaken, slotOf } from "./board/piles.js"; // The taken pieces' piles on the desk
export { homeYaw, shadeOnGround } from "./board/pieces.js";
export { setLabels } from "./board/board.js";
// The Chess Cards side: the promotion cards and a card game's table
export {
	hasCards, setPromotion, focusCard, dealDuel, flipDuel, endDuel, liftCard, dropCard, toggleCardPile, openCardPile, relayPlaques,
	showTableButtons, focusTableButton, pressTableButton, setCardTable
} from "./three.table.js";

export { perfLoaded } from "./perf.js"; // load.js gives it the chunk's download time
import "../../../css/board3D.css"; // #board3D, the controls hint and the perf readout: in this chunk, not the play bundle

import { landTurn, stepZoom } from "./camera/index.js";
import { putDownHeld, finishAnims } from "./board/motion.js";
// A Chess Cards piece's statuses, as effects or badges
import { focusStatuses } from "./statusFx/index.js";
export { syncStatuses, holdStatuses, pickStatuses } from "./statusFx/index.js";

export { isCameraGesture, setSide, resetCamera } from "./camera/index.js";
export { setMonitor, enterMonitor, leaveMonitor, monitorState, focusMonitor } from "./pointer/index.js";
export { setPickable } from "./pointer/tileHover.js";
export { setHeld, dropHeld, animateMove, animateUndo, glideHome } from "./board/motion.js";
export { playBoardStep } from "./board/motion.js"; // A Chess Cards answer's board steps (renderer/ boardStep3D)
import { HIGHLIGHTS } from "./constants.js";

export { squareUnder } from "./pointer/pointer.ray.js";

/* ---------------------------------------------------------------- */
// Pieces
/* ---------------------------------------------------------------- */

/**
 * @description Places the pieces to match the position, reusing meshes already right or moving spare ones. After load,
 * takebacks & restarts
 * @param  {[Chess]} chessInst [the chess.js instance, only its board() is read]
 */
export function syncFromBoard(chessInst) {
	if (!view) { return; }
	finishAnims();
	putDownHeld(); // On its square before the meshes are sorted, setHeld() lifts it again if it's still held
	const want = new Map(); // Square -> { type, color } still to place
	for (const row of chessInst.board()) {
		for (const piece of row) {
			if (piece) { want.set(piece.square, piece); }
		}
	}
	const spare = []; // Meshes on a square that changed
	for (const [square, mesh] of view.pieces) {
		const piece = want.get(square);
		if (piece && piece.type === mesh.userData.type && piece.color === mesh.userData.color) {
			want.delete(square);
			continue;
		}
		view.pieces.delete(square);
		spare.push(mesh);
	}
	for (const [square, piece] of want) {
		const index = spare.findIndex((mesh) => mesh.userData.type === piece.type && mesh.userData.color === piece.color);
		place(index >= 0 ? spare.splice(index, 1)[0] : addPiece(piece.type, piece.color), square);
	}
	spare.forEach(removePiece);
	view.arriving.forEach(removePiece); // A taken piece setTaken() never claimed
	view.arriving.clear();
	requestRender();
}

/**
 * @description Lands every moving piece, a Flip Board turn & a zoom to or from the monitor in progress at once (reduce
 * motion turned on mid-move)
 */
export function stopMotion() {
	if (!view) { return; }
	finishAnims();
	view.animations.finish();
	landTurn();
	if (view.zoom) { stepZoom(Infinity); }
	requestRender();
}

/**
 * @description Marks squares in one style, replacing that style's last marks. highlight([], kind) clears it
 * @param  {[string[]]} squares [["e4", ...]]
 * @param  {[string]} kind [a HIGHLIGHTS kind (constants.js): "legal", "capture", "last" (last move), "hint", "premove" (the queued
 * premove's two squares), "check", "cards" (a Chess Cards play's next squares), "cardFocus" or "focus" (the keyboard's square, a ring)]
 */
export function highlight(squares, kind) {
	if (!HIGHLIGHTS[kind]) { throw new Error(`Bad highlight kind: ${kind}`); }
	if (!view) { return; }
	const { geometry, material, y, meshes } = view.marks[kind];
	for (const [square, mesh] of meshes) { mesh.visible = squares.includes(square); }
	for (const square of squares) {
		if (meshes.has(square)) { continue; }
		const mesh = new Mesh(geometry, material); // One per square, made the first time it's marked
		mesh.position.set(center(fileOf(square)), y, center(rowOf(square)));
		view.scene.add(mesh);
		meshes.set(square, mesh);
	}
	requestRender();
}

/**
 * @description Shows the engine's best move (a replay's review, the analysis board) as a flat arrow on the board, or hides it (renderer.draw.js syncArrow3D)
 * @param  {[array]} squares [["e2", "e4"], null for none]
 */
export function setArrow(squares) {
	if (!view) { return; }
	showArrow(view, squares);
	requestRender();
}

/**
 * @description The squares a card play can go to next glow (their own highlight, so the 2D marks never clear them), &
 * the keyboard's one gets a ring
 * @param  {[string[]]} squares [["e4", ...], [] for none]
 * @param  {[string|null]} focus [the keyboard's square]
 */
export function highlightSquares(squares, focus = null) {
	highlight(squares, "cards");
	highlight(focus ? [focus] : [], "cardFocus");
	focusStatuses(focus); // Its piece's statuses, named before Enter picks it
}
