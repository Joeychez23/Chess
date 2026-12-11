/*
 *  effectOpts.js  --  chess frontend test helper
 *	A status effect module's piece & opts, as statusFx/index.js make() gives them, for the tests that create one effect alone.
 *	Sets the window stub constants.js reads as it loads (stubWindow, also exported for a file that needs only that), so require this before constants.js.
 *
 */

// THE window constants.js READS AS IT LOADS; A window ALREADY THERE STAYS
function stubWindow() {
	global.window ??= { matchMedia: () => ({ matches: false, addEventListener() {} }) };
}
stubWindow();
const { Group, Object3D, Mesh, CylinderGeometry, MeshBasicMaterial } = require("three");

// A PIECE AS A REAL MESH: A CYLINDER top HIGH, ITS FOOT ON y 0
function cylinderPiece(top = 0.83, rTop = 0.12, rFoot = 0.34, material = new MeshBasicMaterial()) {
	const g = new CylinderGeometry(rTop, rFoot, top, 12, 8);
	g.translate(0, top / 2, 0);
	g.computeBoundingBox();
	const mesh = new Mesh(g, material);
	mesh.userData.opacity = 1;
	return mesh;
}

// A PIECE THAT IS ONLY ITS BOUNDING BOX ({ min, max })
function boxPiece(box) {
	const mesh = new Object3D();
	mesh.geometry = { boundingBox: box };
	mesh.userData.opacity = 1;
	return mesh;
}

// opts AS statusFx/index.js make() GIVES IT: root A CHILD OF THE MESH, squareRoot APART. fields: s & WHATEVER DIFFERS
function effectOpts(mesh, fields) {
	const root = new Group();
	mesh.add(root);
	return { id: "p1", left: 2, by: "w", square: "e4", mode: "effects", slot: 0, slots: 1, mesh, root, squareRoot: new Group(), reduce: false, ...fields };
}

module.exports = { stubWindow, cylinderPiece, boxPiece, effectOpts };
