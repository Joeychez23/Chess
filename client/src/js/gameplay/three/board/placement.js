// A piece mesh made for the scene and stood on its square (view.pieces)
import { view } from "../three.mount.js";
import { startYaw } from "../three.facing.js"; // Which way a piece faces
import { center, fileOf, rowOf } from "../squares.js";
import { createPiece, updateShadow } from "./pieces.js";
import { PIECE_SIZE } from "../constants.js";

// Puts a mesh on a square, both in view.pieces and in the scene
export function place(mesh, square) {
	view.pieces.set(square, mesh);
	mesh.userData.square = square;
	mesh.position.set(center(fileOf(square)), 0, center(rowOf(square)));
	// An unmoved knight faces the middle of its square's row
	if (mesh.userData.type === "n" && mesh.userData.yaw === undefined) { mesh.rotation.y = startYaw(mesh); }
	updateShadow(mesh);
}

export function addPiece(type, color) {
	const mesh = createPiece(type, color, PIECE_SIZE);
	view.scene.add(mesh);
	return mesh;
}
