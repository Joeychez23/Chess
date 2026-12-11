/*
 *  pointerStubs.js  --  chess frontend test helper
 *	Loads three/pointer/ in node: a resolve hook swaps the imports of pointer/index.js, pointer.cards.js, pointer.monitor.js, pointer.ray.js & three.idle.js
 *	that need WebGL or a mounted board (three.mount.js, board/board.js, camera/index.js, camera.glide.js, board/motion.js, tileHover.js, hint.js,
 *	monitor/screen.js, statusFx/index.js) for data: modules. pointer.ray.js is the real one but for squareUnder (view.squareAt), and
 *	camera.glide.js (loaded straight from a test) gets the same three.mount.js. The specifier list mirrors those files' import lines: a source move
 *	or a new WebGL import there is fixed here.
 *	Call installPointerStubs() before pointer/index.js is first required.
 *
 */

const path = require("node:path");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");

const RAY_URL = pathToFileURL(path.join(__dirname, "../../src/js/gameplay/three/pointer/pointer.ray.js")).href;
const MOUNT = `export const view = globalThis.__POINTER_VIEW;
	export function requestRender() {}`; // ONE SOURCE, SO BOTH SPECIFIERS GET THE SAME data: MODULE
const POINTER_STUBS = {
	"../three.mount.js": MOUNT,
	"./three.mount.js": MOUNT, // three.idle.js's: the real monitorIdle reads this view
	"./pointer.ray.js": `export { raycaster, pointer, aimAt } from "${RAY_URL}";
		export function squareUnder() { return globalThis.__POINTER_VIEW.squareAt || null; }`,
	"../board/board.js": "export function setLabels() {}",
	"../camera/camera.glide.js": "export function stopGlide() {}",
	"../camera/index.js": "export function setRoomSide() {} export function zoomTo() {} export function setCameraAt() {} export function zoomSpot() {} export function landHome() {} export function landTurn() {} export function landDealEase() {}",
	"../board/motion.js": "export function liftHeld() {}",
	"./tileHover.js": "export function hoverTile(e) { globalThis.__HOVERED = e; }", // THE LAST EVENT tileHover WAS GIVEN
	"../hint.js": "export function dismissHint() {}",
	"../monitor/screen.js": "export function redrawScreen() {}",
	"../statusFx/index.js": "export function tapStatuses() {}",
};

// RETURNS THE STUBBED three/index.js view, THE ONE OBJECT pointer/ READS & WRITES. A SECOND CALL RETURNS THE SAME view (THE STUB MODULE IS LOADED ONCE)
function installPointerStubs() {
	if (globalThis.__POINTER_VIEW) { return globalThis.__POINTER_VIEW; }
	const view = (globalThis.__POINTER_VIEW = {});
	registerHooks({
		resolve: (specifier, context, next) => (context.parentURL && /\/three\/(three\.idle|pointer\/(index|pointer\.cards|pointer\.monitor|pointer\.ray)|camera\/camera\.glide)\.js$/.test(context.parentURL) && POINTER_STUBS[specifier]
			? { url: "data:text/javascript," + encodeURIComponent(POINTER_STUBS[specifier]), shortCircuit: true } : next(specifier, context)),
	});
	return view;
}

module.exports = { installPointerStubs };
