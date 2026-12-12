/*
 *  body.js  --  chess frontend
 *	The CRT Monitor's Body
 *	The steel rack the glass sits in (library.glb, model number 8 in _dep/generator/build_library.py): its lamps & its keyboard tray. The
 *	power lamp, the server's four drive lamps & the three state lamps on the screen module's chin (move, check, draw) light from the game's
 *	data (lampsFor); the drives flicker at random while the bot thinks or a move saves. The tray slides out toward the player while the
 *	camera is at the monitor & back as it leaves. Each lamp & the tray keep materials of their own (room.js OWN_MATERIALS), flat colours
 *	outside the light map. A library.glb from before the body has none of them: then nothing here does anything
 *	lampsFor is pure: the tests load this file in Node (client/test/monitor/monitorBody.test.js)
 *
 */

import { MeshBasicMaterial, Color } from "three";

export const TRAY_OUT = 5.6; // HOW FAR THE TRAY SLIDES OUT, IN UNITS: build_library.py's TRAY_TRAVEL (ALL FOUR KEY ROWS CLEAR THE SERVER)
export const TRAY_MS = 400; // A WHOLE SLIDE, OUT OR BACK
const FLICKER_MS = 120; // THE DRIVE LAMPS PICK ON OR OFF THIS OFTEN
const DIM = 0.12; // AN UNLIT LAMP: ITS COLOUR AT THIS MUCH
const DRIVES = ["lamp-drive-1", "lamp-drive-2", "lamp-drive-3", "lamp-drive-4"];
const LAMPS = ["lamp-power", ...DRIVES, "lamp-move", "lamp-check", "lamp-draw"];
export const BODY_NAMES = ["tray", ...LAMPS]; // THE OBJECTS IN library.glb THIS FILE OWNS
const LAMP = { power: "#58c070", fault: "#ffb648", drive: "#58c070", move: "#58c070", check: "#c8452f", draw: "#ffb648" }; // LIT, AS IN THE MOCKUP
const TRAY = { trayEdge: "#2c2f33", trayHandle: "#9a9da0", trayDeck: "#33363a", trayKey: "#50535a", trayKeyRed: "#c8452f", trayKeyAmber: "#ffb648", trayKeySlate: "#8fb2c4" }; // BY THE glTF MATERIAL'S NAME

let body = null; // EVERYTHING ONE createBody() MADE, null WITH NO BODY

/* ---------------------------------------------------------------- */
// Lamps
/* ---------------------------------------------------------------- */

/**
 * @description Which lamps the game's data lights
 * @param  {[object|null]} d [the monitor's data: offline, thinking, saving, yourTurn, over, check, offers]
 * @return {[object]} { power: "on" | "fault", drive, move, check, draw }
 */
export function lampsFor(d) {
	const v = d || {};
	return {
		power: v.offline ? "fault" : "on",
		drive: Boolean(v.thinking || v.saving),
		move: Boolean(v.yourTurn && !v.over),
		check: Boolean(v.check),
		draw: (v.offers || {}).draw === "incoming"
	};
}

function light(name, colour, on) {
	const material = body.lamps[name];
	if (material) { material.color.set(colour).multiplyScalar(on ? 1 : DIM); }
}

// THE DRIVES, EACH ON OR OFF AT RANDOM, OR ALL OFF. STEADY ON UNDER REDUCED MOTION
function stepDrives() {
	const busy = body.state.drive;
	const steady = busy && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	DRIVES.forEach((name) => light(name, LAMP.drive, busy && (steady || Math.random() < 0.5)));
	body.requestRender();
	clearTimeout(body.timer);
	body.timer = busy && !steady && !body.paused ? setTimeout(stepDrives, FLICKER_MS) : null;
}

/* ---------------------------------------------------------------- */
// Tray
/* ---------------------------------------------------------------- */

const ease = (t) => t * t * (3 - 2 * t);

function placeTray() {
	body.tray.position.z = body.home + TRAY_OUT * ease(body.out); // THE GAME'S +z IS TOWARD THE PLAYER (build_library.py's -y)
	body.requestRender();
}

function stepTray(now) {
	const slide = body.slide;
	const t = Math.min(1, (now - slide.at) / slide.ms);
	body.out = slide.from + (slide.to - slide.from) * t;
	placeTray();
	body.frame = t < 1 ? requestAnimationFrame(stepTray) : null;
}

/* ---------------------------------------------------------------- */
// Body module
/* ---------------------------------------------------------------- */

/**
 * @description Finds the lamps & the tray in the room & gives each its own material. A library.glb without them leaves the body off
 * @param  {[Object3D]} group [createRoom()'s group]
 * @param  {[function]} requestRender [asks the board for a frame]
 */
export function createBody(group, requestRender) {
	disposeBody();
	const lamps = {};
	LAMPS.forEach(function (name) {
		const mesh = group.getObjectByName(name);
		if (mesh && mesh.isMesh) { lamps[name] = mesh.material = new MeshBasicMaterial({ color: new Color() }); }
	});
	const tray = group.getObjectByName("tray") || null;
	if (!tray && !Object.keys(lamps).length) { return; }
	const materials = Object.values(lamps);
	if (tray) {
		tray.traverse(function (o) { // A GROUP OF MESHES, ONE PER MATERIAL (THREE.JS SPLITS AN OBJECT WITH SEVERAL)
			if (!o.isMesh) { return; }
			o.material = new MeshBasicMaterial({ color: TRAY[o.material.name] || TRAY.trayEdge });
			materials.push(o.material);
		});
	}
	body = { tray, home: tray ? tray.position.z : 0, out: 0, slide: null, frame: null, lamps, materials, requestRender, state: lampsFor(null), timer: null, paused: false };
	setBody(body.state);
}

/**
 * @description Lights the lamps
 * @param  {[object]} lamps [lampsFor()]
 */
export function setBody(lamps) {
	if (!body) { return; }
	const was = body.state;
	body.state = lamps;
	light("lamp-power", LAMP[lamps.power === "fault" ? "fault" : "power"], true);
	light("lamp-move", LAMP.move, lamps.move);
	light("lamp-check", LAMP.check, lamps.check);
	light("lamp-draw", LAMP.draw, lamps.draw);
	if (lamps.drive !== was.drive || !body.timer) { stepDrives(); } // A NEW STATE, OR THE FIRST: THE DRIVES START OR STOP
	body.requestRender();
}

/**
 * @description Slides the tray out (the camera is at the monitor) or back in
 * @param  {[boolean]} out
 * @param  {[boolean]} reduce [reduced motion: straight there]
 */
export function slideTray(out, reduce) {
	if (!body || !body.tray) { return; }
	const to = out ? 1 : 0;
	if (body.slide && body.slide.to === to && body.frame) { return; } // ALREADY ON ITS WAY THERE
	cancelAnimationFrame(body.frame);
	body.frame = null;
	if (reduce || body.out === to) {
		body.out = to;
		placeTray();
		return;
	}
	body.slide = { from: body.out, to, at: performance.now(), ms: TRAY_MS * Math.abs(to - body.out) };
	body.frame = requestAnimationFrame(stepTray);
}

/**
 * @description Stops the drives' flicker (a hidden tab, a lost GPU context) or starts it again
 * @param  {[boolean]} paused
 */
export function pauseBody(paused) {
	if (!body) { return; }
	body.paused = paused;
	clearTimeout(body.timer);
	body.timer = null;
	if (!paused) { stepDrives(); }
}

/**
 * @description Stops the timers & frees the materials it made
 */
export function disposeBody() {
	if (!body) { return; }
	clearTimeout(body.timer);
	cancelAnimationFrame(body.frame);
	body.materials.forEach((m) => m.dispose());
	body = null;
}
