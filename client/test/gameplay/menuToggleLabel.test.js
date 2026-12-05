/*
 *  menuToggleLabel.test.js  --  chess frontend tests
 *	The menu's on/off & choice items (gameplay/menu/toggleLabel.js setToggleLabel): the name on the left, the state on the right,
 *	the state heard once in the accessible name, & the five call sites in menu/index.js & analysis/index.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src/js/gameplay");
const read = (file) => fs.readFileSync(path.join(SRC, file), "utf8");

/** A fake element: what setToggleLabel touches */
function element(tag) {
	const el = {
		tag, children: [], attrs: {}, className: "", textContent: "",
		setAttribute: (name, value) => { el.attrs[name] = String(value); },
		removeAttribute: (name) => { delete el.attrs[name]; },
		replaceChildren: (...kids) => { el.children = kids; },
	};
	return el;
}
global.document = { createElement: element, createTextNode: (text) => ({ tag: "#text", textContent: text }) };
const { setToggleLabel } = require("../../src/js/gameplay/menu/toggleLabel.js");

/** What a screen reader hears: every text not inside an aria-hidden element */
const heard = (node) => node.attrs?.["aria-hidden"] === "true" ? "" : node.children?.length ? node.children.map(heard).join("") : node.textContent;
const stateSpan = (button) => button.children.find((kid) => kid.className === "menuState");

test("a two-state item reads its name, shows its state and is a pressed button", () => {
	const button = element("button");
	setToggleLabel(button, "Sound", "On", true);
	assert.equal(button.children[0].tag, "#text");
	assert.equal(button.children[0].textContent, "Sound");
	assert.equal(stateSpan(button).textContent, "On");
	assert.equal(stateSpan(button).attrs["aria-hidden"], "true");
	assert.equal(button.attrs["aria-pressed"], "true");
	assert.equal(heard(button), "Sound", "aria-pressed says the state, so the name doesn't repeat it");
	setToggleLabel(button, "Sound", "Off", false);
	assert.equal(button.attrs["aria-pressed"], "false");
	assert.equal(stateSpan(button).textContent, "Off");
	assert.equal(button.children.filter((kid) => kid.className === "menuState").length, 1, "the old state is replaced, not added to");
});

test("a choice item carries its state in its name and has no aria-pressed", () => {
	const button = element("button");
	button.setAttribute("aria-pressed", "true");
	setToggleLabel(button, "View", "3D");
	assert.equal("aria-pressed" in button.attrs, false);
	assert.equal(stateSpan(button).textContent, "3D");
	assert.equal(stateSpan(button).attrs["aria-hidden"], "true");
	const said = button.children.find((kid) => kid.className === "srOnly");
	assert.equal(said.textContent, " 3D");
	assert.equal(heard(button), "View 3D");
});

test("the menu's toggles use setToggleLabel and say the current state", () => {
	const menu = read("menu/index.js");
	const analysis = read("analysis/index.js");
	assert.match(menu, /setToggleLabel\(optSoundBtn, t\("Sound"\), game\.soundOn \? t\("On"\) : t\("Off"\), game\.soundOn\)/);
	assert.equal(menu.match(/setToggleLabel\(optSoundBtn,/g).length, 2, "loadSound & handleSound");
	assert.match(menu, /setToggleLabel\(optViewBtn, t\("View"\), on === VIEWS\.THREE_D \? t\("3D"\) : t\("2D"\)\)/);
	assert.match(menu, /setToggleLabel\(optAutoLeanBtn, t\("Auto lean"\), on \? t\("On"\) : t\("Off"\), on\)/);
	assert.match(menu, /setToggleLabel\(optStatusDisplayBtn, t\("Status display"\), statusPref\.current\(\) === "badges" \? t\("Badges"\) : t\("Effects"\)\)/);
	assert.match(analysis, /setToggleLabel\(optEvalBarBtn, t\("Eval bar"\), barOn \? t\("On"\) : t\("Off"\), barOn\)/);
	for (const old of ["Turn Sound: ", "View: 2D", "View: 3D", "Turn Auto Lean: ", "Status Display: ", "Turn Eval Bar: "]) {
		assert.equal(menu.includes(old) || analysis.includes(old), false, `no "${old}" label left`);
	}
});

test("the state word is never HTML", () => {
	const source = read("menu/toggleLabel.js");
	assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(source), false);
});

test("where 3D can't run yet, View keeps its plain not-yet words, with no state", () => {
	const menu = read("menu/index.js");
	const words = /function setViewWords\(on\) \{([\s\S]*?)\n\}/.exec(menu)[1];
	assert.match(words, /if \(no3D\) \{ optViewBtn\.textContent = notYet; \} else \{ setToggleLabel\(optViewBtn,/); // textContent DROPS THE STATE SPAN
	assert.match(words, /t\("3D remote in progress\.\.\."\) : t\("3D touch in progress\.\.\."\)/);
});
