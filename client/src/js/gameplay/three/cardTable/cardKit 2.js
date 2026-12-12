/* ---- The card table's kit: the cards' look and timings, the gold focus frame and a card's face, shared by the promotion cards
(promotionCards.js) and the Chess Cards table (index.js and its cardTable.*.js parts) ---- */

import { CanvasTexture, SRGBColorSpace, MeshBasicMaterial, Mesh, Shape, Path, ShapeGeometry } from "three";
import { CARD_SIZE } from "../cardLayout.js";

export const CARD_LIGHT = 0xCDBE9C; // A CARD'S FACE TINT ON THE BAIZE, TO MATCH THE BAKED DECK UNDER THE LAMP
export const CARD_BACK = 0x38080A; // THE BACK, A DEEP RED
export const HOVER_LIGHT = 0xFFFFFF; // A HOVERED OR FOCUSED FACE SHOWS ITS DRAWING UNTINTED
const FOCUS = { color: 0xFFC83D, opacity: 1 }; // THE KEYBOARD'S FRAME: HIGHLIGHTS.focus IN three/index.js
export const FRAME_GAP = 0.2; // THE GOLD FRAME'S INNER EDGE, THIS FAR OUTSIDE THE CARD...
export const FRAME_WIDTH = 0.5; // ...& ITS THICKNESS
export const SHADOW_SCALE = 1.1; // THE CONTACT SHADOW IS THIS MUCH BIGGER THAN THE CARD
export const SHADOW_OPACITY = 0.5;
export const SHADOW_DROP = 0.01; // UNDER THE CARD
export const FRAME_DROP = 0.005;
export const LIFT = 0.35; // HOW HIGH A HOVERED OR FOCUSED CARD FLOATS
export const LIFT_MS = 120;
export const DEAL_MS = 250;
export const DEAL_STAGGER_MS = 90;
export const STACK_STEP = 0.03; // THE CARDS' THICKNESS: HOW THEY LIE ON THE DECK
export const FACE_W = 512; // THE FACE TEXTURE'S SIZE, THE CARD'S 4.3 x 6: BIG ENOUGH FOR THE CORNER GLYPH TO READ
export const FACE_H = 716;

export const lerp = (a, b, k) => a + (b - a) * k;

/**
 * @description A gold rectangular frame lying flat (XZ), centred on the origin.
 * @param {number} w inner width
 * @param {number} h inner depth
 * @param {number} thickness how wide the frame is
 * @returns {ShapeGeometry} the frame, facing up
 */
export function frameGeometry(w, h, thickness) {
	const rect = (a, b) => [[-a / 2, -b / 2], [a / 2, -b / 2], [a / 2, b / 2], [-a / 2, b / 2]];
	const outer = new Shape();
	rect(w + thickness * 2, h + thickness * 2).forEach(([x, y], i) => (i ? outer.lineTo(x, y) : outer.moveTo(x, y)));
	const hole = new Path();
	rect(w, h).forEach(([x, y], i) => (i ? hole.lineTo(x, y) : hole.moveTo(x, y)));
	outer.holes.push(hole);
	return new ShapeGeometry(outer).rotateX(-0.5 * Math.PI);
}

/**
 * @description Finds the face & back meshes of a clone of the card template. three.js splits a two material object into one mesh per material, so they are found by material name
 * @param {Object3D} card the cloned template
 * @returns {{ face: Mesh, back: Mesh }|null} the two meshes, null when the template has no cardFace or cardBack
 */
export function findParts(card) {
	let face = null, back = null;
	card.traverse(function (o) {
		if (!o.isMesh || !o.material) { return; }
		if (o.material.name === "cardFace") { face = o; }
		else if (o.material.name === "cardBack") { back = o; }
	});
	return face && back ? { face, back } : null;
}

// A card's thickness (STACK_STEP) and a hair, so an overlapping card lies on the one under it
export const CARD_LAYER = STACK_STEP + 0.001;
// A lying card's base: just above the desk top
export const PILE_BASE_LIFT = 0.005;
// The duel cards' backs, as the baked green deck's
export const GREEN_BACK = 0x0E3B22;

/**
 * @description The keyboard's gold frame round a card, hidden: its material and the mesh. The caller adds it and frees both
 * @returns {{ mesh: Mesh, material: MeshBasicMaterial }}
 */
export function focusFrame() {
	const material = new MeshBasicMaterial({ color: FOCUS.color, opacity: FOCUS.opacity, transparent: FOCUS.opacity < 1, depthWrite: false });
	const mesh = new Mesh(frameGeometry(CARD_SIZE.w + FRAME_GAP * 2, CARD_SIZE.h + FRAME_GAP * 2, FRAME_WIDTH), material);
	mesh.visible = false;
	return { mesh, material };
}

// A card's own face: its canvas, texture and material (c.face is the face mesh). A face-down duel card gets one only when it flips
// (cardTable.duel.js paintDuel), not 12 blank ones per deal
export function giveFace(c) {
	c.canvas = document.createElement("canvas");
	c.canvas.width = FACE_W;
	c.canvas.height = FACE_H;
	c.texture = new CanvasTexture(c.canvas);
	c.texture.colorSpace = SRGBColorSpace;
	// The face quad's UVs run from the card's top edge at v = 0, like glTF reads them
	c.texture.flipY = false;
	c.faceMaterial = new MeshBasicMaterial({ map: c.texture, color: CARD_LIGHT });
	c.face.material = c.faceMaterial;
}
