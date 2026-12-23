// THE REVIEW'S FLAT BEST-MOVE ARROW ON THE 3D BOARD (three/arrow.js): ITS SHAPE FROM SQUARE TO SQUARE AND THE ONE MESH PER VIEW, WITHOUT WebGL
const { test } = require("node:test");
const assert = require("node:assert/strict");

global.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) }; // constants.js READS REDUCE MOTION AS IT LOADS
const { Scene, Mesh } = require("three");
const { arrowGeometry, showArrow, ARROW_Y, ARROW_COLOR } = require("../../src/js/gameplay/three/arrow.js");
const { center, fileOf, rowOf, CELL_SIZE } = require("../../src/js/gameplay/three/squares.js");
const { MARK_TOP_Y } = require("../../src/js/gameplay/three/constants.js");

// [x, y, z] of every vertex (float32, so compared to 1e-5)
function vertices(geometry) {
	const position = geometry.getAttribute("position");
	const out = [];
	for (let i = 0; i < position.count; i++) { out.push([position.getX(i), position.getY(i), position.getZ(i)]); }
	return out;
}
const at = (square) => [center(fileOf(square)), center(rowOf(square))]; // [x, z]
const arrows = (scene) => scene.children.filter((child) => child instanceof Mesh);

test("the arrow is the 2D engine arrow's blue, just above every square mark", () => {
	assert.equal(ARROW_COLOR, 0x3d8bd4);
	assert.ok(ARROW_Y > MARK_TOP_Y, `${ARROW_Y} over ${MARK_TOP_Y}`);
});

test("an arrow lies flat at ARROW_Y", () => {
	const points = vertices(arrowGeometry("e2", "e4"));
	assert.ok(points.length >= 7);
	for (const [, y] of points) { assert.ok(Math.abs(y - ARROW_Y) < 1e-5, `y ${y}`); }
});

test("an arrow up the e-file is centred on the e-file", () => {
	const points = vertices(arrowGeometry("e2", "e4"));
	const xs = points.map(([x]) => x);
	const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
	assert.ok(Math.abs(mid - center(fileOf("e2"))) < 1e-5);
	assert.ok(Math.max(...xs) - Math.min(...xs) < CELL_SIZE); // NARROWER THAN A SQUARE
});

test("an arrow's tip reaches past the square before the end and stays within a cell of the end", () => {
	const points = vertices(arrowGeometry("e2", "e4"));
	const [, z4] = at("e4");
	const [, z3] = at("e3");
	const tip = Math.min(...points.map(([, , z]) => z)); // WHITE'S MOVES UP THE BOARD GO TO -z
	assert.ok(tip < z3, "past e3's center");
	assert.ok(Math.abs(tip - z4) < CELL_SIZE, "within a cell of e4's center");
	const tail = Math.max(...points.map(([, , z]) => z));
	assert.ok(Math.abs(tail - at("e2")[1]) < CELL_SIZE / 2, "starts at e2");
});

test("a knight's move is one straight arrow between the two centres", () => {
	const [x1, z1] = at("g1");
	const [x2, z2] = at("f3");
	const length = Math.hypot(x2 - x1, z2 - z1);
	const [dx, dz] = [(x2 - x1) / length, (z2 - z1) / length];
	for (const [x, , z] of vertices(arrowGeometry("g1", "f3"))) {
		const along = (x - x1) * dx + (z - z1) * dz;
		const across = Math.abs((x - x1) * -dz + (z - z1) * dx);
		assert.ok(along >= -1e-5 && along <= length + 1e-5, `along ${along}`);
		assert.ok(across <= CELL_SIZE * 0.3 + 1e-5, `across ${across}`); // HALF THE HEAD'S WIDTH
	}
});

test("showArrow adds one translucent mesh to the view's scene", () => {
	const view = { scene: new Scene() };
	showArrow(view, ["e2", "e4"]);
	const [mesh, ...rest] = arrows(view.scene);
	assert.equal(rest.length, 0);
	assert.equal(mesh.visible, true);
	assert.equal(mesh.material.color.getHex(), ARROW_COLOR);
	assert.equal(mesh.material.transparent, true);
	assert.equal(mesh.material.depthWrite, false);
});

test("a new arrow keeps the one mesh and disposes the old geometry", () => {
	const view = { scene: new Scene() };
	showArrow(view, ["e2", "e4"]);
	const [mesh] = arrows(view.scene);
	const old = mesh.geometry;
	let disposed = 0;
	old.dispose = () => { disposed++; };
	showArrow(view, ["g1", "f3"]);
	assert.equal(arrows(view.scene).length, 1);
	assert.equal(arrows(view.scene)[0], mesh);
	assert.notEqual(mesh.geometry, old);
	assert.equal(disposed, 1);
	assert.equal(mesh.visible, true);
});

test("no arrow hides the mesh, and the next arrow shows it again", () => {
	const view = { scene: new Scene() };
	showArrow(view, null); // NOTHING SHOWN YET: NOTHING TO HIDE
	assert.equal(arrows(view.scene).length, 0);
	showArrow(view, ["e2", "e4"]);
	showArrow(view, null);
	const [mesh] = arrows(view.scene);
	assert.equal(mesh.visible, false);
	showArrow(view, ["d2", "d4"]);
	assert.equal(mesh.visible, true);
	assert.equal(arrows(view.scene).length, 1);
});

test("each view gets its own mesh", () => {
	const first = { scene: new Scene() };
	const second = { scene: new Scene() };
	showArrow(first, ["e2", "e4"]);
	showArrow(second, ["e2", "e4"]);
	assert.equal(arrows(first.scene).length, 1);
	assert.equal(arrows(second.scene).length, 1);
	assert.notEqual(arrows(first.scene)[0], arrows(second.scene)[0]);
});

test("an arrow from a square to itself hides instead of drawing a shape with no direction", () => {
	const view = { scene: new Scene() };
	showArrow(view, ["e2", "e4"]);
	showArrow(view, ["e4", "e4"]);
	assert.equal(arrows(view.scene)[0].visible, false);
});

