// THE OPENING EXPLORER PANEL: ASKS THE SERVER FOR THE POSITION SHOWN (300 ms AFTER THE LAST STEP, ONLY WHILE THE BOX IS OPEN),
// KEEPS EACH ANSWER FOR THE PAGE, AND DRAWS THE ROWS. EVERYTHING IS INJECTED, SO IT RUNS ON PLAIN-OBJECT ELEMENTS, A FAKE get & FAKE TIMERS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { createExplorerPanel, ASK_DELAY_MS } = require("../../src/js/gameplay/explorer/index.js");

const english = makeI18n({ lang: "en", words: {} });
const spanish = makeI18n({ lang: "es", words: require("../../src/js/i18n/es/game.json") });
const flush = () => new Promise((resolve) => setImmediate(resolve));

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
const ANSWER = {
	status: 200, db: "lichess", white: 10, draws: 5, black: 5,
	moves: [
		{ san: "e4", white: 45, draws: 33, black: 22 },
		{ san: "d4", white: 1, draws: 1, black: 1 },
		{ san: "Qh5", white: 1, draws: 0, black: 0 }, // NOT LEGAL FROM THE START: LEFT OUT
	],
	opening: { eco: "A00", name: "Start position" },
};
const EMPTY = { status: 200, db: "lichess", white: 0, draws: 0, black: 0, moves: [], opening: null };

function setup(answers = [], { open = true, canPlay = () => true, i18n: { t, tn } = english, playedText } = {}) {
	const el = (tag) => ({
		tag, hidden: false, open: false, textContent: "", className: "", type: "", attrs: {}, listeners: {}, children: [], style: {},
		setAttribute(name, value) { this.attrs[name] = String(value); },
		addEventListener(type, fn) { this.listeners[type] = fn; },
		replaceChildren(...children) { this.children = children; },
		append(...children) { this.children.push(...children); },
		focus() { seen.focused = this; },
	});
	const elements = { box: Object.assign(el("details"), { open }), lichess: el("button"), masters: el("button"), opening: el("p"), status: el("p"), rows: el("ol") };
	const seen = { gets: [], played: [], timers: [], cleared: [] };
	const get = (fen, db) => { seen.gets.push({ fen, db }); const next = answers.shift(); return typeof next === "function" ? next() : Promise.resolve(next); };
	const panel = createExplorerPanel({
		get, elements, t, tn, canPlay, playedText,
		createElement: (tag) => el(tag),
		onPlay: (move) => seen.played.push(move),
		setTimer: (fn, ms) => { seen.timers.push({ fn, ms, id: seen.timers.length + 1 }); return seen.timers.length; },
		clearTimer: (id) => seen.cleared.push(id),
	});
	// RUNS THE ONE TIMER STILL PENDING (NOT CLEARED, NOT RUN), AS IF ITS 300 ms WENT BY; FAILS IF THERE IS NONE
	const run = () => {
		const pending = seen.timers.filter((timer) => !timer.ran && !seen.cleared.includes(timer.id));
		assert.equal(pending.length, 1, "exactly one pending timer");
		pending[0].ran = true;
		pending[0].fn();
	};
	const fire = async () => { run(); await flush(); };
	return { panel, elements, seen, run, fire };
}

test("a closed box asks for nothing; opening it asks once for the current position", async () => {
	const line = [];
	const { panel, elements, seen, fire } = setup([ANSWER], { open: false });
	panel.show({ fen: AFTER_E4, index: 1, line });
	panel.show({ fen: START, index: 0, line });
	assert.equal(seen.timers.length, 0);
	assert.equal(seen.gets.length, 0);
	elements.box.open = true;
	elements.box.listeners.toggle();
	await fire();
	assert.deepEqual(seen.gets, [{ fen: START, db: "lichess" }]);
});

test("three show calls inside 300 ms make one get, for the last position", async () => {
	const line = [];
	const { panel, seen, fire } = setup([ANSWER]);
	assert.equal(ASK_DELAY_MS, 300);
	panel.show({ fen: START, index: 0, line });
	panel.show({ fen: AFTER_E4, index: 1, line });
	panel.show({ fen: START, index: 0, line });
	assert.ok(seen.timers.every((timer) => timer.ms === 300));
	assert.deepEqual(seen.cleared, [1, 2]);
	await fire();
	assert.deepEqual(seen.gets, [{ fen: START, db: "lichess" }]);
});

test("an answer for a position that is no longer shown draws nothing", async () => {
	const line = [];
	let answer;
	const { panel, elements, run } = setup([() => new Promise((resolve) => { answer = resolve; })]);
	panel.show({ fen: START, index: 0, line });
	run();
	panel.show({ fen: AFTER_E4, index: 1, line });
	answer(ANSWER);
	await flush();
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.opening.hidden, true);
});

test("an answer draws its rows in order with widths, labels and the opening line", async () => {
	const { panel, elements, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	assert.equal(elements.status.textContent, "Loading…");
	await fire();
	assert.equal(elements.status.textContent, "");
	assert.equal(elements.opening.hidden, false);
	assert.equal(elements.opening.textContent, "A00 Start position");
	const rows = elements.rows.children;
	assert.equal(rows.length, 2);
	const [move, games, bar] = rows[0].children;
	assert.equal(rows[0].tag, "li");
	assert.equal(move.textContent, "e4");
	assert.equal(move.className, "explorerMove");
	assert.equal(games.className, "explorerGames");
	assert.equal(games.textContent, "100");
	assert.deepEqual(games.children.map((word) => [word.className, word.textContent]), [["srOnly", " games"]]); // A SCREEN READER HEARS "100 games"
	assert.equal(bar.className, "explorerBar");
	assert.equal(bar.attrs.role, "img");
	assert.equal(bar.attrs["aria-label"], "White 45%, draws 33%, Black 22%");
	assert.deepEqual(bar.children.map((part) => [part.className, part.style.width]), [["white", "45%"], ["draws", "33%"], ["black", "22%"]]);
	assert.equal(rows[1].children[0].textContent, "d4");
	assert.deepEqual(rows[1].children[2].children.map((part) => part.style.width), ["34%", "33%", "33%"]);
});

test("a screen reader hears one game in the singular, in English and Spanish", async () => {
	const RARE = { ...ANSWER, moves: [{ san: "e4", white: 1, draws: 0, black: 0 }, { san: "d4", white: 1, draws: 1, black: 0 }] };
	for (const [i18n, words] of [[english, [" game", " games"]], [spanish, [" partida", " partidas"]]]) {
		const { panel, elements, fire } = setup([RARE], { i18n });
		panel.show({ fen: START, index: 0, line: [] });
		await fire();
		assert.deepEqual(elements.rows.children.map((row) => row.children[1].children[0].textContent), words);
	}
});

test("no moves shows No games; later positions on the same line ask nothing, a new line asks again", async () => {
	const line = [];
	const { panel, elements, seen, fire } = setup([EMPTY, ANSWER]);
	panel.show({ fen: START, index: 4, line });
	await fire();
	assert.equal(elements.status.textContent, "No games");
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.opening.hidden, true);
	const timers = seen.timers.length;
	panel.show({ fen: AFTER_E4, index: 5, line });
	assert.equal(seen.timers.length, timers);
	assert.equal(seen.gets.length, 1);
	assert.equal(elements.status.textContent, "No games");
	panel.show({ fen: AFTER_E4, index: 5, line: [] });
	assert.equal(seen.timers.length, timers + 1);
	await fire();
	assert.deepEqual(seen.gets.at(-1), { fen: AFTER_E4, db: "lichess" });
});

test("a position already answered in this page is drawn at once with no get", async () => {
	const line = [];
	const { panel, elements, seen, fire } = setup([ANSWER, EMPTY]);
	panel.show({ fen: START, index: 0, line });
	await fire();
	panel.show({ fen: AFTER_E4, index: 1, line });
	await fire();
	const timers = seen.timers.length;
	panel.show({ fen: START, index: 0, line });
	assert.equal(seen.timers.length, timers);
	assert.equal(seen.gets.length, 2);
	assert.equal(elements.rows.children.length, 2);
	assert.equal(elements.status.textContent, "");
});

test("a 503 and a 429 show their message, leave the rows empty and are asked again", async () => {
	const busy = { status: 503, message: "The opening explorer is busy. Try again in a moment." };
	const many = { status: 429, message: "Too many requests" };
	const { panel, elements, seen, fire } = setup([busy, many, ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.status.textContent, "The opening explorer is busy. Try again in a moment.");
	assert.equal(elements.rows.children.length, 0);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.status.textContent, "Too many requests. Try again in a moment.");
	assert.equal(elements.rows.children.length, 0);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(seen.gets.length, 3);
	assert.equal(elements.rows.children.length, 2);
});

test("a rejected or empty get shows that the explorer couldn't be reached", async () => {
	const { panel, elements, fire } = setup([() => Promise.reject(new Error("offline")), undefined]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.status.textContent, "The opening explorer couldn't be reached.");
	panel.show({ fen: AFTER_E4, index: 1, line: [] });
	await fire();
	assert.equal(elements.status.textContent, "The opening explorer couldn't be reached.");
	assert.equal(elements.rows.children.length, 0);
});

test("the Masters button sets aria-pressed, asks with masters and forgets the empty line", async () => {
	const line = [];
	const { panel, elements, seen, fire } = setup([EMPTY, ANSWER]);
	panel.show({ fen: START, index: 3, line });
	await fire();
	panel.show({ fen: AFTER_E4, index: 4, line });
	elements.masters.listeners.click();
	assert.equal(elements.masters.attrs["aria-pressed"], "true");
	assert.equal(elements.lichess.attrs["aria-pressed"], "false");
	await fire();
	assert.deepEqual(seen.gets.at(-1), { fen: AFTER_E4, db: "masters" });
	assert.equal(seen.gets.length, 2); // THE POSITION PAST THE EMPTY ONE IS ASKED AGAIN IN THE OTHER DATABASE
});

test("a playable row is a button that plays its move; a refused row is a span", async () => {
	const { panel, elements, seen, fire } = setup([ANSWER], { canPlay: (move) => move.from === "e2" });
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	const [e4, d4] = elements.rows.children.map((row) => row.children[0]);
	assert.equal(e4.tag, "button");
	assert.equal(e4.type, "button");
	assert.equal(d4.tag, "span");
	e4.listeners.click();
	assert.equal(seen.played.length, 1);
	assert.equal(seen.played[0].from, "e2");
	assert.equal(seen.played[0].to, "e4");
	assert.ok("promotion" in seen.played[0]);
});

test("on a replay the playable move is marked as the game's own, for the eye and a screen reader; no other row is", async () => {
	const { panel, elements, fire } = setup([ANSWER], { canPlay: (move) => move.from === "e2", playedText: "played in the game" });
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	const [e4, d4] = elements.rows.children.map((row) => row.children[0]);
	assert.equal(e4.className, "explorerMove playedMove");
	assert.equal(e4.title, "played in the game");
	assert.deepEqual(e4.children.map((word) => [word.className, word.textContent]), [["srOnly", ", played in the game"]]); // "e4, played in the game"
	assert.deepEqual([d4.className, d4.title, d4.children.length], ["explorerMove", undefined, 0]);
});

test("without played text (the analysis board) a playable move has no mark", async () => {
	const { panel, elements, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	const e4 = elements.rows.children[0].children[0];
	assert.deepEqual([e4.className, e4.title, e4.children.length], ["explorerMove", undefined, 0]);
});

test("stop clears a pending timer", () => {
	const { panel, seen } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	panel.stop();
	assert.ok(seen.cleared.includes(seen.timers.at(-1).id));
});

test("an answer that resolves after stop draws nothing", async () => {
	let answer;
	const { panel, elements, seen, run } = setup([() => new Promise((resolve) => { answer = resolve; })]);
	panel.show({ fen: START, index: 0, line: [] });
	run();
	panel.stop();
	answer(ANSWER);
	await flush();
	assert.equal(seen.gets.length, 1);
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.opening.hidden, true);
});

test("stop removes the drawn rows and the opening line", async () => {
	const { panel, elements, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.rows.children.length, 2);
	panel.stop();
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.opening.hidden, true);
});

test("after stop a step, a toggle or a database button asks and draws nothing until start, which shows the latest position and database", async () => {
	const line = [];
	const { panel, elements, seen, fire } = setup([ANSWER, ANSWER]);
	panel.show({ fen: START, index: 0, line });
	await fire();
	panel.stop();
	const timers = seen.timers.length;
	panel.show({ fen: START, index: 0, line }); // A KEPT ANSWER ISN'T DRAWN EITHER
	assert.equal(elements.rows.children.length, 0);
	panel.show({ fen: AFTER_E4, index: 1, line });
	elements.box.listeners.toggle();
	elements.masters.listeners.click();
	assert.equal(seen.timers.length, timers);
	assert.equal(elements.status.textContent, "");
	panel.show({ fen: START, index: 0, line });
	panel.start();
	await fire();
	assert.deepEqual(seen.gets, [{ fen: START, db: "lichess" }, { fen: START, db: "masters" }]);
	assert.equal(elements.rows.children.length, 2);
});

test("start does nothing when the panel isn't stopped", () => {
	const { panel, seen } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	panel.start(); // pageshow ALSO FIRES ON THE FIRST LOAD
	assert.equal(seen.timers.length, 1);
	assert.deepEqual(seen.cleared, []);
});

test("a move clicked before stop doesn't take the focus after start", async () => {
	const { panel, elements, seen, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	elements.rows.children[0].children[0].listeners.click();
	panel.stop();
	panel.start(); // THE KEPT ANSWER IS DRAWN AT ONCE
	assert.equal(elements.rows.children.length, 2);
	assert.equal(seen.focused, undefined);
});

test("an answer for the other database, after a switch while it was in flight, draws nothing", async () => {
	let answer;
	const { panel, elements, seen, run, fire } = setup([() => new Promise((resolve) => { answer = resolve; }), ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	run();
	elements.masters.listeners.click();
	answer(ANSWER);
	await flush();
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.status.textContent, "Loading…");
	await fire();
	assert.deepEqual(seen.gets.at(-1), { fen: START, db: "masters" });
	assert.equal(elements.rows.children.length, 2);
});

test("the old rows are removed as soon as a new position starts loading", async () => {
	const { panel, elements, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.rows.children.length, 2);
	panel.show({ fen: AFTER_E4, index: 1, line: [] });
	assert.equal(elements.rows.children.length, 0);
	assert.equal(elements.opening.hidden, true);
});

test("a 200 without a moves array shows the fallback and is not kept", async () => {
	const { panel, elements, seen, fire } = setup([{ status: 200 }, ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.status.textContent, "The opening explorer couldn't be reached.");
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(seen.gets.length, 2);
	assert.equal(elements.rows.children.length, 2);
});

test("the same position shown again while its get is in flight is drawn from that answer with no second get", async () => {
	let answer;
	const { panel, elements, seen, run, fire } = setup([() => new Promise((resolve) => { answer = resolve; })]);
	panel.show({ fen: START, index: 0, line: [] });
	run();
	panel.show({ fen: START, index: 0, line: [] });
	answer(ANSWER);
	await flush();
	await fire();
	assert.equal(seen.gets.length, 1);
	assert.equal(elements.rows.children.length, 2);
});

test("stepping through positions writes Loading… to the live status once", () => {
	const { panel, elements } = setup([]);
	let writes = 0;
	let text = "";
	Object.defineProperty(elements.status, "textContent", { get: () => text, set: (value) => { writes++; text = value; } });
	for (let i = 0; i < 10; i++) { panel.show({ fen: i % 2 ? AFTER_E4 : START, index: i % 2, line: [] }); }
	assert.equal(text, "Loading…");
	assert.equal(writes, 1);
});

test("an opening with no name shows only its eco code", async () => {
	const { panel, elements, fire } = setup([{ ...ANSWER, opening: { eco: "B00" } }]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(elements.opening.textContent, "B00");
});

test("a closed box keeps no rows from an earlier position", async () => {
	const { panel, elements, fire } = setup([ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	elements.box.open = false;
	elements.box.listeners.toggle();
	panel.show({ fen: AFTER_E4, index: 1, line: [] });
	assert.equal(elements.rows.children.length, 0);
});

test("after a clicked move the focus goes to the next answer's first move button, or to the database button when none can be played", async () => {
	const BLACK = { ...ANSWER, moves: [{ san: "e5", white: 1, draws: 1, black: 1 }, { san: "c5", white: 1, draws: 1, black: 1 }] };
	const { panel, elements, seen, fire } = setup([ANSWER, BLACK, ANSWER]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	assert.equal(seen.focused, undefined); // A DRAW WITHOUT A CLICK LEAVES THE FOCUS ALONE
	elements.rows.children[0].children[0].listeners.click();
	panel.show({ fen: AFTER_E4, index: 1, line: [] }); // WHAT onPlay DOES ON THE PAGE
	await fire();
	assert.equal(seen.focused, elements.rows.children[0].children[0]);
	assert.equal(seen.focused.textContent, "e5");
	seen.focused = undefined;
	panel.show({ fen: START, index: 0, line: [] }); // KEPT ANSWER, DRAWN AT ONCE; NO CLICK, SO THE FOCUS STAYS
	assert.equal(seen.focused, undefined);
	const none = setup([ANSWER, BLACK], { canPlay: (move) => move.from === "e2" }); // ONLY WHITE'S e4 CAN BE PLAYED
	none.panel.show({ fen: START, index: 0, line: [] });
	await none.fire();
	none.elements.rows.children[0].children[0].listeners.click();
	none.panel.show({ fen: AFTER_E4, index: 1, line: [] });
	await none.fire();
	assert.equal(none.seen.focused, none.elements.lichess);
});

test("a clicked move's answer that comes after the board moved on takes no focus, then or on a later step", async () => {
	const AFTER_D4 = "rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1";
	const BLACK = { ...ANSWER, moves: [{ san: "e5", white: 1, draws: 1, black: 1 }] };
	let answer;
	const { panel, elements, seen, run, fire } = setup([ANSWER, () => new Promise((resolve) => { answer = resolve; }), BLACK]);
	panel.show({ fen: START, index: 0, line: [] });
	await fire();
	elements.rows.children[0].children[0].listeners.click();
	panel.show({ fen: AFTER_E4, index: 1, line: [] }); // WHERE THE CLICK LED
	run();
	panel.show({ fen: AFTER_D4, index: 1, line: [] }); // THE BOARD MOVES ON BEFORE THE ANSWER
	answer(BLACK);
	await flush();
	await fire();
	assert.equal(elements.rows.children.length, 1);
	assert.equal(seen.focused, undefined);
	panel.show({ fen: AFTER_E4, index: 1, line: [] }); // STEPPED BACK TO IT WITH NO CLICK: THE KEPT ANSWER IS DRAWN AT ONCE
	assert.equal(elements.rows.children.length, 1);
	assert.equal(seen.focused, undefined);
});
