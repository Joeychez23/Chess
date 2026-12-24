// The 3D board's mount and unmount, the room it loads and its frame loop (the Chess Cards side the room brings up is
// three.table.js). view lives here: mount() and unmount() are the only places it is set (index.js re-exports it)
import {
	WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, HemisphereLight, DirectionalLight, PlaneGeometry, MeshStandardMaterial,
	MeshBasicMaterial, Mesh, TextureLoader, SRGBColorSpace, LinearMipmapLinearFilter, GridHelper, Vector3, RingGeometry
} from "three";

import { disposePiece } from "./board/pieces.js";
import { regroundPiles } from "./board/piles.js"; // The taken pieces' piles move onto the desk
import { createSurroundings } from "./board/board.js";
import { boardImages } from "./board/themeAssets.js";
import { readTheme } from "../themes/index.js"; // THE PLAYER'S BOARD & PIECE THEME
import { BAIZE_FOG } from "./materials.js";
import { createRoom, turnRoom, disposeRoom } from "./room/room.js"; // The library around the board and its CRT monitor
import { roomReady } from "./three.table.js"; // The promotion cards and a card game's table, once the room is in
import { createAnimations } from "./animations.js"; // Their slides

import { createScreen, pauseScreen, disposeScreen, setMonitorView } from "./monitor/screen.js";
import { createBody, setBody, lampsFor, pauseBody, disposeBody } from "./monitor/body.js"; // The monitor's lamps and keyboard tray
import { createMonitor } from "./monitor/monitor.js"; // The monitor as the game's menu: its states, buttons and keys
import { createFire, stepFire, pauseFire, disposeFire } from "./room/fire.js"; // The fireplace's flames, embers and flicker
import { createClock, stepClock, pauseClock, disposeClock } from "./room/clock.js"; // The longcase clock's hands and pendulum, at the local time
import { reportError } from "../../pages/utils/reportErrors.js";
import { t } from "../../i18n/index.js"; // THE PLAYER'S LANGUAGE
import { showHint, removeHint } from "./hint.js";
import { perfStart, perfStop, perfFrame, perfMoving, perfLost } from "./perf.js"; // ?perf=1's readout for phone tests

import { resize, placeCamera, resetCamera, stepCamera, sideAngle, stepZoom } from "./camera/index.js";
import { scriptedMove, stopGlide } from "./camera/camera.glide.js";
import {
	createControls, onPointerDown, onPointerMove, onPointerUp, onMonitorShow, onPointerLeave, onClick, onWheel,
	onTouchTap, onKeyDown, hoverBoard
} from "./pointer/index.js";
import { onWheelZoom, stepWheelZoom, stopWheelZoom } from "./camera/wheelZoom.js"; // A wheel notch's zoom eases in
import { stepAnim, finishAnims } from "./board/motion.js";
import { followCamera } from "./pointer/tileHover.js";
import { monitorIdle } from "./three.idle.js";
import { leftBoard } from "./camera/autoLean.js"; // Auto Lean forgets the pointer was on this board (unmount)
import { registerLeanCamera } from "./camera/camera.lean.js";
// A Chess Cards piece's statuses, as effects or badges
import { stepStatuses, clearStatuses } from "./statusFx/index.js";
import { renderFrame, disposeBloom } from "./bloom.js"; // Draws the frame, with selective bloom on the status effects' glow
import {
	BOARD_SIZE, CELL_SIZE, ROOM_BACKGROUND, BOARD_IMAGE, HIGHLIGHTS, markY, FOCUS_RING, NEAR, REDUCE, NO_MONITOR, LABEL, FOV
} from "./constants.js";

export let view = null; // Everything one mount() made, null when unmounted
registerLeanCamera(); // Auto Lean's camera moves read view: handed over here, after it is declared and after pieces.js's models

export function removePiece(mesh) {
	view.scene.remove(mesh);
	disposePiece(mesh);
}

// The room's ambient parts this mount started, each { pause(paused), dispose() }: the monitor's screen & body, the fire, the
// clock, in that order
function pauseAmbient(paused) {
	view.ambient.forEach((part) => part.pause(paused));
}

/**
 * @description Downloads the library & puts it around the board in place of the baize table. The board is already up &
 * playable: one that fails or times out is reported & the baize stays. Phones get the desk & monitor only
 * @param  {[object]} mountedView [the view it's for, a board unmounted meanwhile gets nothing]
 */
async function addRoom(mountedView) {
	try {
		const { group, screen, fire, clock, card } = await createRoom({
			phone: mountedView.phone,
			anisotropy: Math.min(mountedView.renderer.capabilities.getMaxAnisotropy(), 4)
		});
		if (view !== mountedView) { return; } // Unmounted (or rebuilt) while it loaded
		mountedView.room = group;
		mountedView.scene.add(group);
		regroundPiles(mountedView); // The piles stand on the desk now, not the baize
		setBackdrop(mountedView);
		turnRoom(group, mountedView.cameraTurn ? mountedView.cameraTurn.roomFrom : sideAngle(mountedView.side));
		// Each part joins the list before it's made: one that throws halfway is still paused & freed, as its calls are no-ops on nothing
		mountedView.ambient.push({ pause: pauseScreen, dispose: disposeScreen }, { pause: pauseBody, dispose: disposeBody });
		createScreen(screen, requestRender);
		createBody(group, requestRender); // Nothing in an old library.glb
		mountedView.glass = screen;
		mountedView.monitor = createMonitor({
			show: () => onMonitorShow(mountedView),
			announce: (text) => mountedView.monitorOptions.announce(text),
			handlers: mountedView.monitorOptions.handlers || {},
			reduce: () => REDUCE.matches
		});
		mountedView.monitorSeen = "idle";
		setMonitorView(mountedView.monitor.view);
		if (mountedView.monitorData) { mountedView.monitor.update(mountedView.monitorData); }
		setBody(lampsFor(mountedView.monitorData));
		mountedView.monitorOptions.onChange({ ready: true, state: "idle" });
		pauseScreen(document.hidden || mountedView.lost);
		pauseBody(document.hidden || mountedView.lost);
		if (fire) { // Not on phones: they have no fireplace
			mountedView.ambient.push({ pause: pauseFire, dispose: disposeFire });
			createFire(fire, requestRender);
			pauseFire(document.hidden || mountedView.lost);
		}
		if (clock) { // Not on phones either: the clock is in the room
			mountedView.ambient.push({ pause: pauseClock, dispose: disposeClock });
			createClock(clock, requestRender);
			pauseClock(document.hidden || mountedView.lost);
		}
		roomReady(mountedView, card); // Not in an old library.glb (no card): the flat picker stays
		requestRender();
	} catch (error) {
		console.warn("3D library didn't load, staying on the baize table", error);
		reportError(`3D library couldn't load: ${error.message}`, "3d-board");
		if (view !== mountedView) { return; }
		const hadTable = Boolean(mountedView.table);
		if (mountedView.room) { removeRoom(mountedView); }
		mountedView.monitorOptions.onChange({ ready: false, state: null });
		if (hadTable) { mountedView.cardOptions.onTable({ kind: "table" }); } // flow.js: the prompt's plaques went with it, its 2D buttons show
	}
}

// What is behind the board, from whether the room is in (view.room): the library, whose walls are the edge (fog would hide
// them), or the baize table fading into its fog (none on a phone, the cheaper scene). The safe area padding (under a notch)
// is the scene's background
function setBackdrop(mountedView) {
	const { scene, room, phone } = mountedView;
	mountedView.surroundings.userData.table.visible = !room; // The desk takes the baize's place
	scene.fog = room || phone ? null : new Fog(BAIZE_FOG, 50, 150);
	scene.background = new Color(room ? ROOM_BACKGROUND : BAIZE_FOG);
	mountedView.container.style.backgroundColor = scene.background.getStyle();
}

// Frees what the room brought up: the promotion cards & the card table (their slides ended first), then its ambient parts
function disposeRoomParts(mountedView) {
	mountedView.animations.finish();
	if (mountedView.cards) { mountedView.cards.dispose(); }
	if (mountedView.table) { mountedView.table.dispose(); }
	mountedView.ambient.forEach((part) => part.dispose()); // The monitor's screen & body, the fire, the clock
}

// Takes a room that threw partway out again & puts back what addRoom changed: the baize table and its fog, the piles and the
// camera. The screen lets go of the monitor's view(), which may be what threw. None of it was drawn yet, so there is no GPU
// copy to free
function removeRoom(mountedView) {
	const { room, table } = mountedView;
	disposeRoomParts(mountedView);
	Object.assign(mountedView, { room: null, glass: null, monitor: null, cards: null, cardTemplate: null, table: null, ambient: [] });
	mountedView.scene.remove(room);
	regroundPiles(mountedView);
	setBackdrop(mountedView);
	resize(); // The camera's limits without a card table, and back from a promotion's frame
	if (table) { resetCamera(mountedView.side); } // The table had opened on its own spot (openCardCamera)
}

/* ---------------------------------------------------------------- */
// Rendering
/* ---------------------------------------------------------------- */

// Draws on demand: asks for one frame when something changed (a few calls before it runs still draw once). Nothing
// while the tab is hidden, visibilitychange draws on the way back. An idle board draws nothing
export function requestRender() {
	if (!view || view.frameId !== null || document.hidden || view.lost) { return; }
	view.frameId = requestAnimationFrame(frame);
}

// One frame: step the moving pieces and camera, then draw. Asks for the next only while something is still moving
function frame(now) {
	view.frameId = null;
	const sliding = view.anims.size > 0;
	perfMoving(now, sliding || Boolean(view.cameraTurn) || Boolean(view.zoom) || view.animations.active());
	for (const anim of [...view.anims]) { stepAnim(anim, now); }
	// The last piece just landed: the hover lifts the one under a still mouse now, with the landing, not at the next
	// rest poll (tileHover.js) a few frames on. pointerOver: a mouse is over the board (a move typed or clicked)
	if (sliding && !view.anims.size && view.pointerOver) { hoverBoard({ clientX: view.pointerAt.x, clientY: view.pointerAt.y }); }
	view.animations.step(now);
	if (view.cameraTurn) { stepCamera(now); }
	if (view.zoom) { stepZoom(now); }
	const wheeled = stepWheelZoom(now); // Its dollyIn ran the controls' update this frame
	// A scripted camera move owns the camera: an orbit's glide left in the controls would push it off its path
	const scripted = Boolean(scriptedMove());
	if (scripted) { stopGlide(); }
	// Still gliding: its "change" asks for the next frame. Not at the monitor: it would aim the camera back at the board
	const gliding = wheeled || (view.controls.enableDamping && !scripted && monitorIdle() && view.controls.update());
	followCamera(gliding); // The hover box stays under a still pointer while the camera moves by itself
	stepFire(now, view.renderer.domElement.height); // Its own timer asks for its frames (fire.js)
	stepClock(); // So does the clock's (clock.js)
	stepStatuses(now); // And the status effects' (statusFx/index.js)
	renderFrame(view);
	if (view.textureReady) { view.markDrawn(); } // Only the first call counts
	perfFrame(now);
	if (view.anims.size || view.cameraTurn || view.zoom || view.animations.active() || wheeled) { requestRender(); }
}

function onVisibility() {
	pauseAmbient(document.hidden || view.lost); // The monitor's face stops blinking in a hidden tab, its drive lamps, the fire's and the clock's frames
	if (!document.hidden) {
		requestRender();
		return;
	}
	cancelAnimationFrame(view.frameId);
	view.frameId = null;
}

// The browser took the GPU back (iPhones do when the page is backgrounded or low on memory). preventDefault() lets it
// be restored. Nothing draws until the caller (renderer/) puts up a new board
function onContextLost(e) {
	e.preventDefault();
	perfLost();
	view.lost = true;
	pauseAmbient(true);
	cancelAnimationFrame(view.frameId);
	view.frameId = null;
	finishAnims(); // Their promises resolve, the game doesn't wait on a board that can't draw
	view.animations.finish();
	stopWheelZoom();
	if (view.monitor) { view.monitor.reset(); } // Straight back to the desk: onMonitorShow() puts the camera back and the controls on
	view.zoom = null;
	view.controls.enabled = true;
	view.onContextLost();
}

function onContextRestored() {
	view.onContextRestored();
}

/**
 * @description Creates the renderer, scene, board & lights inside container & starts drawing. Throws if WebGL is
 * unavailable
 * @param  {[HTMLElement]} container [what the 3D canvas fills, sized by CSS]
 * @param  {[object]} events [{ onContextLost, onContextRestored, monitor, cards }: the WebGL context went away / came
 * back, the board stops drawing when it's lost & the caller puts up a new one (unmount() then mount()). monitor:
 * { handlers (what its buttons call, monitor.js), announce(text) (for the screen reader), onChange({ ready, state })
 * (the monitor came up, went away or changed state) }. cards: { onPick(type) (a promotion card was picked, "q", "r",
 * "b" or "n"), onTable(hit) (a Chess Cards game: a hand card { kind: "hand", id } or a square { kind: "square", square }
 * was picked), tableOn() (false: the table's taps go to the page, the menu is open) }]
 */
export function mount(container, {
	onContextLost: lost = () => {},
	onContextRestored: restored = () => {},
	monitor = null,
	cards = null
} = {}) {
	if (view) { return; }
	const phone = window.matchMedia("(pointer: coarse)").matches; // Touch-first screen: the cheaper scene (no fog, lower pixel ratio)
	const renderer = new WebGLRenderer({ antialias: true, powerPreference: phone ? "low-power" : "default" });
	// A Frozen crust's refraction pass redraws the opaque scene: at half size it costs a quarter
	renderer.transmissionResolutionScale = 0.5;
	const canvas = renderer.domElement;
	canvas.style.display = "block";
	canvas.style.width = canvas.style.height = "100%";
	canvas.setAttribute("role", "img");
	canvas.setAttribute("aria-label", t(LABEL));
	const scene = new Scene(); // Its background and fog are setBackdrop()'s, below
	const camera = new PerspectiveCamera(FOV, 1, NEAR, 1000); // Placed below (placeCamera), White's side until setSide()
	const fill = new HemisphereLight(0xFFF4E0, 0x3A2A1A, 1.2); // Fill: warm sky, dark wood bounce, no shadow maps
	const keyLight = new DirectionalLight(0xFFFFFF, 2.2); // Key: high and to White's left
	// On every layer: bloom.js's glow draw (BLOOM_LAYER only) sees the same lights, so lit materials don't re-acquire
	// programs each bloomed frame
	fill.layers.enableAll();
	keyLight.layers.enableAll();
	scene.add(fill);
	keyLight.position.set(-10, 25, 15);
	scene.add(keyLight);
	// Draws again when the squares arrive (or fail to: the board is still playable), that frame is whenDrawn()'s
	const squaresIn = function () {
		if (!view || view.plane.material.map !== boardTexture) { return; } // A board unmounted since
		view.textureReady = true;
		requestRender();
	};
	// The theme's squares, else Classic's (board.jpg falls back on its own)
	const boardUrls = boardImages(readTheme(), BOARD_IMAGE);
	const boardFailed = function () {
		boardUrls.shift();
		if (!boardUrls.length) { return squaresIn(); }
		new TextureLoader().load(boardUrls[0], function (loaded) {
			boardTexture.image = loaded.image;
			boardTexture.needsUpdate = true;
			squaresIn();
		}, undefined, boardFailed);
	};
	const boardTexture = new TextureLoader().load(boardUrls[0], squaresIn, undefined, boardFailed);
	boardTexture.colorSpace = SRGBColorSpace; // Colors match the 2D board
	boardTexture.minFilter = LinearMipmapLinearFilter;
	boardTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8); // Sharp at the camera's low angle
	const plane = new Mesh(new PlaneGeometry(BOARD_SIZE, BOARD_SIZE), new MeshStandardMaterial({ map: boardTexture }));
	plane.rotation.x = -0.5 * Math.PI; // Lay it flat
	const surroundings = createSurroundings(BOARD_SIZE); // Its labels start on White's side
	scene.add(plane, surroundings);
	const grid = new GridHelper(BOARD_SIZE, 8);
	grid.position.y = 0.01; // Just above the board, no z-fighting
	scene.add(grid);
	const markGeometry = new PlaneGeometry(CELL_SIZE * 0.9, CELL_SIZE * 0.9).rotateX(-0.5 * Math.PI);
	// 4 segments from 45 degrees: a square ring, corners on the diagonals
	const [inner, outer] = FOCUS_RING.map((share) => share * CELL_SIZE * Math.SQRT2);
	const ringGeometry = new RingGeometry(inner, outer, 4, 1, Math.PI / 4).rotateX(-0.5 * Math.PI);
	const marks = {};
	Object.keys(HIGHLIGHTS).forEach(function (kind, i) {
		const [color, opacity] = HIGHLIGHTS[kind];
		marks[kind] = {
			geometry: kind === "focus" || kind === "cardFocus" ? ringGeometry : markGeometry,
			material: new MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
			y: markY(i), // Each kind a little higher than the last, so marks on one square never z-fight
			meshes: new Map()
		};
	});
	// Every per-board field, with the file that owns it where that isn't this one
	view = {
		taken: new Map(), // Pile key -> mesh
		arriving: new Set(), // Taken off the board, waiting for setTaken
		phone,
		container,
		renderer,
		scene,
		camera,
		plane,
		surroundings,
		marks,
		arrow: null, // The engine's best-move arrow mesh (three/arrow.js)
		pieces: new Map(),
		anims: new Set(),
		side: "w", // The side the camera is on (or turning to)
		labelSide: "w", // The side the labels read from
		cameraTurn: null, // Flip Board's turn in progress { from, to, start }
		frameId: null, // The requestRender() frame waiting to run
		small: null,
		lost: false,
		onContextLost: lost,
		onContextRestored: restored,
		held: null, // The picked up piece (setHeld) { mesh, dragging, following }
		room: null, // The library once it's loaded (addRoom)
		ambient: [], // The room's ambient parts started (addRoom): { pause, dispose }
		monitorOptions: { ...NO_MONITOR, ...(monitor || {}) },
		monitor: null, // Its state machine once the room has loaded
		monitorData: null, // What setMonitor() was last told
		monitorSeen: "idle",
		glass: null,
		zoom: null, // The camera's move to or from the glass
		home: null, // Where it was on the desk
		zoomLook: new Vector3(), // What it looks at meanwhile
		leaving: [], // leaveMonitor()'s resolves
		animations: createAnimations(requestRender), // The cards' slides and the camera's deal moves (stepped in frame)
		cards: null, // The promotion cards once the room has loaded (a room without them leaves null)
		cardOptions: { onPick() {}, onTable() {}, tableOn: () => true, ...(cards || {}) },
		promotion: null, // { color } while one is asked for
		cardCursor: false, // The hand cursor is a card's
		dealHome: null, // Where the camera was before it framed a deal { position, target, maxDistance, back }
		dealEase: null, // The camera's deal move running (moveDealCamera)
		cardTemplate: null,
		table: null, // A Chess Cards game's table (setCardTable) once the room has loaded
		tableArgs: null, // tableArgs, tableLifted and tableDuel: what it was last told
		tableLifted: null,
		tableDuel: null,
		textureReady: false,
		controls: createControls(camera, canvas),
		controlsActive: false,
		cameraGesture: false, // The camera controls own the pointer
		press: { x: 0, y: 0, time: 0 },
		pointerAt: { x: 0, y: 0 },
		pointerOver: false,
		pickable: null,
		playerColor: null, // The player's side (setPickable): only its pieces lift on hover
		pointerType: null,
		touches: new Set(), // The fingers down (pointerId)
		multiTouch: false, // More than one was, since all were up
		// camera/index.js resize: a size is due a plaque relay, the canvas's size, a window drag's opening-spot solve, that
		// spot & the table it's for, how far the target may pan
		relayDue: false,
		size: null,
		cardSettle: null,
		cardSpot: null,
		cardSpotFor: null,
		targetRadius: undefined, // absent until the first resize() that sees a size
		pileBox: null, // camera/index.js framePile: the opened pile's column
		leanHome: null, // camera.lean.js: where the player had the camera before Auto Lean leaned in
		leanMoved: false, // camera.lean.js: the player moved the camera while leaned in (pointer/index.js sets it)
		wheelZoom: null, // camera/wheelZoom.js: the wheel's pending zoom, made at its first notch
		hover: null // pointer/tileHover.js: the board's hover, made the first time the pointer moves
	};
	view.drawn = new Promise((resolve) => { view.markDrawn = resolve; }); // whenDrawn(): the first frame with the squares in (textureReady)
	setBackdrop(view); // The baize table: the room isn't in yet
	view.observer = new ResizeObserver(resize);
	view.observer.observe(container);
	window.addEventListener("orientationchange", resize); // Some mobile browsers report the new size late
	container.appendChild(canvas);
	resize(); // First: a small screen's camera (view.small) is fit to the size
	placeCamera(0);
	for (const [target, type, handler, options] of listeners(view)) { target.addEventListener(type, handler, options); }
	requestRender();
	showHint(); // The first time 3D opens
	perfStart({ renderer, camera });
	addRoom(view); // Not awaited: the board never waits on the room
}

// The input & page listeners mount() adds and unmount() takes off, in this order: [target, type, handler, options]. The
// two capture wheel listeners' order counts
function listeners({ container, renderer }) {
	return [
		[container, "pointerdown", onPointerDown, true],
		[container, "pointermove", onPointerMove, true],
		[container, "pointerleave", onPointerLeave],
		[container, "click", onClick, true],
		[container, "wheel", onWheel, { capture: true, passive: false }], // Zoomed on the glass: scrolls a terminal window
		[container, "wheel", onWheelZoom, { capture: true, passive: false }], // On the desk: the camera's eased zoom
		[container, "pointerup", onTouchTap, true],
		[window, "keydown", onKeyDown, true],
		[window, "pointerup", onPointerUp],
		[window, "pointercancel", onPointerUp],
		[renderer.domElement, "webglcontextlost", onContextLost],
		[renderer.domElement, "webglcontextrestored", onContextRestored],
		[document, "visibilitychange", onVisibility]
	];
}

/**
 * @description Resolves after the first frame drawn with the board's squares in, so the page can fade in on a whole
 * board. Never, for a board that loses its context or is unmounted first (the caller times out)
 * @return {[Promise<void>]}
 */
export function whenDrawn() {
	return view ? view.drawn : Promise.resolve();
}

/**
 * @description Removes the 3D canvas & frees everything mount() made: listeners, geometries, materials, textures & the
 * WebGL context. Moves still animating finish at once (their promises resolve)
 */
export function unmount() {
	if (!view) { return; }
	leftBoard();
	finishAnims();
	clearStatuses(); // Before the pieces go: no bursts, its frame timer stops
	disposeBloom(); // Its composers hold this renderer, scene and camera
	disposeRoomParts(view);
	[...view.taken.values(), ...view.arriving].forEach(removePiece);
	view.taken.clear();
	view.arriving.clear();
	removeHint();
	perfStop();
	setMonitorView(null); // After disposeScreen(): nothing left to redraw
	const { leaving, monitor, monitorOptions } = view;
	disposeRoom();
	const { renderer, scene, observer, controls, container } = view;
	cancelAnimationFrame(view.frameId);
	observer.disconnect();
	clearTimeout(view.cardSettle); // A window drag's pending opening-spot solve (camera/index.js resize)
	controls.dispose();
	window.removeEventListener("orientationchange", resize);
	for (const [target, type, handler, options] of listeners(view)) { target.removeEventListener(type, handler, options); }
	stopWheelZoom();
	container.style.cursor = ""; // The glass's hand cursor
	const freed = new Set();
	scene.traverse(function (object) {
		if (object.geometry) { freed.add(object.geometry); }
		for (const material of [].concat(object.material || [])) {
			freed.add(material);
			if (material.map) { freed.add(material.map); }
			if (material.lightMap) { freed.add(material.lightMap); } // The room's baked light
			if (material.userData.fireMap) { freed.add(material.userData.fireMap); } // And its baked firelight
		}
	});
	// Shared ones (piece geometry, woods) only lose their GPU copy, the next mount() re-uploads them
	freed.forEach((resource) => resource.dispose());
	renderer.domElement.remove();
	renderer.dispose();
	if (!view.lost) { renderer.forceContextLoss(); } // A lost context has nothing left to free
	view = null;
	leaving.forEach((resolve) => resolve()); // Nothing to wait for on a board that's gone
	if (monitor) { monitorOptions.onChange({ ready: false, state: null }); }
}
