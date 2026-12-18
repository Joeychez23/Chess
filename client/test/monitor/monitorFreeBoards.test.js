/*
 *  monitorFreeBoards.test.js  --  chess frontend tests
 *	The monitor on a free board (/puzzles & /analysis, data.page "puzzle" or "analysis"): the drawable text of the panels, the Log's lines,
 *	the console's resign & init, the admin window's override & the menu's forfeit. A data without page is a game's, as before.
 *	Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");
const { drawnText } = require("../../src/js/gameplay/monitor/data.js");
const { eventsFrom } = require("../../src/js/gameplay/three/monitor/events.js");
const { run } = require("../../src/js/gameplay/three/monitor/commands.js");
const admin = require("../../src/js/gameplay/three/monitor/screens/admin.js");

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const ALL = ["hint", "takeback", "draw", "restart", "pgn"].map((id) => ({ id, label: id, shown: true, enabled: true }));

// A friend game, the player is White, nothing played yet; over: the fields that differ
function data(over = {}) {
	return {
		gameId: null, who: "GUEST", signedIn: false, ai: false, over: false, yourTurn: true, playerColor: "w", offline: false, fen: START, check: false,
		moves: [], offers: { draw: null, takeback: null }, actions: ALL, ...over,
	};
}

const line = (text, tone = "ink", mail = null) => ({ text, tone, mail });

describe("drawnText", () => {
	test("letters the monitor's font can't draw become a space and runs of spaces close up", () => {
		assert.equal(drawnText("Magnus · 2850 Elo"), "Magnus 2850 Elo");
		assert.equal(drawnText("a  ·  b\t\nc"), "a b c");
	});
	test("the ellipsis becomes three stops and accents the font lacks are dropped", () => {
		assert.equal(drawnText("Loading…"), "Loading...");
		assert.equal(drawnText("Noël"), "Noel");
		assert.equal(drawnText("Ça à è"), "Ca a e");
	});
	test("the Spanish letters the font draws stay as they are", () => {
		assert.equal(drawnText("Lección"), "Lección");
		assert.equal(drawnText("Año ¿Siguiente? ¡Última!"), "Año ¿Siguiente? ¡Última!");
		assert.equal(drawnText("á é í ó ú ü ñ Á É Í Ó Ú Ü Ñ"), "á é í ó ú ü ñ Á É Í Ó Ú Ü Ñ");
		assert.equal(drawnText("Año".normalize("NFD")), "Año", "a decomposed ñ is put back together");
	});
	test("the ends are trimmed and a missing text is empty", () => {
		assert.equal(drawnText("  Depth 14 "), "Depth 14");
		assert.equal(drawnText(null), "");
		assert.equal(drawnText(undefined), "");
	});
	test("a dash becomes a hyphen and an ampersand a plus, so ranges and themes still read", () => {
		assert.equal(drawnText("1200–1400"), "1200-1400");
		assert.equal(drawnText("Mate & more"), "Mate + more");
	});
	test("a number is drawn as its digits", () => {
		assert.equal(drawnText(20), "20");
	});
});

describe("the Log on a free board", () => {
	test("analysis: each side's move is tagged by its colour, a capture mails no Asset lost", () => {
		const prev = data({ page: "analysis", moves: [{ number: 1, white: "e4" }] });
		const next = data({ page: "analysis", playerColor: "w", moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "exd5" }] });
		assert.deepEqual(eventsFrom(prev, next), [line("[Black] d5"), line("[White] exd5")]);
	});
	test("a puzzle's moves are tagged by colour too, never REMOTE or UNIT", () => {
		const prev = data({ page: "puzzle", playerColor: "b", moves: [{ number: 1, white: "e4" }] });
		const next = data({ page: "puzzle", playerColor: "b", moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "exd5" }] });
		assert.deepEqual(eventsFrom(prev, next), [line("[Black] d5"), line("[White] exd5")]);
	});
	test("a new puzzle (the move list starts over) logs one line", () => {
		const prev = data({ page: "puzzle", moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "exd5" }] });
		assert.deepEqual(eventsFrom(prev, data({ page: "puzzle", moves: [] })), [line("Puzzle loaded.")]);
		assert.deepEqual(eventsFrom(prev, data({ page: "puzzle", moves: [{ number: 1, white: "Nf3" }] })), [line("Puzzle loaded.")], "the next puzzle's first move already in");
	});
	test("a step back or a cut line on a free board is no reversal, and a check there mails nothing", () => {
		const prev = data({ page: "analysis", moves: [{ number: 1, white: "e4", black: "d5" }] });
		assert.deepEqual(eventsFrom(prev, data({ page: "analysis", moves: [{ number: 1, white: "e4" }] })), []);
		const checked = data({ page: "analysis", check: true, fen: "other", moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "Bb5+" }] });
		assert.deepEqual(eventsFrom(prev, checked), [line("[White] Bb5+"), line("Notice: check.", "hot")]);
	});
	test("a puzzle's first move after the reset is a move, not another new puzzle", () => {
		assert.deepEqual(eventsFrom(data({ page: "puzzle", moves: [] }), data({ page: "puzzle", moves: [{ number: 1, white: "e4" }] })), [line("[White] e4")]);
	});
	test("a game (no page, or page game) still tags REMOTE and mails Asset lost", () => {
		for (const page of [undefined, "game"]) {
			const prev = data({ page, moves: [{ number: 1, white: "e4" }] });
			const next = data({ page, moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "exd5" }] });
			assert.deepEqual(eventsFrom(prev, next), [line("[REMOTE] d5"), line("[GUEST] exd5")]);
			const taken = data({ page, moves: [{ number: 1, white: "e4", black: "d5" }, { number: 2, white: "exd5", black: "Qxd5" }] });
			assert.deepEqual(eventsFrom(next, taken), [line("[REMOTE] Qxd5"), line("Asset lost.", "ink", "lost")]);
		}
	});
	test("a game's moves list starting over is still a takeback, not a puzzle", () => {
		const prev = data({ moves: [{ number: 1, white: "e4" }] });
		assert.deepEqual(eventsFrom(prev, data({ moves: [] })), [line("Reversal granted. Noted.")]);
	});
});

describe("the console on a free board", () => {
	for (const page of ["puzzle", "analysis"]) {
		test(`${page}: resign says it isn't available and forfeits nothing, even typed twice`, () => {
			const calls = [];
			const handlers = { forfeit: () => calls.push("forfeit") };
			const term = {};
			assert.deepEqual(run("resign", { data: data({ page }), handlers, term }), [["Not available.", "dim"]]);
			assert.deepEqual(run("resign", { data: data({ page }), handlers, term }), [["Not available.", "dim"]]);
			assert.deepEqual(calls, []);
		});
		test(`${page}: init says it isn't available and restarts nothing`, () => {
			const calls = [];
			assert.deepEqual(run("init", { data: data({ page, over: true }), handlers: { restart: () => calls.push("restart") } }), [["Not available.", "dim"]]);
			assert.deepEqual(run("init", { data: data({ page }) }), [["Not available.", "dim"]]);
			assert.deepEqual(calls, []);
		});
	}
	test("a game's resign still asks, then forfeits", () => {
		const calls = [];
		const handlers = { forfeit: () => calls.push("forfeit") };
		const term = {};
		assert.deepEqual(run("resign", { data: data({ page: "game" }), handlers, term }), [["End the session? Type resign again to confirm.", "hot"]]);
		assert.deepEqual(run("resign", { data: data({ page: "game" }), handlers, term }), []);
		assert.deepEqual(calls, ["forfeit"]);
		assert.deepEqual(run("init", { data: data() }), [["Session open. Type resign first.", "dim"]]);
	});
});

describe("the console's turn on a free board", () => {
	const BLACK = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
	for (const page of ["puzzle", "analysis"]) {
		test(`${page}: status and move name the side to move by colour, never a remote side`, () => {
			const d = data({ page, yourTurn: false, fen: BLACK, moves: [{ number: 1, white: "e4" }] });
			assert.equal(run("status", { data: d })[0][0], "Move 1. Awaiting [Black].");
			assert.deepEqual(run("move e7e5", { data: d }), [["Awaiting [Black].", "dim"]]);
			assert.equal(run("status", { data: data({ page }) })[0][0], "Move 1. Awaiting [White].");
		});
	}
	test("a game still names the remote side", () => {
		const d = data({ yourTurn: false, fen: BLACK, moves: [{ number: 1, white: "e4" }] });
		assert.equal(run("status", { data: d })[0][0], "Move 1. Awaiting [REMOTE].");
		assert.deepEqual(run("move e7e5", { data: d }), [["Awaiting [REMOTE].", "dim"]]);
	});
});

describe("the admin window on a free board", () => {
	const v = (over) => ({ ...data(over), box: { w: 300, h: 100 } });
	for (const page of ["puzzle", "analysis"]) {
		test(`${page}: the override is off and a press forfeits nothing`, () => {
			assert.deepEqual(admin.override(v({ page })), { line: "Not available.", enabled: false, asking: false });
			assert.equal(admin.buttons(v({ page }))[1].enabled, false);
			const calls = [];
			const handlers = { forfeit: () => calls.push("forfeit"), ui: (patch) => calls.push(patch), takeback() {} };
			admin.press("override", handlers, v({ page, ui: { confirm: true } }));
			assert.deepEqual(calls, []);
		});
	}
	test("a game's override is on as before", () => {
		assert.deepEqual(admin.override(v({})), { line: "End session", enabled: true, asking: false });
		assert.deepEqual(admin.override(v({ page: "game" })), { line: "End session", enabled: true, asking: false });
	});
});

describe("the menu's forfeit on a free board", () => {
	function forfeitRig(game) {
		const calls = [];
		const scope = {
			game, optRestartBtn: {}, isBusy: () => false, moveInFlight: () => false, showStatus: (slot, text) => calls.push(["status", text]), MESSAGE_TIME: 1,
			cancelAiTurn() {}, setFill: () => calls.push("fill"), stopFill() {}, forfeitGame: async () => { calls.push("ask"); return { state: "CLOSED" }; },
			showGameOver: () => calls.push("gameOver"), chessInst: { turn: () => "w" }, giveAiTurn() {}, console: { log() {} }, t: (text) => text,
		};
		return { calls, ...runFunctions(readSrc("js/gameplay/menu/endGame.js"), ["forfeit"], scope) };
	}
	test("a free board's forfeit asks the server nothing", async () => {
		const { calls, forfeit } = forfeitRig({ freeBoard: true, puzzle: true, GAME_ID: null });
		await forfeit();
		assert.deepEqual(calls, []);
	});
	test("a game's forfeit still asks the server", async () => {
		const { calls, forfeit } = forfeitRig({ GAME_ID: "g1" });
		await forfeit();
		assert.deepEqual(calls, ["fill", "ask", "gameOver"]);
	});
});
