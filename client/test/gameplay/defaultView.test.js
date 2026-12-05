// THE BOARD'S VIEW WHEN A GAME STARTS (menu/index.js loadView): 2D UNLESS THE PLAYER PICKED 3D, & 3D ONLY WHERE IT CAN RUN.
// loadView'S SOURCE IS RUN ON STUBS (AS experimentalCards.test.js DOES), THE MENU MODULE NEEDS ITS DOM AS IT LOADS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/gameplay/menu/index.js"), "utf8");
const body = /function loadView\(\) \{([\s\S]*?)\n\}/.exec(source)[1];
const VIEWS = { TWO_D: "2d", THREE_D: "3d" };

function loadView(saved, canRun) {
	const localStorage = { getItem: (key) => { if (saved instanceof Error) { throw saved; } return key === "VIEW" ? saved : null; } };
	return new Function("setViewWords", "onViewChange", "can3D", "localStorage", "VIEWS", "VIEW_KEY", body)(() => {}, () => {}, () => canRun, localStorage, VIEWS, "VIEW");
}

test("nothing saved, or storage blocked: 2D, even where 3D can run", () => {
	assert.equal(loadView(null, true), "2d");
	assert.equal(loadView(new Error("private mode"), true), "2d");
});

test("a saved 3d turns 3D on where it can run, and stays 2D on a phone or tablet", () => {
	assert.equal(loadView("3d", true), "3d");
	assert.equal(loadView("3d", false), "2d");
});

test("a saved 2d, or anything else, is 2D", () => {
	assert.equal(loadView("2d", true), "2d");
	assert.equal(loadView("cube", true), "2d");
});
