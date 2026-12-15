/*
 *  retryRow.test.js  --  chess frontend tests
 *	The message area's Retry Now button & countdown (gameplay/status): the growing waits, the button's 5 second gap & what stops a retry
 *
 */

const { test, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");
const { readSrc, functionSource, runFunctions } = require("../helpers/source.js");

class El {
	constructor() { this.children = []; this.attrs = {}; this.handlers = {}; this.parentNode = null; this.text = ""; }
	get textContent() { return this.text; }
	set textContent(text) { this.text = text; for (const child of this.children) { child.parentNode = null; } this.children = []; }
	append(...els) { for (const el of els) { el.parentNode = this; this.children.push(el); } }
	remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter((el) => el !== this); this.parentNode = null; } }
	setAttribute(name, value) { this.attrs[name] = value; }
	getAttribute(name) { return this.attrs[name] ?? null; }
	addEventListener(type, fn) { this.handlers[type] = fn; }
}
const area = new El();
const onWindow = {};
global.document = { getElementById: () => area, createElement: () => new El() };
global.window = { addEventListener: (type, fn) => { onWindow[type] = fn; } };
mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
mock.method(Math, "random", () => 0); // THE FULL WAITS

const { showStatus, showRetry, clearStatus, retrying } = require("../../src/js/gameplay/status/index.js");
const { retryWait } = require("../../src/js/gameplay/status/retry.js");
const game = globalThis.__AI_TURN_GAME = {}; // ai/turn.js GETS THIS FOR state/index.js, WHICH ONLY LOADS IN THE BROWSER
const STATE_STUB = "stub:ai-turn-state";
registerHooks({
	resolve: (specifier, context, next) => (specifier === "../state/index.js" && context.parentURL?.endsWith("/gameplay/ai/turn.js")
		? { url: STATE_STUB, shortCircuit: true } : next(specifier, context)),
	load: (url, context, next) => (url === STATE_STUB
		? { format: "module", source: "export const game = globalThis.__AI_TURN_GAME;", shortCircuit: true } : next(url, context)),
});
const { aiTurnAfter, cancelAiTurn } = require("../../src/js/gameplay/ai/turn.js");
const row = () => area.children[0];
const button = () => row().children[0], count = () => row().children[1].textContent;
const settle = async () => { for (let i = 0; i < 5; i++) { await null; } };

let asks;
const fail = () => { asks++; showRetry("server", "No answer", fail); }; // EVERY TRY FAILS AT ONCE

beforeEach(() => {
	clearStatus("server"); clearStatus("ai"); clearStatus("move");
	asks = 0;
});

test("the waits grow to a minute, & up to a fifth comes off at random", () => {
	assert.deepEqual([1, 2, 3, 4, 5, 9].map((tries) => retryWait(tries, 0)), [5000, 10000, 20000, 40000, 60000, 60000]);
	assert.equal(retryWait(1, 1), 4000);
	assert.equal(retryWait(0, 0), 5000);
});

test("it asks again after 5, then 10, then 20 seconds & counts down", () => {
	showRetry("server", "No answer", fail);
	assert.equal(area.textContent, "No answer");
	assert.equal(count(), "Next try in 5s");
	mock.timers.tick(2000);
	assert.equal(count(), "Next try in 3s");
	mock.timers.tick(2999);
	assert.equal(asks, 0);
	mock.timers.tick(1);
	assert.equal(asks, 1);
	assert.equal(count(), "Next try in 10s");
	mock.timers.tick(10000);
	assert.equal(asks, 2);
	assert.equal(count(), "Next try in 20s");
});

test("the countdown isn't read out & the button keeps the focus: one element, never disabled", () => {
	showRetry("server", "No answer", fail);
	const first = button();
	assert.equal(row().getAttribute("aria-live"), "off");
	mock.timers.tick(5000);
	assert.equal(button(), first);
	first.handlers.click();
	assert.equal(first.getAttribute("aria-disabled"), "true");
	assert.notEqual(first.disabled, true);
});

test("Retry Now asks at once, then waits 5 seconds before it can be pressed again. The automatic wait doesn't grow", () => {
	showRetry("server", "No answer", fail);
	button().handlers.click();
	assert.equal(asks, 1);
	assert.equal(count(), "Next try in 5s");
	button().handlers.click();
	assert.equal(asks, 1, "still locked");
	mock.timers.tick(4999);
	assert.equal(button().getAttribute("aria-disabled"), "true");
	mock.timers.tick(1); // THE AUTOMATIC TRY
	assert.equal(asks, 2);
	mock.timers.tick(500);
	assert.equal(button().getAttribute("aria-disabled"), "false");
	button().handlers.click();
	assert.equal(asks, 3);
});

test("an answer takes the row away, stops the timer & starts the waits over", () => {
	showRetry("server", "No answer", fail);
	mock.timers.tick(5000);
	assert.equal(retrying("server"), true);
	clearStatus("server");
	assert.equal(retrying("server"), false);
	assert.equal(area.children.length, 0);
	assert.equal(area.textContent, "");
	mock.timers.tick(60000);
	assert.equal(asks, 1);
	showRetry("server", "No answer", fail);
	assert.equal(count(), "Next try in 5s");
});

test("a try that ends without an answer waits again instead of staying on Trying…", async () => {
	let done;
	showRetry("server", "No answer", () => new Promise((resolve) => { done = resolve; }));
	mock.timers.tick(5000);
	assert.equal(count(), "Trying…");
	done();
	await settle();
	assert.equal(count(), "Next try in 5s");
});

test("the row goes with its message: a newer one hides it, & it comes back", () => {
	showRetry("server", "No answer", fail);
	showStatus("move", "Not your turn");
	assert.equal(area.children.length, 0);
	clearStatus("move");
	assert.equal(area.textContent, "No answer");
	assert.equal(area.children.length, 1);
});

test("a message that goes tells a waiting loop, so it isn't left hanging", async () => {
	let went = false;
	showRetry("ai", "No answer").then(() => { went = true; });
	await Promise.resolve();
	assert.equal(went, false);
	clearStatus("ai");
	await Promise.resolve();
	assert.equal(went, true);
});

test("a waiting loop is told when it's time to ask again", async () => {
	let asked = false;
	showRetry("ai", "No answer").then(() => { asked = true; });
	mock.timers.tick(5000);
	await Promise.resolve();
	assert.equal(asked, true);
	clearStatus("ai");
});

test("back online asks at once & starts the waits over", () => {
	showRetry("server", "No answer", fail);
	mock.timers.tick(5000);
	mock.timers.tick(10000);
	assert.equal(asks, 2);
	onWindow.online();
	assert.equal(asks, 3);
	assert.equal(count(), "Next try in 5s");
});

test("a press or coming back online while a try is out doesn't ask a second time", () => {
	showRetry("server", "No answer", () => { asks++; return new Promise(() => {}); }); // A STUCK REQUEST
	mock.timers.tick(5000);
	assert.equal(asks, 1);
	mock.timers.tick(5500);
	assert.equal(button().getAttribute("aria-disabled"), "false");
	button().handlers.click();
	onWindow.online();
	assert.equal(asks, 1);
	assert.equal(count(), "Trying…");
});

test("a press counts for its own try only: the next automatic failure makes the wait grow", async () => {
	const again = () => { asks++; if (asks === 1) { return Promise.resolve(); } showRetry("server", "No answer", again); }; // THE PRESSED TRY GIVES UP
	showRetry("server", "No answer", again);
	button().handlers.click();
	await settle();
	assert.equal(count(), "Next try in 5s");
	mock.timers.tick(5000);
	assert.equal(asks, 2);
	assert.equal(count(), "Next try in 10s");
});

test("a plain message of the same kind ends a waiting retry for good", () => {
	showRetry("server", "No answer", fail);
	showStatus("server", "Reload the page");
	assert.equal(retrying("server"), false);
	assert.equal(area.children.length, 0);
	mock.timers.tick(120000);
	assert.equal(asks, 0);
	assert.equal(area.textContent, "Reload the page");
});

/* ---- the callers ---- */

test("the AI, Card Guy, the opponent's move & a watched game use the row", () => {
	for (const [file, name, kind] of [["index.js", "startAiSlide", "ai"], ["cards/flow.js", "runCardGuyLoop", "ai"], ["moves/opponent.js", "opponentMoveFailed", "server"], ["watch/index.js", "refresh", "server"]]) {
		assert.match(functionSource(readSrc(`js/gameplay/${file}`), name), new RegExp(`showRetry\\("${kind}"`), file);
	}
});

/**
 * @description menu/connection.js connectionHandlers cut from its source & run on stubs: the game it marks, its one timer & how often read ran
 */
function connection({ gameOver = false, waiting = false } = {}) {
	const page = { game: { gameOver }, timer: null, reads: 0, said: [] };
	const scope = {
		game: page.game, t: (text) => text, OFFLINE_POLL: 5000, retrying: (kind) => kind === "server" && waiting,
		showStatus: (kind, text) => page.said.push([kind, text]),
		setInterval: (run, ms) => (page.timer = { run, ms }), clearInterval: (timer) => { if (timer === page.timer) { page.timer = null; } },
	};
	const { connectionHandlers } = runFunctions(readSrc("js/gameplay/menu/connection.js"), ["connectionHandlers"], scope);
	return Object.assign(page, connectionHandlers(() => page.reads++));
}

test("the socket-down poll reads the game every OFFLINE_POLL, and leaves a failed read to its own next try & a finished game alone", () => {
	for (const lost of ["connectionLost", "connectionFailed"]) {
		const page = connection();
		page[lost]();
		assert.equal(page.timer.ms, 5000, lost);
		page.timer.run();
		assert.equal(page.reads, 1, lost);
		assert.equal(page.game.offline, true, lost);
		assert.equal(page.game.refresh, true, lost); // THE NEXT FRAME TELLS THE 3D MONITOR
	}
	for (const state of [{ waiting: true }, { gameOver: true }]) {
		const page = connection(state);
		page.connectionLost();
		page.timer.run();
		assert.equal(page.reads, 0, JSON.stringify(state));
	}
});

test("a player's board & a spectator's poll through the same handlers, each with its own read, and stop when the socket reconnects", () => {
	const page = connection();
	page.connectionLost();
	page.reconnected();
	assert.equal(page.timer, null);
	assert.equal(page.game.offline, false);
	assert.deepEqual(page.said.map(([kind]) => kind), ["connection", "connection"]);
	assert.match(readSrc("js/gameplay/menu/index.js"), /\.\.\.connectionHandlers\(function \(\) \{ if \(!moveInFlight\(\)\) \{ checkOpponentMove\(\); \} \}\)/); // NOT MID MOVE OR SLIDE
	const watch = functionSource(readSrc("js/gameplay/watch/index.js"), "startWatch");
	assert.match(watch, /\.\.\.connectionHandlers\(refresh\)/);
});

test("the AI's turn after a wait: renderLoop is told once the wait is over", () => {
	Object.assign(game, { aiTurn: false, refresh: false });
	game.aiTimer = aiTurnAfter(500);
	mock.timers.tick(499);
	assert.equal(game.aiTurn, false);
	mock.timers.tick(1);
	assert.equal(game.aiTurn, true);
	assert.equal(game.refresh, true);
});

test("a takeback or a forfeit stops the AI's waiting turn & its retry, the button too", () => {
	Object.assign(game, { aiTurn: false, refresh: false });
	game.aiTimer = aiTurnAfter(500);
	showRetry("ai", "No answer", fail);
	cancelAiTurn();
	assert.equal(retrying("ai"), false);
	assert.equal(area.children.length, 0);
	mock.timers.tick(120000);
	assert.equal(game.aiTurn, false);
	assert.equal(asks, 0);
});
