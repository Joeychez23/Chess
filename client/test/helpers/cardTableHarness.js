/*
 *  cardTableHarness.js  --  chess frontend test helper
 *	The card table with real three.js in node: a stub page whose canvases record what is drawn, a stand-in card template, the table mounted
 *	with its animations stepped by hand, a ray straight down, & a check that a plaque is on screen. Sets global.document only: each test file
 *	sets its own global.window first, because constants.js reads it as it loads.
 *
 */

const assert = require("node:assert/strict");
const THREE = require("../../../node_modules/three/build/three.module.js"); // THE SAME COPY cardTable/ IMPORTS

// A 2D CONTEXT THAT DRAWS NOTHING BUT KEEPS WHAT IS SET ON IT. record "text": canvas.seen, THE TEXT DRAWN SINCE ITS LAST clearRect;
// record "rects": canvas.rects, WHAT ITS LAST PAINT FILLED ([fillStyle, x, y, w, h])
function recordingContext(canvas, record) {
	const own = {};
	if (record === "text") {
		canvas.seen = [];
		Object.assign(own, { fillText: (t) => canvas.seen.push(t), clearRect: () => { canvas.seen.length = 0; } });
	}
	if (record === "rects") {
		canvas.rects = [];
		Object.assign(own, { clearRect: () => { canvas.rects = []; }, fillRect: (...r) => canvas.rects.push([ctx.fillStyle, ...r]) });
	}
	const ctx = new Proxy(own, { get: (o, k) => (k === "measureText" ? (t) => ({ width: String(t).length }) : k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
	return ctx;
}

// THE PAGE. appended (an array): KEEPS WHAT THE TABLE PUTS ON IT, EACH ELEMENT KEEPING ITS ATTRIBUTES & WHETHER IT WAS REMOVED
function installDocument({ record = null, appended = null } = {}) {
	global.document = {
		createElement(tag) {
			const el = appended ? { tag, width: 0, height: 0, textContent: "", setAttribute(k, v) { this[k] = v; }, remove() { this.removed = true; } }
				: tag === "canvas" ? { width: 0, height: 0 } : { setAttribute() {}, remove() {}, textContent: "" };
			if (tag === "canvas") { const ctx = recordingContext(el, record); el.getContext = () => ctx; }
			return el;
		},
		body: { append(el) { if (appended) { appended.push(el); } } },
	};
}

function template() { // A CARD: ITS FACE ON TOP LOOKING UP, ITS BACK UNDER IT LOOKING DOWN, ORIGIN AT ITS BOTTOM FACE
	const g = new THREE.Group();
	const face = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ name: "cardFace" }));
	face.position.y = 0.03;
	const back = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ name: "cardBack" }));
	g.add(face, back);
	return g;
}

// THE TABLE IN A NEW ROOM. run: EVERY ANIMATION TO ITS END; step(ms): ms OF THEM. BOTH LEAVE THE ROOM'S WORLD MATRICES CURRENT.
// THE TABLE IS REQUIRED HERE, NOT AT LOAD, SO A FILE THAT SETS ITS document INSIDE A TEST LOADS IT AFTER
function mountTable(opts = {}) {
	const { createCardTable } = require("../../src/js/gameplay/three/cardTable/index.js");
	const { createAnimations } = require("../../src/js/gameplay/three/animations.js");
	const room = new THREE.Group(), animations = createAnimations(() => {});
	let now = 0;
	const table = createCardTable({ template: template(), room, animations, requestRender() {}, ...opts });
	const run = () => { while (animations.step((now += 16))) { /* TO THE END */ } room.updateMatrixWorld(true); };
	const step = (ms) => { for (const end = now + ms; now < end;) { animations.step((now += 16)); } room.updateMatrixWorld(true); };
	return { room, table, run, step };
}

const rayDown = (x, z) => { const r = new THREE.Raycaster(); r.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0)); return r; };

// THE 8 CORNERS OF A PLAQUE, BEVEL INCLUDED (NOT ITS HIDDEN FOCUS FRAME), IN cam'S NDC. THE ROOM'S WORLD MATRICES MUST BE CURRENT
function plaqueCorners(m, cam) {
	m.geometry.computeBoundingBox();
	const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld), out = [];
	for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { out.push(new THREE.Vector3(x, y, z).project(cam)); }
	return out;
}

// EVERY CORNER OF A PLAQUE IS ON cam'S SCREEN. where: THE CASE BEING CHECKED, FOR THE MESSAGE. THE ROOM'S WORLD MATRICES MUST BE CURRENT
function assertPlaqueOnScreen(m, cam, where) {
	const corners = plaqueCorners(m, cam);
	assert.equal(corners.length, 8, `${m.userData.button}: every corner checked`);
	for (const q of corners) {
		assert.ok(Math.abs(q.x) <= 1 + 1e-6 && Math.abs(q.y) <= 1 + 1e-6, `${where}: ${m.userData.button} off screen at ndc (${q.x.toFixed(3)}, ${q.y.toFixed(3)})`);
	}
}

module.exports = { THREE, recordingContext, installDocument, template, mountTable, rayDown, assertPlaqueOnScreen };
