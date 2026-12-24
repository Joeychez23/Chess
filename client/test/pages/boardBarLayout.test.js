/*
 *  boardBarLayout.test.js  --  chess frontend tests
 *	The board pages' bars & the board (gameplay/layout, gameplay/menu/endGame.js): the safe area the board is placed in leaves the
 *	top bar's & the tab bar's room, & Back leaves a game the way the browser's back button does. Those files only load in the browser, so the
 *	checks read the source
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, strictFunction } = require("../helpers/source.js");

const read = (file) => readSrc(`js/${file}`);

test("the safe area the board is placed in leaves room for the bars", () => {
	const probe = read("gameplay/layout/index.js").match(/insetProbe\.style\.cssText = "([^"]+)"/)[1];
	assert.match(probe, /padding: calc\(env\(safe-area-inset-top, 0px\) \+ var\(--bar-top, 0px\)\) env\(safe-area-inset-right, 0px\) calc\(env\(safe-area-inset-bottom, 0px\) \+ var\(--replay-bar-height, 0px\) \+ var\(--bar-bottom, 0px\) \+ var\(--panel-peek, 0px\)\) env\(safe-area-inset-left, 0px\)/);
});

test("Back leaves like the browser's back button: nothing is stopped first, so a press with nowhere to go leaves the game running", () => {
	assert.doesNotMatch(read("gameplay/index.js"), /startBackButton\(\{[^}]*beforeLeave/);
	const leave = read("gameplay/menu/endGame.js").match(/export function handleLeave[\s\S]*?\n}/)[0];
	assert.doesNotMatch(leave, /confirm\(|prompt/i, "a link never asks either");
});

test("a board page whose game never starts still sets up the bar for the visitor: the refused pages and a game that couldn't load", () => {
	const notFound = read("pages/play/index.js").match(/function gameNotFound[\s\S]*?\n}/)[0];
	assert.match(notFound, /setUpBar\(\{ signedIn: !!sessionUser, username: sessionUser\?\.username/);
	for (const file of ["pages/analysis/index.js", "pages/puzzles/index.js"]) {
		assert.match(read(file).match(/function refuse[\s\S]*?\n}/)[0], /setUpBar\(\{ signedIn: !!sessionUser, username: sessionUser\?\.username/, file);
	}
	const notLoaded = read("gameplay/index.js").match(/\tconst loaded = game\.puzzle[\s\S]*?if \(!loaded\) \{[\s\S]*?return false;/)[0];
	assert.match(notLoaded, /setUpBar\(/, "before the !loaded return");
});

test("a guest whose game can't be made gets Login/Signup on Exit, never Logout", () => {
	const notFound = read("pages/play/index.js").match(/function gameNotFound[\s\S]*?\n}/)[0];
	assert.match(notFound, /openRefusalMenu\(title, auth, sessionUser\)/);
	// openRefusalMenu RUN AGAINST A STUB DOCUMENT: THE PAGE'S HELPERS ONLY LOAD IN THE BROWSER
	const body = read("pages/utils/boardRefusal.js").match(/export function openRefusalMenu\(title, auth, sessionUser\) \{([\s\S]*?)\n}/)[1];
	const openRefusalMenu = strictFunction("title", "auth", "sessionUser", "document", "window", "t", "GAME_ITEM_IDS", "startNav", "startLogoutButtons", "showTableBackground", body);
	const exitWith = (sessionUser) => {
		const elements = {};
		const element = (id) => elements[id] ||= { id, parentElement: {}, classes: [], classList: { add(name) { this.owner.classes.push(name); } }, addEventListener() {}, focus() {} };
		const document = { getElementById: (id) => { const el = element(id); el.classList.owner = el; return el; } };
		let logoutButtons = false;
		openRefusalMenu("Game not found", {}, sessionUser, document, { location: {} }, (text) => text, ["optResume"], () => () => {}, () => { logoutButtons = true; }, () => {});
		return { text: elements.optExit.textContent, classes: elements.optExit.classes, logoutButtons };
	};
	assert.deepEqual(exitWith(null), { text: "Login/Signup", classes: [], logoutButtons: false });
	assert.deepEqual(exitWith({ username: "someone" }), { text: "Logout", classes: ["logoutBtn"], logoutButtons: true });
});
