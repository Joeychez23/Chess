// THE 3D BOARD'S LIBRARY ROOM (three/three.mount.js addRoom): ONE THAT THROWS PARTWAY LEAVES THE BAIZE TABLE AS IT WAS, AND ITS TIMERS STAY STOPPED
// WHILE THE WebGL CONTEXT IS LOST. THE REAL MOUNT, CAMERA, MONITOR, CARDS & ROOM PARTS ON THE REAL three.js, BUT FOR THE RENDERER, THE DOWNLOADS & THE BLOOM
const { test, before, beforeEach, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");
const { pathToFileURL } = require("node:url");
const { fakeCanvas } = require("../helpers/orbitControls.js");
const { installDocument, template } = require("../helpers/cardTableHarness.js");

const THREE_URL = pathToFileURL(require.resolve("../../../node_modules/three/build/three.module.js")).href;
const STUBS = {
	three: `export * from "${THREE_URL}";
		import { Texture } from "${THREE_URL}";
		export class WebGLRenderer {
			constructor() { this.domElement = globalThis.__CANVAS(); this.capabilities = { getMaxAnisotropy: () => 1 }; }
			setPixelRatio() {} setSize() {} dispose() {} forceContextLoss() {}
		}
		export class TextureLoader { load() { return new Texture(); } loadAsync() { return Promise.reject(new Error("no downloads here")); } }`,
	"./room/room.js": `export const createRoom = () => globalThis.__ROOM();
		export function turnRoom(group, angle) { group.rotation.y = angle; }
		export function disposeRoom() {}`,
	"./bloom.js": "export function renderFrame() {} export function disposeBloom() {}",
	"./hint.js": "export function showHint() {} export function removeHint() {}",
	"../../pages/utils/reportErrors.js": "export function reportError() {}",
};
registerHooks({
	resolve: (specifier, context, next) => (context.parentURL?.includes("/gameplay/three/") && STUBS[specifier]
		? { url: "data:text/javascript," + encodeURIComponent(STUBS[specifier]), shortCircuit: true } : next(specifier, context)),
});

// THE PAGE
const media = { matches: false, addEventListener() {}, removeEventListener() {} };
global.window = { matchMedia: () => media, addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
installDocument();
const pageEvents = {};
Object.assign(global.document, { hidden: false, addEventListener(type, handler) { pageEvents[type] = handler; }, removeEventListener() {} });
global.getComputedStyle = () => ({ paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0" });
global.ResizeObserver = class { observe() {} disconnect() {} };
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};
global.localStorage = { getItem: () => null, setItem() {} };
let canvas = null;
global.__CANVAS = () => (canvas = Object.assign(fakeCanvas(), { setAttribute() {}, remove() {} }));

const THREE = require("../../../node_modules/three/build/three.module.js");
let mounted, piles, tables, pointer; // three.mount.js, board/piles.js, three.table.js & pointer/index.js. import(): THE PIECE MODELS' LOADER HAS A TOP LEVEL await, WHICH require() REFUSES
const { warn } = console;
const wait = setTimeout;
before(async () => {
	global.setTimeout = (...args) => wait(...args).unref(); // THE MODELS' 15 s DOWNLOAD LIMIT WOULD KEEP THE TEST RUNNING
	console.warn = () => {}; // THE MODELS DON'T LOAD (THE PIECES ARE BUILT FROM CODE) & addRoom SAYS WHAT WENT WRONG
	mounted = await import("../../src/js/gameplay/three/three.mount.js");
	piles = await import("../../src/js/gameplay/three/board/piles.js");
	tables = await import("../../src/js/gameplay/three/three.table.js");
	pointer = await import("../../src/js/gameplay/three/pointer/index.js");
});

const running = new Map(); // THE ROOM'S TIMERS RUNNING NOW, id -> WHOSE: THE FIRE'S & THE CLOCK'S FRAMES (setInterval), THE SCREEN'S draw & THE DRIVE LAMPS' stepDrives (setTimeout)
const timers = () => [...running.values()].sort();
const ALL_TIMERS = ["draw", "requestRender", "requestRender", "stepDrives"];
const real = { setInterval, clearInterval, setTimeout, clearTimeout };
beforeEach(() => {
	running.clear();
	const start = (fn) => { const id = {}; running.set(id, fn.name); return id; };
	const { setTimeout, clearTimeout } = global;
	global.setInterval = start;
	global.clearInterval = (id) => { running.delete(id); };
	global.setTimeout = (fn, ...rest) => (ALL_TIMERS.includes(fn.name) ? start(fn) : setTimeout(fn, ...rest));
	global.clearTimeout = (id) => { if (!running.delete(id)) { clearTimeout(id); } };
	global.document.hidden = false;
});
afterEach(() => {
	mounted.unmount();
	Object.assign(global, real);
});

after(() => { console.warn = warn; global.setTimeout = wait; });

const mesh = (geometry = new THREE.PlaneGeometry(1, 1)) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());

// WHAT createRoom() RESOLVES TO. broken: A CLOCK WITHOUT ITS HANDS, SO createClock THROWS AFTER THE SCREEN, THE BODY, THE MONITOR & THE FIRE ARE UP
function roomParts({ broken = false } = {}) {
	const group = new THREE.Group();
	const screen = mesh(), flames = mesh(), lamp = mesh(), card = template();
	lamp.name = "lamp-drive-1"; // BLINKS WHILE THE BOT THINKS (monitor/body.js)
	flames.geometry.setAttribute("flicker", new THREE.BufferAttribute(new Float32Array(16), 4));
	group.add(screen, flames, lamp, card);
	return { group, screen, fire: { mesh: flames, glow: { value: 1 } }, clock: broken ? {} : { hour: mesh(), minute: mesh(), pendulum: mesh() }, card };
}

// MOUNTS A BOARD width x height WHOSE ROOM IS STILL LOADING, THE BOT THINKING. arrive(parts) & fail(error): THE DOWNLOAD ENDS
function mountBoard({ width = 800, height = 600, ...options } = {}) {
	let resolve = null, reject = null;
	global.__ROOM = () => new Promise((...settle) => { [resolve, reject] = settle; });
	const settled = () => new Promise(setImmediate);
	const container = Object.assign(fakeCanvas(), { clientWidth: width, clientHeight: height, appendChild() {} });
	const heard = [];
	mounted.mount(container, { ...options, monitor: { onChange: (change) => heard.push(change) } });
	pointer.setMonitor({ thinking: true });
	return { view: mounted.view, container, heard, arrive(parts) { resolve(parts); return settled(); }, fail(error) { reject(error); return settled(); } };
}

// WHAT THE ROOM CHANGES ON THE BOARD
const look = ({ view, container }) => ({
	children: view.scene.children.map((child) => child.uuid),
	table: view.surroundings.userData.table.visible,
	fog: view.scene.fog,
	background: view.scene.background.getHex(),
	behind: container.style.backgroundColor,
	piles: [...view.taken.values()].map((piece) => [piece.position.y, piece.userData.ground]),
	camera: [...view.camera.position.toArray(), ...view.controls.target.toArray()].map((n) => Number(n.toFixed(6))),
	limits: [view.controls.maxDistance, view.controls.maxTargetRadius, view.controls.maxPolarAngle],
});

// A CHESS CARDS GAME'S VIEW, AS LITTLE AS THE TABLE NEEDS: A KING CARD, 5 MOVE CARDS & THE BOT'S 6 FACE DOWN
const cardsView = {
	you: "w", effects: [], piled: [],
	players: {
		w: { king: true, moves: Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, key: "move", piece: "p" })), actives: [], passive: null, curses: [], spot: [], pile: { n: 0, top: null }, kept: null },
		b: { king: true, hand: { count: 6, shown: [] }, spot: [], pile: { n: 0, top: null }, kept: null },
	},
};
const gone = ({ view }) => [view.room, view.glass, view.monitor, view.cards, view.cardTemplate, view.table, view.ambient.length];
const NOTHING = [null, null, null, null, null, null, 0];

test("a board whose room is still loading stands on the baize table, fading into fog of the background's colour", () => {
	const { view, container } = mountBoard();
	const { fog, background } = view.scene;
	assert.deepEqual([view.surroundings.userData.table.visible, fog.near, fog.far, fog.color.getHex()], [true, 50, 150, background.getHex()]);
	assert.equal(container.style.backgroundColor, background.getStyle());
});

test("a room that loads takes the baize table's place, its timers running", async () => {
	const board = mountBoard();
	await board.arrive(roomParts());
	const { view } = board;
	assert.deepEqual([view.scene.children.includes(view.room), view.surroundings.userData.table.visible, view.scene.fog], [true, false, null]);
	assert.deepEqual(timers(), ALL_TIMERS);
	assert.deepEqual(board.heard.at(-1), { ready: true, state: "idle" });
});

test("a room whose clock can't be made leaves the baize table, the fog, the background and the piles as they were", async () => {
	const board = mountBoard();
	board.view.surroundings.userData.table.position.y = -2; // THE DESK IS AS HIGH AS THE BAIZE TODAY: LOWERED, SO A PILE LEFT ON THE DESK SHOWS
	piles.setTaken([{ type: "p", color: "b" }], "w");
	const before = look(board);
	await board.arrive(roomParts({ broken: true }));
	assert.deepEqual(look(board), before);
	assert.deepEqual(gone(board), NOTHING);
	assert.deepEqual(timers(), []);
	assert.deepEqual(board.heard.at(-1), { ready: false, state: null });
});

test("a room whose monitor can't draw the game is taken out too", async () => {
	const board = mountBoard();
	const before = look(board);
	pointer.setMonitor({ get moves() { throw new Error("no screen can read this"); } });
	await board.arrive(roomParts());
	assert.deepEqual(look(board), before);
	assert.deepEqual(gone(board), NOTHING);
	assert.deepEqual(timers(), []);
	assert.deepEqual(board.heard.at(-1), { ready: false, state: null });
});

test("a piece still flying to its pile when the room fails lands on the baize table", async () => {
	const board = mountBoard();
	const { view } = board;
	view.surroundings.userData.table.position.y = -2;
	const flight = { mesh: { userData: { spot: "far0" } }, y1: -2 };
	view.anims.add(flight);
	await board.arrive(roomParts({ broken: true }));
	view.anims.clear();
	assert.equal(flight.y1, -2);
});

test("a room that fails with the card table up gives the camera and the prompt's 2D buttons back", async () => {
	const told = [];
	let up = null;
	const board = mountBoard({ width: 600, height: 1000, cards: { onTable(hit) {
		told.push([hit.kind, Boolean(board.view.table)]);
		if (told.length > 1) { return; }
		up = look(board);
		throw new Error("the prompt broke");
	} } });
	const before = look(board);
	tables.setCardTable(cardsView, []);
	tables.setPromotion("w", false);
	await board.arrive(roomParts());
	assert.deepEqual(told, [["table", true], ["table", false]]); // UP, THEN GONE: flow.js LAYS THE PROMPT AGAIN
	assert.notDeepEqual(up.camera, before.camera); // A NARROW WINDOW'S HAND NEEDS ANOTHER SPOT & WIDER LIMITS
	assert.notDeepEqual(up.limits, before.limits);
	assert.deepEqual(look(board), before);
	assert.deepEqual(gone(board), NOTHING);
	assert.equal(tables.hasCards(), false); // THE FLAT PROMOTION PICKER
	assert.deepEqual(timers(), []);
});

test("a room that never downloaded leaves the player's camera where it is", async () => {
	const board = mountBoard();
	board.view.camera.position.set(3, 40, 20);
	const before = look(board);
	await board.fail(new Error("timed out"));
	assert.deepEqual(look(board), before);
	assert.deepEqual(board.heard, [{ ready: false, state: null }]);
});

test("coming back to the tab starts the room's timers again, but not while the WebGL context is lost", async () => {
	const board = mountBoard();
	await board.arrive(roomParts());
	const turnTab = (hidden) => { global.document.hidden = hidden; pageEvents.visibilitychange(); };
	turnTab(true);
	assert.deepEqual(timers(), []);
	turnTab(false);
	assert.deepEqual(timers(), ALL_TIMERS);
	canvas.on.webglcontextlost.forEach((handler) => handler({ preventDefault() {} }));
	assert.deepEqual(timers(), []);
	turnTab(true);
	turnTab(false);
	assert.deepEqual(timers(), []);
});
