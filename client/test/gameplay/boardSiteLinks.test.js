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
const S = globalThis.__siteLinks = { game: {}, handleLeave() { }, handleExit() { }, boardBar: require("../../src/js/gameplay/menu/boardBar.js") }; // boardBar.js IS PURE: THE REAL RULES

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
	"./menu/boardBar.js": "export const goToItems = globalThis.__siteLinks.boardBar.goToItems, showFor = globalThis.__siteLinks.boardBar.showFor, setUpBar = globalThis.__siteLinks.boardBar.setUpBar;",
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
const docListeners = {}; // "boardview": THE VIEW WAS SET (menu/index.js)
global.document = {
	getElementById: (id) => (id == "board3D" ? null : (byId[id] ||= element("li", { id }, [], []))), // 2D: THE 3D BOARD ISN'T IN THE PAGE
	querySelector: (selector) => (selector == "#main" ? element("main") : selector == ".boardBar" ? bar : select(menu, selector)[0] ?? null),
	querySelectorAll: (selector) => select(menu, selector),
	addEventListener(type, listener) { (docListeners[type] ||= []).push(listener); },
	body: { classList: { add: (name) => bodyClasses.add(name), remove: (name) => bodyClasses.delete(name), contains: (name) => bodyClasses.has(name) } },
	documentElement: { classList: { add() { }, remove() { } } },
};
for (const id of Object.keys(byId)) { delete byId[id]; }
for (const id of ["optHint", "optTakeback", "optDraw", "optRestart", "optReplay", "optPgn", "optWatchLink", "optView", "optResetView"]) {
	byId[id] = element("li", { id }); byId[id].parentElement = element("li");
}
for (const id of ["optHome", "optAnalysis", "optLeaderboard", "optSettings"]) { // THEIR li IS HIDDEN OR SHOWN
	byId[id] = element("a", { id }); byId[id].parentElement = element("li");
}
const tab = (href, data = {}) => Object.assign(link(href), { dataset: data });
const tabs = [tab("/"), tab("/friends", { member: "" }), tab("/puzzles"), tab("/analysis", { guest: "" })];
const account = [tab("/settings", { member: "" }), tab("/login", { guest: "" })]; // PROFILE & SIGN IN, BESIDE THE TABS IN THE BAR
const mark = tab("/"); // THE WORDMARK
byId.barProfile = account[0];
// THE BOARD PAGES' BAR (siteBar.js boardBar): ITS LINKS, & THE ONES MARKED FOR A MEMBER OR A GUEST
const bodyClasses = new Set();
const bar = { attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute(name) { delete this.attributes[name]; }, querySelectorAll: (selector) => (selector == "a" ? [mark, ...tabs, ...account] : [...tabs, ...account].filter((a) => "member" in a.dataset || "guest" in a.dataset)) };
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

test("every link in the board's bar leaves through handleLeave: the wordmark, the tabs and the account links", async () => {
	await started;
	for (const a of [mark, ...tabs, ...account]) { assert.deepEqual(a.listeners.click, [S.handleLeave], a.attributes.href); }
	assert.deepEqual(byId.optLeaderboard.listeners.click, [S.handleLeave]);
});

test("a member sees the member's links in the bar, account links included, not a guest's", async () => {
	await started; // SIGNED_IN: true
	assert.deepEqual(tabs.map((t) => t.hidden), [false, false, false, true]);
	assert.deepEqual(account.map((a) => a.hidden), [false, true]);
});

test("the bar is never hidden by the screen's width: css shows its links as a bar or as tabs", async () => {
	await started;
	assert.notEqual(byId.boardTabs?.hidden, true);
});

test("at 800px and up in 2D the bar holds every page, so the menu repeats none of them", async () => {
	await started; // matchMedia: no match, a wide screen; no #board3D
	for (const id of ["optHome", "optAnalysis", "optLeaderboard", "optSettings"]) { assert.equal(byId[id].parentElement.hidden, true, id); }
	assert.equal(byId.menuNavName.textContent, "Go to");
});

test("Exit goes through handleExit, not handleLeave", async () => {
	await started;
	assert.deepEqual(byId.optExit.listeners.click, [S.handleExit]);
});

test("the board bar's tabs mark the page they're printed for and hide a member's links until the game shows them", () => {
	const { boardBar } = require("../../src/js/pages/utils/siteBar.js");
	const puzzles = boardBar("puzzles");
	assert.match(puzzles, /<nav id="boardTabs" class="siteLinks" aria-label="Site">/);
	assert.match(puzzles, /<a href="\/puzzles" aria-current="page">Puzzles<\/a>/);
	assert.doesNotMatch(boardBar(null), /aria-current/);
	assert.equal((boardBar(null).match(/data-member hidden/g) || []).length, 6); // ANALYSIS (WIDE), FRIENDS, LEADERBOARD, WATCH, PROFILE, SETTINGS
	assert.doesNotMatch(boardBar(null), /Games/);
});

test("switching to 3D, where there is no bar, puts every page back in the menu, and 2D takes them out again", async () => {
	await started;
	const view = (detail) => { for (const listener of docListeners.boardview) { listener({ detail }); } };
	view("3d");
	for (const id of ["optHome", "optAnalysis", "optLeaderboard", "optSettings"]) { assert.equal(byId[id].parentElement.hidden, false, id); }
	assert.equal(byId.menuNavName.textContent, "Go to");
	view("2d");
	for (const id of ["optHome", "optAnalysis", "optLeaderboard", "optSettings"]) { assert.equal(byId[id].parentElement.hidden, true, id); }
});

test("in 3D the bar holds only the menu button, so it stops being a landmark for screen readers; 2D gives it back", async () => {
	await started;
	const view = (detail) => { for (const listener of docListeners.boardview) { listener({ detail }); } };
	view("3d");
	assert.equal(bar.attributes.role, "none");
	view("2d");
	assert.equal("role" in bar.attributes, false);
});

test("a page that opens on 3D says so until its board is up or it falls back to 2D, which lays the board out again under the bar", () => {
	const source = fs.readFileSync(SOURCE, "utf8");
	assert.match(source, /if \(view === VIEWS\.THREE_D\) \{ document\.body\.classList\.add\("wants3D"\); \}/);
	const listener = source.slice(source.indexOf('document.addEventListener("boardview"'), source.indexOf("\n\t});", source.indexOf('document.addEventListener("boardview"')));
	assert.match(listener, /const waited = document\.body\.classList\.contains\("wants3D"\);\s+document\.body\.classList\.remove\("wants3D"\);/);
	assert.match(listener, /if \(waited && !threeD\) \{ handleWindowResize\(\); \}/);
	assert.ok(source.indexOf('classList.add("wants3D")') < source.indexOf("fadeInOn3D();"), "before the page can be shown");
});
