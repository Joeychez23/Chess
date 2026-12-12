/*
 *  motionStubs.js  --  chess frontend test helper
 *	Loads the 3D board's motion in node. Resolve hooks swap the imports that need WebGL; each specifier list mirrors its file's import lines,
 *	so a source move there is fixed here. Install before the file is first required.
 *
 */

const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const STUB = path.join(__dirname, "threeStub.mjs");

// three/board/motion.js: ITS IMPORTS THAT NEED WebGL OR A MOUNTED BOARD ARE helpers/threeStub.mjs. RETURNS THAT STUB BOARD
const MOTION_STUBBED = new Set(["../three.mount.js", "../three.facing.js", "../pointer/pointer.ray.js", "./placement.js", "./piles.js", "./pieces.js"]);
function installMotionStubs() {
	registerHooks({
		resolve: (specifier, context, next) => (context.parentURL && context.parentURL.endsWith("/three/board/motion.js") && MOTION_STUBBED.has(specifier)
			? { url: pathToFileURL(STUB).href, shortCircuit: true } : next(specifier, context)),
	});
	return require(STUB);
}

// three/three.facing.js: ITS ./three.mount.js IS A MODULE WITH A LIVE view, fileOf & requestRender. RETURNS setView(v), WHICH SETS THAT view
const MOUNT = `export let view = null;
	globalThis.__FACING_SET_VIEW = (v) => { view = v; };
	export function fileOf(square) { return square.charCodeAt(0) - 97; }
	export function requestRender() {}`;
function installFacingStubs() {
	registerHooks({
		resolve: (specifier, context, next) => (context.parentURL && /\/three\/three\.facing\.js$/.test(context.parentURL) && specifier === "./three.mount.js"
			? { url: "data:text/javascript," + encodeURIComponent(MOUNT), shortCircuit: true } : next(specifier, context)),
	});
	return (v) => globalThis.__FACING_SET_VIEW(v);
}

module.exports = { installMotionStubs, installFacingStubs };
