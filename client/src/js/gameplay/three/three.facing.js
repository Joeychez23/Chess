// Which way a 3D piece faces: kings, queens, bishops and rooks up or down the board, knights left or right, as in 2D
import { view, requestRender } from "./three.mount.js";
import { fileOf } from "./squares.js";
import { REDUCE, TURN_MS } from "./constants.js";

// King, queen, bishop and rook face the way they last moved up or down the board, as in 2D (draw/facing.js
// awayFromRows): toward rank 8 (-Z) is rotation.y PI (model fronts face +Z), toward rank 1 is 0. One that hasn't moved
// faces the other side (createPiece). World sides, so a flip changes nothing.
// Knights face the way they last moved left or right (draw/facing.js rightFromFiles): the nose is +X, so toward the
// h-file is 0, toward the a-file PI. One that hasn't moved faces the middle (a - d face the h-file, e - h the a-file), as
// 2D's start (draw/facing.js startsRight). Pawns never turn
const FACING_PIECES = /[kqbrn]/;

export function yawToward(rankUp) {
	return (rankUp ? Math.PI : 0);
}

export function yawSide(towardH) {
	return (towardH ? 0 : Math.PI);
}

export function startYaw(mesh) {
	return (mesh.userData.type === "n" ? yawSide(fileOf(mesh.userData.square) < 4) : yawToward(mesh.userData.color === "w"));
}

export function storedYaw(mesh) {
	return mesh.userData.yaw ?? startYaw(mesh);
}

export function setYaw(mesh, yaw, store) {
	if (!FACING_PIECES.test(mesh.userData.type)) { return; }
	if (store) { mesh.userData.yaw = yaw; }
	mesh.userData.turn = null; // CANCELS A TURN IN FLIGHT (turnTo)
	mesh.rotation.y = yaw;
}

function sameYaw(a, b) {
	return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-6;
}

/**
 * @description Eases a king, queen, bishop, rook or knight round to a yaw the short way over TURN_MS, after a delay. The
 * turn in flight is userData.turn: a newer turnTo or a setYaw replaces it. Doesn't store userData.yaw (callers do)
 * @param {object} mesh the piece
 * @param {number} yaw the rotation.y to end at
 * @param {number} delay ms before it starts turning
 */
export function turnTo(mesh, yaw, delay = 0) {
	if (!FACING_PIECES.test(mesh.userData.type)) { return; }
	const turn = mesh.userData.turn;
	if (turn ? sameYaw(turn.yaw, yaw) : sameYaw(mesh.rotation.y, yaw)) { return; } // ALREADY GOING THERE, OR THERE
	if (REDUCE.matches || !view || !view.animations) { setYaw(mesh, yaw, false); return; }
	const token = mesh.userData.turn = { yaw };
	const from = mesh.rotation.y;
	const d = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from)); // THE SHORT WAY ROUND
	view.animations.add({ duration: TURN_MS, delay, update(k) {
		if (mesh.userData.turn !== token) { return; } // A NEWER TURN OR A setYaw TOOK OVER
		mesh.rotation.y = k >= 1 ? yaw : from + d * k;
		if (k >= 1) { mesh.userData.turn = null; }
	} });
}

// Turns a king, queen, bishop or rook the way a move goes up or down, a sideways move keeps its facing. A knight turns
// left or right. The turn eases in after the delay (turnTo)
export function faceTravel(mesh, from, to, delay = 0) {
	if (!FACING_PIECES.test(mesh.userData.type)) { return; }
	let yaw;
	if (mesh.userData.type === "n") { yaw = yawSide(fileOf(to) > fileOf(from)); }
	else if (from[1] !== to[1]) { yaw = yawToward(Number(to[1]) > Number(from[1])); }
	else { return; }
	mesh.userData.yaw = yaw;
	turnTo(mesh, yaw, delay);
}

/**
 * @description Turns the kings, queens, bishops, rooks & knights the way the 2D board's lists say (w_piece / b_piece,
 * w_knight / b_knight). A piece on a square its color's list doesn't name keeps its facing (a move the list hasn't
 * caught up with yet already turned it, animateMove)
 * @param  {[object]} facings [{ w: { square: "up" | "down" | "left" | "right" | null }, b: { ... } }, "up" toward rank 8,
 * "right" toward the h-file, null hasn't moved]
 */
export function setFacing(facings) {
	if (!view) { return; }
	for (const [square, mesh] of view.pieces) {
		const list = facings[mesh.userData.color] || {};
		if (!(square in list)) { continue; }
		const dir = list[square];
		mesh.userData.yaw = !dir ? undefined : dir === "left" || dir === "right" ? yawSide(dir === "right") : yawToward(dir === "up");
		const yaw = storedYaw(mesh);
		if (mesh.userData.turn && sameYaw(mesh.userData.turn.yaw, yaw)) { continue; } // ALREADY TURNING THERE (animateMove)
		if (!view.held || view.held.mesh !== mesh || !view.held.following) { setYaw(mesh, yaw, false); }
	}
	requestRender();
}
