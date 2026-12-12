// The status effects' shared kit: the soft dot & point size (Warded's motes, Frozen, Shaken), a canvas texture, the turns-left
// number (Hex, the sigil rings) & Marked's skull (Shaken's centre cage shows it too). A leaf: it imports no effect
import { DataTexture, MathUtils, LinearFilter, CanvasTexture, SRGBColorSpace } from "three";
import { FOV, SMALL_FOV, SMALL_SCREEN } from "../constants.js";

// WITH sizeAttenuation A POINT LOOKS tan(fov/2) TIMES ITS size IN WORLD UNITS (points.glsl.js), SO DIVIDE IT OUT
const tanHalf = () => Math.tan(MathUtils.degToRad((SMALL_SCREEN.matches ? SMALL_FOV : FOV) / 2)); // THE CAMERA'S LENS: A SMALL SCREEN USES THE LONGER ONE

/**
 * @description A point's size so it draws units piece units across on this mesh
 * @param  {[number]} units [piece units]
 * @param  {[Mesh]} mesh [the piece: its scale is world units per piece unit]
 * @return {[number]} PointsMaterial size
 */
export const pointSize = (units, mesh) => (units * (mesh.scale.y || 1)) / tanHalf();

/**
 * @description A soft round white dot (16x16, alpha falling off to clear at the edge), so points draw round, not square (wardedMotes.js, frozen.js & others). The caller disposes it
 * @return {[DataTexture]}
 */
export function dotTexture() {
	const n = 16, data = new Uint8Array(n * n * 4).fill(255);
	for (let y = 0; y < n; y++) {
		for (let x = 0; x < n; x++) { data[(y * n + x) * 4 + 3] = 255 * Math.max(0, 1 - Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2)) ** 0.7; }
	}
	const texture = new DataTexture(data, n, n);
	texture.magFilter = texture.minFilter = LinearFilter; // SMOOTH WHEN A DOT DRAWS BIG (THE HAZE), NOT STAIR-STEPPED
	texture.needsUpdate = true;
	return texture;
}

/**
 * @description A px square canvas & its sRGB texture, drawn once by draw (if given). The caller disposes the texture
 * @param  {[number]} px
 * @param  {[function]} draw [(ctx), optional]
 * @return {[object]} { ctx, texture }
 */
export function canvasTexture(px, draw) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = px;
	const ctx = canvas.getContext("2d");
	if (draw) { draw(ctx); }
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	return { ctx, texture };
}

/**
 * @description The turns left on a px square canvas: white Georgia over a glow (Hex's green, a sigil ring's own colour)
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[number]} px
 * @param  {[string]} text
 * @param  {[string]} glow [a CSS colour]
 */
export function drawTurnNumber(ctx, px, text, glow) {
	ctx.clearRect(0, 0, px, px);
	ctx.font = "bold 42px Georgia, serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.shadowColor = glow;
	ctx.shadowBlur = 8;
	ctx.fillStyle = "#fff";
	ctx.fillText(text, px / 2, px / 2 + 2);
}

const RED = "#d8262b";

// A SKULL ON A 128 CANVAS: CRANIUM & JAW, EYES, NOSE & TEETH CUT OUT, A RED HALO
function drawSkull(x) {
	x.translate(64, 64);
	x.shadowColor = RED;
	x.shadowBlur = 14;
	x.fillStyle = "#ff5048";
	x.beginPath();
	x.ellipse(0, -10, 40, 38, 0, 0, Math.PI * 2);
	x.fill();
	x.fillRect(-21, 14, 42, 22);
	x.globalCompositeOperation = "destination-out";
	x.beginPath();
	x.ellipse(-15, -7, 10, 11, 0, 0, Math.PI * 2);
	x.ellipse(15, -7, 10, 11, 0, 0, Math.PI * 2);
	x.fill();
	x.beginPath();
	x.moveTo(0, 6);
	x.lineTo(-5, 15);
	x.lineTo(5, 15);
	x.fill();
	for (let k = -1; k <= 1; k++) { x.fillRect(k * 10 - 2, 25, 4, 11); }
}

/**
 * @description A new texture of Marked's skull (Shaken's centre cage shows it as its core while the piece is also Marked, ruling 09:19). Its user disposes it
 * @return {[CanvasTexture]}
 */
export const skullMap = () => canvasTexture(128, drawSkull).texture;

// A piece's bounding box (piece units, undefined when its geometry has none) & what the effects read of it: a piece with no box
// stands 1 high from y 0, 0.35 either side of its axis. Plain numbers: the effects call these every frame
export const pieceBox = (mesh) => mesh.geometry && mesh.geometry.boundingBox;
export const pieceTop = (box) => (box ? box.max.y : 1);
export const pieceBase = (box) => (box ? box.min.y : 0);
export const pieceHalf = (box) => (box ? (box.max.x - box.min.x) / 2 : 0.35);
