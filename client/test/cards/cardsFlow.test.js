// cards/flow.js, CARD GUY'S LOOP & act ON ANSWERS THAT THROW, FINAL REFUSALS & LOST ANSWERS, A LOST TURN TOLD,
// A FINISHED GAME OF AN OLDER ENGINE VERSION OPENED READ-ONLY & THE BARE DESK'S TAP. flow.js IS AN ES MODULE THAT ALSO require()s: ITS SOURCE IS
// COMPILED AS CommonJS WITH ITS export KEYWORDS STRIPPED, ITS IMPORTS STUBBED (THE REAL store.js, select.js, duelShow.js & boardShow.js), ITS TIMERS AT 0 MS
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), Module = require("node:module");
const { parse } = require("acorn"); // COMES WITH webpack, WHICH READS THE CLIENT'S MODULES WITH IT

const { SRC, readSrc } = require("../helpers/source.js");

const G = path.join(SRC, "js/gameplay");
const realTimeout = global.setTimeout;
global.setTimeout = (fn) => realTimeout(fn, 0); // CARD_GUY_WAIT & RETRY_WAIT AT ONCE
global.document = { getElementById: () => null, querySelectorAll: () => [], activeElement: null };

const log = [];
const game = { GAME_URL: "/api/chess", GAME_ID: "g1", gameOver: false };
const chess = { loads: [], throwOnce: false };
const api = { calls: { action: 0, cardGuy: 0, get: 0 }, cardGuyAnswers: [], actionAnswers: [], getAnswers: [] };
const next = (list) => { const a = list.length > 1 ? list.shift() : list[0]; return typeof a === "function" ? a() : a; }; // THE LAST ANSWER REPEATS
let tablePick = null;
const stubs = {
	[path.join(G, "state/index.js")]: { game, chessInst: { load(fen) { if (chess.throwOnce) { chess.throwOnce = false; throw new Error("boom in show"); } chess.loads.push(fen); } } },
	[path.join(G, "cards/api.js")]: {
		sendAction: async () => { api.calls.action++; return next(api.actionAnswers); },
		cardGuyTurn: async () => { api.calls.cardGuy++; return next(api.cardGuyAnswers); },
		getCardsGame: async () => { api.calls.get++; return next(api.getAnswers); },
		getCardGuy: async () => ({ name: "Card Guy" }),
	},
	[path.join(G, "bots/say.js")]: { showBot() {} },
	[path.join(G, "menu/offers.js")]: { showGameOver(r) { log.push(["gameOver", r]); game.gameOver = true; } },
	[path.join(G, "status/index.js")]: { showStatus: (k, m) => log.push(["status", k, m]), showRetry: (k, m) => { log.push(["status", k, m]); return new Promise((resolve) => realTimeout(resolve, 0)); }, clearStatus: (k) => log.push(["clear", k]), MESSAGE_TIME: 1 },
	[path.join(G, "renderer/index.js")]: new Proxy({}, { get: (o, k) => k === "onTablePick" ? (fn) => { tablePick = fn; } : k === "boardStep3D" ? async () => {} : () => { log.push(["renderer", k]); return false; } }),
	[path.join(G, "three/cardTable/tableLayout.js")]: { plaqueAnchor: () => null },
	[path.join(G, "three/cardTable/cardFaces.js")]: { rarityColor: () => "" },
	[path.join(G, "validate/index.js")]: { forfeitGame: async () => ({ status: 200 }) },
};
// flow.js's own sub-files (cards.prompts.js, cards.drag.js, cards.state.js) are ES modules that also require(): compiled the same way, once each
const subFiles = {};
/** An ES module's text as strict code with `export ` dropped from each declaration, & every name those declare (a list's too: export let a, b). Parsed, so
 * text that only looks like an export is left alone. An export that declares no plain name (export { }, export default, export *, export const { }) throws here
 * by file & reason: left in the text, Node takes the file for an ES module & the load stops at "module is not defined", far from the cause */
const dropExports = (file, code) => {
	const names = [];
	let text = code;
	let body;
	try { body = parse(code, { ecmaVersion: "latest", sourceType: "module" }).body; } catch (error) { throw new SyntaxError(`${path.basename(file)}: ${error.message}`, { cause: error }); } // acorn's OWN ERROR NAMES NO FILE
	const exports = body.filter((node) => node.type.startsWith("Export"));
	for (const node of exports.reverse()) { // THE LAST ONE FIRST, SO THE EARLIER ONES KEEP THEIR PLACE IN THE TEXT
		const ids = node.declaration?.declarations?.map((declared) => declared.id) ?? [node.declaration?.id];
		if (node.type !== "ExportNamedDeclaration" || ids.some((id) => id?.type !== "Identifier")) {
			throw new Error(`${path.basename(file)} has an export this harness can't compile: only an exported function, class, const, let or var with plain names`);
		}
		names.unshift(...ids.map((id) => id.name));
		text = text.slice(0, node.start) + text.slice(node.start + "export".length); // ONLY THE WORD: A LINE BREAK AFTER IT STAYS, SO LINE NUMBERS DO
	}
	return { text: `"use strict"; ${text}`, names }; // AN ES MODULE IS STRICT; ON THE FIRST LINE, SO LINE NUMBERS STAY THE FILE'S
};
const compileSubFile = (file, code = fs.readFileSync(file, "utf8")) => {
	const { text, names } = dropExports(file, code);
	const sub = new Module(file, module); sub.filename = file; sub.paths = Module._nodeModulePaths(path.dirname(file));
	sub._compile(`${text}\nmodule.exports = { ${names.map((name) => `get ${name}() { return ${name}; }`).join(", ")} };`, file); // GETTERS: AN export let READS LIVE
	return sub.exports;
};
const origLoad = Module._load;
Module._load = function (req, parent, ...rest) {
	let f; try { f = Module._resolveFilename(req, parent); } catch { f = null; }
	if (f && /[\\/]cards[\\/]cards\.(prompts|drag|state)\.js$/.test(f)) { return subFiles[f] || (subFiles[f] = compileSubFile(f)); }
	return f && stubs[f] ? stubs[f] : origLoad.call(this, req, parent, ...rest);
};
const FILE = path.join(G, "cards/flow.js");
const src = `${dropExports(FILE, readSrc("js/gameplay/cards/flow.js")).text}\nmodule.exports = { startCards, act, playCardGuy };`;
const m = new Module(FILE, module); m.filename = FILE; m.paths = Module._nodeModulePaths(path.dirname(FILE));
m._compile(src, FILE);
Module._load = origLoad;
const flow = m.exports;
const { cards } = require("../../src/js/gameplay/cards/store.js");
const settle = () => new Promise((r) => realTimeout(r, 30));

const board = (turn) => ({ sq: Array(64).fill(null), turn, castling: "-", ep: null, half: 0, full: 1, hidden: 0 });
const view = (turn) => ({ board: board(turn), players: { w: {}, b: {} }, duel: null, result: null, effects: [], piled: [] });
const answer = (extra = {}) => ({ status: 200, you: "w", view: view("b"), legal: [], card_guy_due: false, result: null, events: [], ...extra });
const statuses = () => log.filter((l) => l[0] === "status").map((l) => l[2]);
const OLDER = "This Chess Cards game is from an older version and can't go on.", NOT_LOADED = "The game couldn't be loaded. Reload the page to try again.";

beforeEach(async () => {
	game.gameOver = true; // ANY LOOP STILL RUNNING STOPS
	await settle();
	game.gameOver = false;
	Object.assign(cards, { view: null, legal: [], you: null, result: null, cardGuyDue: false, hidden: false, catalog: {} });
	Object.assign(api.calls, { action: 0, cardGuy: 0, get: 0 });
	api.cardGuyAnswers = []; api.actionAnswers = []; api.getAnswers = [];
	chess.loads = []; chess.throwOnce = false;
	log.length = 0;
});

/* ---- an answer whose show throws doesn't stop Card Guy for good ---- */

test("a throw showing Card Guy's answer tells the player & he is asked again", async () => {
	let n = 0;
	api.cardGuyAnswers = [() => { n++; if (n === 1) { chess.throwOnce = true; } return answer({ card_guy_due: n < 3 }); }];
	flow.startCards(answer({ card_guy_due: true }));
	await settle(); await settle();
	assert.equal(api.calls.cardGuy, 3);
	assert.ok(log.some((l) => l[0] === "status" && l[1] === "ai" && /couldn't be shown/.test(l[2])));
	assert.equal(cards.cardGuyDue, false);
});

test("a throw showing the player's own answer still starts Card Guy's loop", async () => {
	flow.startCards(answer({ view: view("w") }));
	chess.throwOnce = true;
	api.actionAnswers = [answer({ card_guy_due: true })];
	api.cardGuyAnswers = [answer()];
	await flow.act({ type: "move", from: "e2", to: "e4" });
	await settle();
	assert.equal(api.calls.cardGuy, 1);
	assert.ok(statuses().some((s) => /couldn't be shown/.test(s)));
});

/* ---- a final refusal with no view stops the loop & act ---- */

test("the older-version 409 from /card-guy is asked once & offers the forfeit", async () => {
	api.cardGuyAnswers = [{ status: 409, game_id: "g1", message: "This game is from an older version" }];
	flow.startCards(answer({ card_guy_due: true }));
	await settle(); await settle();
	assert.equal(api.calls.cardGuy, 1);
	assert.ok(statuses().includes(OLDER));
	assert.ok(!statuses().includes("Card Guy isn't answering. Trying again…"));
});

for (const status of [404, 403]) {
	test(`a ${status} from /card-guy is asked once & says the game couldn't be loaded`, async () => {
		api.cardGuyAnswers = [{ status, message: "no" }];
		flow.startCards(answer({ card_guy_due: true }));
		await settle(); await settle();
		assert.equal(api.calls.cardGuy, 1);
		assert.ok(statuses().includes(NOT_LOADED));
	});
}

test("no answer or a 5xx from /card-guy is still asked again", async () => {
	api.cardGuyAnswers = [undefined, { status: 500, serverError: true }, answer()];
	flow.startCards(answer({ card_guy_due: true }));
	await settle(); await settle();
	assert.equal(api.calls.cardGuy, 3);
	assert.ok(statuses().includes("Card Guy isn't answering. Trying again…"));
});

test("act on the older-version 409 offers the forfeit, no retry message, no re-read", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [{ status: 409, game_id: "g1", message: "This game is from an older version" }];
	assert.deepEqual(await flow.act({ type: "move", from: "e2", to: "e4" }), []);
	assert.ok(statuses().includes(OLDER));
	assert.ok(!statuses().includes("That didn't go through. Try again."));
	assert.equal(api.calls.get, 0);
});

test("act on a 404 says the game couldn't be loaded, no re-read", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [{ status: 404, message: "gone" }];
	assert.deepEqual(await flow.act({ type: "move", from: "e2", to: "e4" }), []);
	assert.ok(statuses().includes(NOT_LOADED));
	assert.equal(api.calls.get, 0);
});

/* ---- a lost answer re-reads the game & goes on from it ---- */

test("an action's lost answer re-reads the game once & asks Card Guy when he is owed", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [undefined];
	api.getAnswers = [answer({ card_guy_due: true })];
	api.cardGuyAnswers = [answer()];
	await flow.act({ type: "move", from: "e2", to: "e4" });
	await settle();
	assert.equal(api.calls.get, 1);
	assert.equal(api.calls.cardGuy, 1);
	assert.ok(!statuses().includes("That didn't go through. Try again.")); // THE RE-READ SHOWS THE GAME MOVED ON: THE PLAY WAS SAVED
});

test("a lost answer whose re-read is lost too changes nothing & asks nothing more", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [undefined];
	api.getAnswers = [undefined];
	assert.deepEqual(await flow.act({ type: "move", from: "e2", to: "e4" }), []);
	await settle();
	assert.equal(api.calls.get, 1);
	assert.equal(api.calls.cardGuy, 0);
});

test("a lost answer whose re-read is the older-version 409 offers the forfeit", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [undefined];
	api.getAnswers = [{ status: 409, game_id: "g1", message: "older" }];
	await flow.act({ type: "move", from: "e2", to: "e4" });
	assert.ok(statuses().includes(OLDER));
});

/* ---- a lost turn is told ---- */

test("a turn-skipped event tells whose turn was lost, once per event", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [answer({ view: view("w"), events: [{ type: "turn-skipped", player: "b" }] })];
	await flow.act({ type: "move", from: "e2", to: "e4" });
	assert.deepEqual(statuses().filter((s) => /loses? this turn/.test(s)), ["Card Guy loses this turn."]);
	log.length = 0;
	api.actionAnswers = [answer({ card_guy_due: true })];
	api.cardGuyAnswers = [answer({ events: [{ type: "turn-skipped", player: "w" }], card_guy_due: true }), answer({ view: view("w") })];
	await flow.act({ type: "move", from: "d2", to: "d4" });
	await settle();
	assert.deepEqual(statuses().filter((s) => /loses? this turn/.test(s)), ["You lose this turn."]);
	assert.ok(log.some((l) => l[0] === "status" && l[1] === "action" && l[2] === "You lose this turn."));
});

/* ---- a finished game of an older version opens read-only ---- */

test("a finished older-version game opens read-only: sides, the board from fen, the result, no forfeit, no table, no Card Guy", async () => {
	const fen = "4k3/8/8/8/8/8/8/4K3 w - - 0 1", result = { winner: "w", reason: "king" };
	const loaded = flow.startCards({ status: 200, game_id: "g1", older: true, you: "b", fen, result, message: "This game is from an older version" });
	await settle();
	assert.equal(loaded, true);
	assert.equal(game.playerColor, "b");
	assert.equal(game.opponentColor, "w");
	assert.deepEqual(chess.loads, [fen]);
	assert.deepEqual(log.filter((l) => l[0] === "gameOver"), [["gameOver", result]]);
	assert.ok(!statuses().includes(OLDER));
	assert.ok(!log.some((l) => l[0] === "renderer" && l[1] === "setTable3D"));
	assert.equal(api.calls.cardGuy, 0);
});

test("an open older-version game (the 409, no result) still offers the forfeit", () => {
	assert.equal(flow.startCards({ status: 409, game_id: "g1", message: "This game is from an older version" }), false);
	assert.ok(statuses().includes(OLDER));
});

/* ---- flow.js's desk branch, kept as it is ---- */

test("the bare desk tapped while the promotion cards are out puts them back; with none out it does nothing", () => {
	const promos = ["q", "r", "b", "n"].map((p) => ({ type: "move", from: "e7", to: "e8", promotion: p }));
	const v = view("w"); v.board.sq[52] = { t: "p", c: "w", id: "wp5" };
	flow.startCards(answer({ view: v, legal: promos }));
	tablePick({ kind: "desk" });
	assert.equal(game.currPromotion, undefined);
	tablePick({ kind: "square", square: "e7", touch: true });
	tablePick({ kind: "square", square: "e8", touch: true });
	assert.equal(game.currPromotion, true);
	tablePick({ kind: "desk" });
	assert.equal(game.currPromotion, false);
});

/* ---- a throw while showing, a saved play re-read, 401 & 400 answers, an older game with no board ---- */

test("after a throw showing an answer the board is drawn once more from the answer's view (the turn may be the player's again)", async () => {
	flow.startCards(answer({ view: view("w") }));
	const before = chess.loads.length;
	chess.throwOnce = true;
	api.actionAnswers = [answer({ view: view("w") })]; // THE TURN COMES BACK: NO LATER ANSWER WOULD REDRAW IT
	await flow.act({ type: "move", from: "e2", to: "e4" });
	await settle();
	assert.equal(chess.loads.length, before + 1);
	let n = 0;
	api.cardGuyAnswers = [() => { n++; chess.throwOnce = true; return answer({ view: view("w") }); }];
	cards.cardGuyDue = true;
	const loads = chess.loads.length;
	await flow.playCardGuy();
	assert.equal(chess.loads.length, loads + 1);
	assert.ok(log.some((l) => l[0] === "status" && l[1] === "ai" && /Reload the page if the board looks wrong/.test(l[2])));
});

test("a lost answer whose re-read shows the play was saved isn't called a failure; one that shows nothing changed is", async () => {
	flow.startCards(answer({ view: view("w") }));
	api.actionAnswers = [undefined];
	api.getAnswers = [answer({ view: view("b") })]; // THE GAME MOVED ON: THE PLAY LANDED
	await flow.act({ type: "move", from: "e2", to: "e4" });
	await settle();
	assert.ok(!statuses().includes("That didn't go through. Try again."));
	api.getAnswers = [answer({ view: view("b") })]; // THE SAME AGAIN: NOTHING LANDED
	await flow.act({ type: "move", from: "e7", to: "e5" });
	await settle();
	assert.ok(statuses().includes("That didn't go through. Try again."));
});

test("a 401 that is still a 401, & /card-guy's 400, stop the loop too; act stops on the 401 but a 400 there is not final", async () => {
	for (const status of [401, 400]) {
		api.calls.cardGuy = 0; log.length = 0;
		api.cardGuyAnswers = [{ status, message: "no" }];
		flow.startCards(answer({ card_guy_due: true }));
		await settle(); await settle();
		assert.equal(api.calls.cardGuy, 1, "asked once on " + status);
		assert.ok(statuses().includes(NOT_LOADED));
		cards.cardGuyDue = false;
	}
	flow.startCards(answer({ view: view("w") }));
	log.length = 0; api.calls.get = 0;
	api.actionAnswers = [{ status: 401, message: "no" }];
	assert.deepEqual(await flow.act({ type: "move", from: "e2", to: "e4" }), []);
	assert.equal(api.calls.get, 0);
	assert.ok(statuses().includes(NOT_LOADED));
	api.actionAnswers = [{ status: 400, message: "bad" }];
	api.getAnswers = [answer({ view: view("w") })];
	await flow.act({ type: "move", from: "e2", to: "e4" });
	assert.equal(api.calls.get, 1); // NOT FINAL: THE GAME IS READ AGAIN
});

test("a finished older-version game with no stored board (fen null) still opens with its result, no throw", async () => {
	const result = { winner: null, reason: "forfeit" };
	assert.equal(flow.startCards({ status: 200, game_id: "g1", older: true, you: "w", fen: null, result, message: "This game is from an older version" }), true);
	await settle();
	assert.deepEqual(chess.loads, []);
	assert.deepEqual(log.filter((l) => l[0] === "gameOver"), [["gameOver", result]]);
});

test("the harness compiles every exported declaration, an export let reads live, and an export it can't compile names its file", () => {
	const all = "export let a = 1, b;\nexport class C {}\nexport async function d() {}\n\texport const e = { x: 1, y: 2 }, f = 3;\nexport function* g() {}\nexport var h;";
	assert.deepEqual(dropExports("a.js", all).names, ["a", "b", "C", "d", "e", "f", "g", "h"]);
	assert.equal(dropExports("a.js", all).text, `"use strict"; ${all.replaceAll("export", "")}`);
	assert.equal(dropExports("a.js", "export\n/* a\nnote */ const a = 1;\nexport\nfunction b() {}").text.split("\n").length, 5); // THE FILE'S LINES, EVEN AFTER A BARE export
	assert.throws(() => dropExports(path.join(G, "cards/cards.drag.js"), "const a = 1;\nexport const = 2;"), { name: "SyntaxError", message: /^cards\.drag\.js: .*\(2:13\)/ }); // A FILE THAT DOESN'T PARSE IS NAMED
	assert.deepEqual(dropExports("a.js", "const said = `\nexport let no = 1;`; /*\nexport let nor = 2;\n*/").names, []); // TEXT, NOT AN EXPORT
	const sub = compileSubFile(path.join(G, "cards/made.up.js"), "export let n = 1, m = 5;\nexport function bump() { n++; m++; }\nexport class Box {}");
	sub.bump();
	assert.deepEqual([sub.n, sub.m, typeof sub.Box], [2, 6, "function"]);
	for (const code of ["const a = 1;\nexport { a };", "const a = 1;\nexport{ a };", "const a = 1;\nexport default a;", "export default function a() {}", "export * from \"./b.js\";", "const b = {};\nexport const { a } = b;"]) {
		assert.throws(() => dropExports(path.join(G, "cards/cards.state.js"), code), /^Error: cards\.state\.js has an export this harness can't compile/, code);
	}
	assert.throws(() => compileSubFile(path.join(G, "cards/made.up.js"), "missing = 1;"), { name: "ReferenceError", message: /missing/ }); // COMPILED STRICT, AS AN ES MODULE RUNS
});
