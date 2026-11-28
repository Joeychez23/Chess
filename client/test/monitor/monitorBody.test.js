/*
 *  monitorBody.test.js  --  chess frontend tests
 *	The monitor's body (three/monitor/body.js): which lamps the game's data lights, & a library.glb without the lamps or the tray.
 *	Run with npm run test:client
 *
 */

const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { Group } = require("three");
const { lampsFor, TRAY_OUT, TRAY_MS, createBody, setBody, slideTray, pauseBody, disposeBody } = require("../../src/js/gameplay/three/monitor/body.js");

const OFF = { power: "on", drive: false, move: false, check: false, draw: false };

describe("lampsFor", () => {
	test("nothing going on: only the power lamp, on", () => {
		assert.deepEqual(lampsFor({}), OFF);
		assert.deepEqual(lampsFor(null), OFF);
	});

	test("power is a fault while the link is down", () => {
		assert.equal(lampsFor({ offline: true }).power, "fault");
		assert.equal(lampsFor({ offline: false }).power, "on");
	});

	test("the drives work while the bot thinks or a move saves", () => {
		assert.equal(lampsFor({ thinking: true }).drive, true);
		assert.equal(lampsFor({ saving: true }).drive, true);
		assert.equal(lampsFor({ thinking: false, saving: false }).drive, false);
	});

	test("move is lit on the player's turn, never once the game is over", () => {
		assert.equal(lampsFor({ yourTurn: true }).move, true);
		assert.equal(lampsFor({ yourTurn: true, over: true }).move, false);
		assert.equal(lampsFor({ yourTurn: false }).move, false);
	});

	test("check is lit in check", () => {
		assert.equal(lampsFor({ check: true }).check, true);
		assert.equal(lampsFor({ check: false }).check, false);
	});

	test("draw is lit only for an offer to the player", () => {
		assert.equal(lampsFor({ offers: { draw: "incoming" } }).draw, true);
		assert.equal(lampsFor({ offers: { draw: "outgoing" } }).draw, false);
		assert.equal(lampsFor({ offers: {} }).draw, false);
	});

	test("every lamp at once", () => {
		assert.deepEqual(lampsFor({ offline: true, thinking: true, yourTurn: true, check: true, offers: { draw: "incoming" } }), { power: "fault", drive: true, move: true, check: true, draw: true });
	});
});

describe("the tray", () => {
	test("slides out a positive distance in 400 ms", () => {
		assert.ok(TRAY_OUT > 0);
		assert.equal(TRAY_MS, 400);
	});
});

describe("a library.glb without the body", () => {
	test("creating, setting, sliding, pausing & disposing do nothing & don't throw", () => {
		let renders = 0;
		createBody(new Group(), () => { renders++; });
		setBody(lampsFor({ thinking: true, check: true }));
		slideTray(true, false);
		slideTray(false, true);
		pauseBody(true);
		pauseBody(false);
		disposeBody();
		assert.equal(renders, 0);
	});
});
