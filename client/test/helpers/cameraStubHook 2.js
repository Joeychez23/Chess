/*
 *  cameraStubHook.js  --  chess frontend test helper
 *	Loads three/camera/ on a stubbed board: a resolve hook swaps the imports of camera/index.js, camera.glide.js, camera.lean.js & wheelZoom.js
 *	that need WebGL or a mounted board (three.mount.js, three.idle.js, board/board.js, three.table.js, room/room.js, zoom.js, autoLean.js) for
 *	helpers/cameraStub.mjs.
 *	installWheelZoomStubs does the same for wheelZoom.js alone, on its own view, render counter & monitorIdle.
 *	The specifier list mirrors those files' import lines: a source move there is fixed here. Call before camera/index.js is first required.
 *
 */

const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const STUB = path.join(__dirname, "cameraStub.mjs");
const SWAPPED = new Set(["../three.mount.js", "../three.idle.js", "../board/board.js", "../three.table.js", "../room/room.js", "./zoom.js", "./autoLean.js"]);
const GLIDE = pathToFileURL(path.join(__dirname, "../../src/js/gameplay/three/camera/camera.glide.js")).href;
const AUTO_LEAN = "virtual:autoLean";

// camera/index.js'S stopGlide (camera.glide.js's) IS THE STUB'S, NO DAMPED GLIDE HERE; countStopGlide: IT ADDS 1 TO globalThis.stopGlides. autoLean: A MODULE SOURCE FOR ./autoLean.js (ELSE THE STUB'S).
// RETURNS THE STUB BOARD (cameraStub.mjs)
function installCameraStubs({ countStopGlide = false, autoLean = null } = {}) {
	const board = pathToFileURL(STUB).href;
	const glide = "data:text/javascript," + encodeURIComponent(`export * from "${GLIDE}"; export function stopGlide() { ${countStopGlide ? "globalThis.stopGlides++;" : ""} }`);
	registerHooks({
		resolve(specifier, context, next) {
			if (context.parentURL && /\/three\/camera\/(index|camera\.glide|camera\.lean|wheelZoom)\.js$/.test(context.parentURL)) {
				if (specifier === "./autoLean.js" && autoLean) { return { url: AUTO_LEAN, shortCircuit: true }; }
				if (specifier === "./camera.glide.js" && context.parentURL.endsWith("/camera/index.js")) { return { url: glide, shortCircuit: true }; }
				if (SWAPPED.has(specifier)) { return { url: board, shortCircuit: true }; }
			}
			return next(specifier, context);
		},
		load: (url, context, next) => (url === AUTO_LEAN ? { format: "module", shortCircuit: true, source: autoLean } : next(url, context)),
	});
	return require(STUB);
}

// wheelZoom.js ALONE (& camera.glide.js, its scriptedMove), ON ITS OWN SMALLER STUBS: three.mount.js'S view (globalThis.__WZ_VIEW), A RENDER COUNTER
// (__WZ_RENDERS) & monitorIdle (FALSE ONLY WHEN __WZ_IDLE IS false). CALL BEFORE wheelZoom.js IS FIRST REQUIRED
function installWheelZoomStubs() {
	const stubs = {
		"../three.mount.js": `export const view = globalThis.__WZ_VIEW = {};
		export function requestRender() { globalThis.__WZ_RENDERS = (globalThis.__WZ_RENDERS || 0) + 1; }`,
		"../three.idle.js": "export function monitorIdle() { return globalThis.__WZ_IDLE !== false; }",
	};
	registerHooks({
		resolve: (specifier, context, next) => (context.parentURL && /\/three\/camera\/(wheelZoom|camera\.glide)\.js$/.test(context.parentURL) && stubs[specifier]
			? { url: "data:text/javascript," + encodeURIComponent(stubs[specifier]), shortCircuit: true } : next(specifier, context)),
	});
}

module.exports = { installCameraStubs, installWheelZoomStubs };
