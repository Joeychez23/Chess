/*
 *  statusFxFrame.js  --  chess frontend test helper
 *	three/statusFx/index.js (the status effect frame) on a stubbed board. A resolve hook swaps the statusFx/ files' ../three.mount.js for
 *	helpers/threeStub.mjs (its view, requestRender; squares.js is the real one) and, when asked, ../bloom.js for a module source.
 *	The specifier list mirrors the statusFx/ files' import lines: a source move there is fixed here. Install before statusFx/ is first required.
 *
 */

const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");
const { Object3D, Group } = require("three");

const STUB = path.join(__dirname, "threeStub.mjs");

// bloom: A MODULE SOURCE FOR ../bloom.js (ELSE THE REAL ONE). RETURNS THE STUB BOARD (threeStub.mjs)
function installStatusFxStubs({ bloom = null } = {}) {
	registerHooks({
		resolve(specifier, context, next) {
			if (context.parentURL && context.parentURL.includes("/three/statusFx/")) {
				if (specifier === "../three.mount.js") { return { url: pathToFileURL(STUB).href, shortCircuit: true }; }
				if (specifier === "../bloom.js" && bloom) { return { url: "data:text/javascript," + encodeURIComponent(bloom), shortCircuit: true }; }
			}
			return next(specifier, context);
		},
	});
	return require(STUB);
}

// THE PAGE THE FRAME RUNS IN: REDUCED MOTION (reduce(on) FLIPS IT & TELLS ITS LISTENERS), A BADGE'S CANVAS THAT RECORDS EVERY fillText (drawn)
// & fillStyle (fills), document.body's appended ELEMENTS, & THE FRAME TIMERS RUNNING (timers, NEVER FIRED). THEN THE STUBS
function installFrame() {
	const media = { matches: false, fns: [], addEventListener(type, fn) { media.fns.push(fn); } };
	global.window = { matchMedia: () => media };
	const reduce = (on) => { media.matches = on; media.fns.forEach((fn) => fn({ matches: on })); };
	const drawn = [], fills = [], appended = [], timers = new Set();
	global.document = {
		createElement: () => ({ width: 0, height: 0, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, remove() {},
			getContext: () => new Proxy({ fillText: (t) => drawn.push(String(t)) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { if (k === "fillStyle") { fills.push(v); } return true; } }) }),
		body: { append: (el) => appended.push(el) },
	};
	global.setInterval = (fn, ms) => { const t = { fn, ms }; timers.add(t); return t; };
	global.clearInterval = (t) => timers.delete(t);
	return { reduce, drawn, fills, appended, timers, board: installStatusFxStubs() };
}

const FILES = "abcdefgh", index = (square) => (8 - Number(square[1])) * 8 + FILES.indexOf(square[0]);

// A CARDS VIEW'S BOARD: pieces { e2: "w:p1:p" }
function boardOf(pieces) {
	const sq = Array(64).fill(null);
	for (const [square, code] of Object.entries(pieces)) { const [c, id, t] = code.split(":"); sq[index(square)] = { id, c, t }; }
	return { sq };
}

// THE 3D BOARD: A MESH ON EACH SQUARE OF pieces, SET AS THE STUB BOARD'S VIEW
function meshes(pieces) {
	const v = { pieces: new Map(), scene: new Group(), anims: new Set() };
	require(STUB).setView(v);
	for (const square of Object.keys(pieces)) { v.pieces.set(square, mesh()); }
	return v;
}
function mesh() {
	const m = new Object3D();
	m.geometry = { boundingBox: { min: { y: 0 }, max: { y: 0.83 } } };
	return m;
}

module.exports = { installStatusFxStubs, installFrame, boardOf, meshes, mesh };
