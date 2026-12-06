/*
 *  boardSiteLinks.test.js  --  chess frontend tests
 *	A board page's links out of the game as startGame wires them (gameplay/index.js): the menu's Home, Analysis & Settings and the
 *	game's Replay & Review leave through handleLeave, Exit goes through handleExit, a legal link (target _blank) opens its new tab.
 *	gameplay/index.js runs on stubs: a load hook turns its require lines into imports & a resolve hook swaps each import for a data:
 *	module with the same names (no-op functions unless set below), so only renderCanvas & startGame run, on a stand-in DOM
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { registerHooks } = require("node:module");

const SOURCE = path.join(__dirname, "../../src/js/gameplay/index.js");
const S = globalThis.__siteLinks = { game: {}, handleLeave() { }, handleExit() { } };

// Names each import must export (from the source), & the few stubs that must return something
const names = {};
for (const [, list, from] of fs.readFileSync(SOURCE, "utf8").matchAll(/const \{([^}]*)\} = require\("([^"]+)"\);/g)) {
	names[from] = list.split(",").map((name) => name.trim()).filter(Boolean);
}
const OVERRIDES = {
	"./state/index.js": "export const game = globalThis.__siteLinks.game; export const canvas = { style: {} }; export const OVERRIDE_REMOTE_ONLY = false;",
	"./images/index.js": "export function imageProgress() { return 1; }",
	"./input/modes.js": "export function listenersFor() { return {}; }",
	"./renderer/index.js": "export const VIEWS = { THREE_D: '3d', TWO_D: '2d' }; export function setView() {} export function currentView() {}",
	"./menu/index.js": "export const handleLeave = globalThis.__siteLinks.handleLeave, handleExit = globalThis.__siteLinks.handleExit, socketHandlers = {};",
	"../i18n/index.js": "export function t(text) { return text; }",
};
function stubFor(specifier) {
	const own = OVERRIDES[specifier] || "";
	const rest = (names[specifier] || []).filter((name) => !new RegExp(`\\b${name}\\b`).test(own));
	return own + rest.map((name) => ` export function ${name}() {}`).join("");
}
const IS_GAMEPLAY = (url) => url && url.endsWith("/src/js/gameplay/index.js");
registerHooks({
	resolve: (specifier, context, next) => (IS_GAMEPLAY(context.parentURL)
		? { url: "data:text/javascript," + encodeURIComponent(stubFor(specifier)), shortCircuit: true } : next(specifier, context)),
	load: (url, context, next) => {
		const out = next(url, context);
		if (!IS_GAMEPLAY(url)) { return out; }
		const source = String(out.source).replace(/const (\{[^}]*\}) = require\(("[^"]+")\);/g, "import $1 from $2;"); // ESM CAN'T require
		return { ...out, format: "module", source };
	},
});

/* ---- a stand-in DOM: elements with attributes, classes & children, & the two selector shapes the wiring uses ---- */

function element(tag, attributes = {}, classes = [], children = []) {
	const node = {
		tag, attributes, classes, children, parentElement: null, style: {}, hidden: false, textContent: "", listeners: {},
		classList: { add() { }, remove() { }, contains: (name) => classes.includes(name) },
		addEventListener(type, listener) { (node.listeners[type] ||= []).push(listener); },
		append() { },
	};
	for (const child of children) { child.parentElement = node; }
	return node;
}
function descendants(node) { return node.children.flatMap((child) => [child, ...descendants(child)]); }
function inside(node, attribute) { for (let up = node.parentElement; up; up = up.parentElement) { if (attribute in up.attributes) { return true; } } return false; }
// "[attr] tag:not([attr2])" & "[attr] .class"
function select(root, selector) {
	const tagNot = selector.match(/^\[([\w-]+)\] (\w+)(?::not\(\[([\w-]+)\]\))?$/);
	if (tagNot) { return descendants(root).filter((n) => n.tag == tagNot[2] && inside(n, tagNot[1]) && !(tagNot[3] && tagNot[3] in n.attributes)); }
	const byClass = selector.match(/^\[([\w-]+)\] \.([\w-]+)$/);
	if (byClass) { return descendants(root).filter((n) => n.classes.includes(byClass[2]) && inside(n, byClass[1])); }
	throw new Error(`the stand-in DOM doesn't know ${selector}`);
}

const link = (href, attributes = {}, classes = []) => element("a", { href, ...attributes }, classes);
const home = link("/");
const settings = link("/settings");
const privacy = link("/privacy", { target: "_blank", rel: "noopener" });
const logout = element("button", { type: "button" }, ["menuButton", "logoutBtn"]); // A LOGOUT & LANGUAGE BUTTON IN A SITE GROUP: startGame LEAVES THEM ALONE
const lang = element("button", { type: "button", id: "langBtn" }, ["menuButton"]);
const gameItem = link("#", { id: "optReplay" }); // A game group's link: not a site link
const menu = element("ul", {}, [], [
	element("ul", { role: "group" }, [], [element("li", {}, [], [gameItem])]),
	element("ul", { role: "group", "data-site-nav": "" }, [], [element("li", {}, [], [home])]),
	element("ul", { role: "group", "data-site-nav": "" }, [], [element("li", {}, [], [settings]), element("li", {}, [], [lang]), element("li", {}, [], [logout])]),
	element("ul", { role: "group", "data-site-nav": "" }, [], [element("li", {}, [], [privacy])]),
]);
const byId = {};
global.document = {
	getElementById: (id) => (byId[id] ||= element("li", { id }, [], [])),
	querySelector: (selector) => (selector == "#main" ? element("main") : select(menu, selector)[0] ?? null),
	querySelectorAll: (selector) => select(menu, selector),
	addEventListener() { },
	documentElement: { classList: { add() { }, remove() { } } },
};
for (const id of Object.keys(byId)) { delete byId[id]; }
for (const id of ["optHint", "optTakeback", "optDraw", "optRestart", "optReplay", "optPgn", "optWatchLink", "optView", "optResetView"]) {
	byId[id] = element("li", { id }); byId[id].parentElement = element("li");
}
for (const id of ["optHome", "optAnalysis", "optLeaderboard"]) { // THEIR li IS HIDDEN OR SHOWN
	byId[id] = element("a", { id }); byId[id].parentElement = element("li");
}
const tab = (href, data = {}) => Object.assign(link(href), { dataset: data });
const tabs = [tab("/"), tab("/#friends", { member: "" }), tab("/puzzles"), tab("/analysis", { guest: "" })];
byId.boardTabs = Object.assign(element("nav", { id: "boardTabs" }), { querySelectorAll: () => tabs });
global.window = { innerWidth: 800, innerHeight: 600, addEventListener() { }, matchMedia: () => ({ matches: false, addEventListener() { } }) };
global.Audio = class { };

const { renderCanvas } = require(SOURCE);
const started = renderCanvas({ GAME_URL: "/api/chess", GAME_ID: "g1", PLAYER_ID: "p1", SIGNED_IN: true, VIEW: "2d" });

test("the menu's Home, Analysis and Settings and the game's Replay and Review leave through handleLeave", async () => {
	await started;
	for (const id of ["optHome", "optAnalysis", "optSettings", "optReplay", "optReview"]) {
		assert.deepEqual(byId[id].listeners.click, [S.handleLeave], id);
	}
	assert.equal(privacy.listeners.click, undefined, "target _blank: the browser opens its new tab & the game keeps running");
});

test("the menu's tab bar leaves through handleLeave and shows a member's tabs, not a guest's", async () => {
	await started; // SIGNED_IN: true
	for (const t of tabs) { assert.deepEqual(t.listeners.click, [S.handleLeave], t.attributes.href); }
	assert.deepEqual(tabs.map((t) => t.hidden), [false, false, false, true]);
	assert.deepEqual(byId.optLeaderboard.listeners.click, [S.handleLeave]);
	assert.equal(byId.optLeaderboard.parentElement.hidden, false);
});

test("at 800px and up the tab bar stays hidden and the menu keeps Home and Analysis", async () => {
	await started; // matchMedia: no match, a wide screen
	assert.equal(byId.boardTabs.hidden, true);
	assert.equal(byId.optHome.parentElement.hidden, false);
	assert.equal(byId.optAnalysis.parentElement.hidden, false);
});

test("Exit goes through handleExit, not handleLeave", async () => {
	await started;
	assert.deepEqual(byId.optExit.listeners.click, [S.handleExit]);
});

test("the board tab bar marks the page it's printed for, hidden until the game shows it", () => {
	const { boardTabs } = require("../../src/js/pages/utils/siteBar.js");
	const puzzles = boardTabs("puzzles");
	assert.match(puzzles, /^<nav id="boardTabs" class="siteLinks" aria-label="Site" hidden>/);
	assert.match(puzzles, /<a href="\/puzzles" aria-current="page">Puzzles<\/a>/);
	assert.doesNotMatch(boardTabs(null), /aria-current/);
	assert.equal((boardTabs(null).match(/data-member hidden/g) || []).length, 2); // FRIENDS & WATCH
	assert.doesNotMatch(boardTabs(null), /Games/);
});
