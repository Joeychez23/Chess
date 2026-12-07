/*
 *  gauntletRoute.test.js  --  chess server tests
 *	Gauntlets (/api/chess/gauntlet, /api/chess/gauntlets): the server checks each move & tells the data service each box's result
 *  The data service calls are faked here, so nothing reaches it
 *
 */

require("../helpers/env.js");
const { test, describe, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const dataClient = require("../../dataClient.js");
const { publicPuzzle } = require("../../utils/puzzle.js");
const gauntlet = require("../../controllers/chess/chess.gauntlet.js");

const PUZZLE = { id: "00sHx", fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17", moves: ["e8d7", "a2e6", "d7d8", "f7f8"], rating: 1760, rd: 80, themes: ["mateIn2"], url: "https://lichess.org/x" };
const ALICE = { user_id: "auth0|alice" };
const OPEN = { status: 200, gauntlet: { id: "0a1b2c3d", min: 1600, max: 1800, theme: null, length: 5, index: 0, boxes: [], decided: false, startedAt: 1 }, puzzle: PUZZLE };
const DECIDED = { ...OPEN, gauntlet: { ...OPEN.gauntlet, boxes: ["missed"], decided: true } };
const SOLVED = { ...OPEN.gauntlet, boxes: ["solved"], decided: true };
const CARD = { id: "1765000000000-0a1b2c3d", min: 1600, max: 1800, theme: null, length: 5, boxes: ["solved", "missed", "forfeited", "forfeited", "forfeited"], accuracy: 20, completedAt: 1765000000000, saved: false };
const { id: _id, ...SHOWN } = publicPuzzle(PUZZLE); // THE GAUNTLET NEVER SENDS THE PUZZLE ID
const HIDDEN = { ...SHOWN, url: null };

const NAMES = ["startGauntlet", "openGauntlet", "decideGauntletBox", "nextGauntletBox", "forfeitGauntlet", "listGauntlets", "changeGauntlet", "unfeatureGauntlet"];
const real = Object.fromEntries(NAMES.map((name) => [name, dataClient[name]]));
let calls; // [name, ...args] FOR EACH FAKED CALL
let answers; // WHAT EACH FAKE RESOLVES (A FUNCTION IS CALLED, SO IT CAN THROW)

beforeEach(() => {
	calls = [];
	answers = {
		startGauntlet: OPEN,
		openGauntlet: OPEN,
		decideGauntletBox: { status: 200, gauntlet: { ...OPEN.gauntlet, boxes: ["missed"], decided: true } },
		nextGauntletBox: { status: 200, gauntlet: { ...OPEN.gauntlet, index: 1, boxes: ["missed"], decided: false }, puzzle: PUZZLE },
		forfeitGauntlet: { status: 200, card: CARD },
		listGauntlets: { status: 200, cards: [CARD], featured: null },
		changeGauntlet: { status: 200, card: { ...CARD, saved: true }, featured: null },
		unfeatureGauntlet: { status: 200, featured: null },
	};
	for (const name of NAMES) {
		dataClient[name] = async (...args) => {
			calls.push([name, ...args]);
			if (typeof answers[name] == "function") { return answers[name](); }
			return answers[name];
		};
	}
});
afterEach(() => { Object.assign(dataClient, real); });

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description Calls a handler with a fake request & response
 * @param  {[function]} handler
 * @param  {[object]} req [{ query, params, body, user }]
 * @return {[object]} result [{ status, body }]
 */
async function ask(handler, req = {}) {
	const result = { status: 200, body: undefined };
	const res = {
		status(code) { result.status = code; return res; },
		json(body) { result.body = body; return res; },
	};
	await handler({ query: {}, params: {}, user: ALICE, ...req }, res);
	return result;
}

const move = (body) => ask(gauntlet.moveGauntlet, { body });
const named = (name) => calls.filter((call) => call[0] == name);

/* ---------------------------------------------------------------- */
// Tests
/* ---------------------------------------------------------------- */

describe("POST /api/chess/gauntlet", () => {
	test("a start answers the first puzzle without its solution", async () => {
		const { status, body } = await ask(gauntlet.startGauntlet, { body: { min: 1600, max: 1800, theme: "", length: 5 } });
		assert.equal(status, 200);
		assert.deepEqual(calls, [["startGauntlet", { min: 1600, max: 1800, theme: undefined, length: 5 }]]);
		assert.deepEqual(body.puzzle, HIDDEN);
		assert.deepEqual(body.gauntlet, OPEN.gauntlet);
		assert.equal(body.solution, undefined);
		assert.ok(!JSON.stringify(body).includes("a2e6"));
	});

	test("bad settings never reach the data service", async () => {
		const good = { min: 1600, max: 1800, theme: "fork", length: 5 };
		for (const bad of [{ ...good, length: "5" }, { ...good, length: 7 }, { ...good, min: 1500, max: 1700 }, { ...good, max: 2000 }, { ...good, theme: ["fork"] }, { ...good, theme: 3 }, null, []]) {
			const { status, body } = await ask(gauntlet.startGauntlet, { body: bad });
			assert.equal(status, 400, JSON.stringify(bad));
			assert.deepEqual(body, { status: 400, message: "Invalid gauntlet" });
		}
		assert.deepEqual(calls, []);
	});

	test("the data service's refusals pass through", async () => {
		const settings = { min: 1600, max: 1800, length: 5 };
		for (const refusal of [{ status: 409, message: "A gauntlet is already open" }, { status: 404, message: "Not enough new puzzles for this range and theme. Try another." }]) {
			answers.startGauntlet = refusal;
			const { status, body } = await ask(gauntlet.startGauntlet, { body: settings });
			assert.equal(status, refusal.status);
			assert.deepEqual(body, refusal);
		}
	});
});

describe("GET /api/chess/gauntlet", () => {
	test("a reload on an undecided box hides the answer", async () => {
		const { status, body } = await ask(gauntlet.getGauntlet);
		assert.equal(status, 200);
		assert.deepEqual(body, { status: 200, gauntlet: OPEN.gauntlet, puzzle: HIDDEN });
		assert.ok(!JSON.stringify(body).includes("a2e6"));
	});

	test("a reload on a decided box brings the solution", async () => {
		answers.openGauntlet = DECIDED;
		const { body } = await ask(gauntlet.getGauntlet);
		assert.deepEqual(body.solution, PUZZLE.moves);
		assert.equal(body.puzzle.url, PUZZLE.url);
		assert.deepEqual(body.gauntlet, DECIDED.gauntlet);
	});

	test("no open gauntlet passes through", async () => {
		answers.openGauntlet = { status: 404, message: "No open gauntlet" };
		const { status, body } = await ask(gauntlet.getGauntlet);
		assert.equal(status, 404);
		assert.deepEqual(body, { status: 404, message: "No open gauntlet" });
	});
});

describe("POST /api/chess/gauntlet/move", () => {
	test("a wrong move marks the box missed", async () => {
		const { status, body } = await move({ ply: 1, from: "a2", to: "b1" });
		assert.equal(status, 200);
		assert.deepEqual(named("decideGauntletBox"), [["decideGauntletBox", 0, "missed"]]);
		assert.deepEqual(body, { status: 200, correct: false, box: "missed", solution: PUZZLE.moves, url: PUZZLE.url, gauntlet: answers.decideGauntletBox.gauntlet });
	});

	test("a right move that isn't the last decides nothing", async () => {
		const { body } = await move({ ply: 1, from: "a2", to: "e6" });
		assert.deepEqual(body, { status: 200, correct: true, reply: "d7d8", done: false });
		assert.deepEqual(named("decideGauntletBox"), []);
	});

	test("the last right move marks it solved", async () => {
		answers.decideGauntletBox = { status: 200, gauntlet: SOLVED };
		const { body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.deepEqual(named("decideGauntletBox"), [["decideGauntletBox", 0, "solved"]]);
		assert.deepEqual(body, { status: 200, correct: true, reply: null, done: true, box: "solved", solution: PUZZLE.moves, url: PUZZLE.url, gauntlet: SOLVED });
	});

	test("a move on a decided box changes nothing", async () => {
		answers.openGauntlet = DECIDED;
		const { status, body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.equal(status, 409);
		assert.deepEqual(body, { status: 409, message: "Box decided" });
		assert.deepEqual(named("decideGauntletBox"), []);
	});

	test("a bad move body is 400 and reaches nothing", async () => {
		for (const bad of [null, { ply: 2, from: "a2", to: "a3" }, { ply: 1, from: "z9", to: "a3" }, { ply: 1, from: "a2", to: "a3", promotion: "k" }]) {
			const { status, body } = await move(bad);
			assert.equal(status, 400, JSON.stringify(bad));
			assert.deepEqual(body, { status: 400, message: "Invalid move" });
		}
		assert.deepEqual(calls, []);
	});

	test("losing the race reports what was saved", async () => {
		answers.decideGauntletBox = { status: 409, message: "Box decided" };
		const { status, body } = await move({ ply: 3, from: "f7", to: "f8" });
		assert.equal(status, 409);
		assert.deepEqual(body, { status: 409, message: "Box decided" });
	});

	test("a result that couldn't be saved is a 503", async () => {
		answers.decideGauntletBox = () => { throw new Error("Data service down"); };
		const { status, body } = await move({ ply: 1, from: "a2", to: "b1" });
		assert.equal(status, 503);
		assert.deepEqual(body, { status: 503, message: "Try again in a moment" });
		assert.ok(!JSON.stringify(body).includes("a2e6"));
	});
});

describe("an open gauntlet whose puzzle is gone, or a session that ran out", () => {
	test("move and show answer 404 and mark nothing when the reserved puzzle is gone", async () => {
		answers.openGauntlet = { ...OPEN, puzzle: null };
		const moved = await move({ ply: 1, from: "a2", to: "b1" });
		assert.deepEqual([moved.status, moved.body], [404, { status: 404, message: "Puzzle not found" }]);
		const shown = await ask(gauntlet.showGauntlet);
		assert.deepEqual([shown.status, shown.body], [404, { status: 404, message: "Puzzle not found" }]);
		assert.deepEqual(named("decideGauntletBox"), []);
	});

	test("a session that ran out while saving the box is passed on, not a 503", async () => {
		answers.decideGauntletBox = () => { const err = new Error("ran out"); err.name = "SessionExpired"; throw err; };
		await assert.rejects(move({ ply: 1, from: "a2", to: "b1" }), { name: "SessionExpired" });
	});
});

describe("POST /api/chess/gauntlet/show, next, forfeit", () => {
	test("show marks an undecided box missed and answers the solution", async () => {
		const { status, body } = await ask(gauntlet.showGauntlet);
		assert.equal(status, 200);
		assert.deepEqual(named("decideGauntletBox"), [["decideGauntletBox", 0, "missed"]]);
		assert.deepEqual(body, { status: 200, solution: PUZZLE.moves, url: PUZZLE.url, box: "missed", gauntlet: answers.decideGauntletBox.gauntlet });
	});

	test("show on a decided box only answers the solution", async () => {
		answers.openGauntlet = { ...OPEN, gauntlet: SOLVED };
		const { body } = await ask(gauntlet.showGauntlet);
		assert.deepEqual(named("decideGauntletBox"), []);
		assert.deepEqual(body, { status: 200, solution: PUZZLE.moves, url: PUZZLE.url, box: "solved", gauntlet: SOLVED });
	});

	test("next and forfeit pass the data service's answer through, puzzles made public", async () => {
		const next = await ask(gauntlet.nextGauntlet);
		assert.deepEqual(next.body, { status: 200, gauntlet: answers.nextGauntletBox.gauntlet, puzzle: HIDDEN });
		answers.nextGauntletBox = { status: 200, card: CARD };
		const last = await ask(gauntlet.nextGauntlet);
		assert.deepEqual(last.body, { status: 200, card: CARD });
		const forfeit = await ask(gauntlet.forfeitGauntlet);
		assert.deepEqual(forfeit.body, { status: 200, card: CARD });
		answers.nextGauntletBox = { status: 409, message: "Box not decided" };
		const early = await ask(gauntlet.nextGauntlet);
		assert.equal(early.status, 409);
		assert.deepEqual(early.body, { status: 409, message: "Box not decided" });
	});
});

describe("/api/chess/gauntlets", () => {
	test("the list and unfeature pass through", async () => {
		assert.deepEqual((await ask(gauntlet.listGauntlets)).body, { status: 200, cards: [CARD], featured: null });
		assert.deepEqual((await ask(gauntlet.unfeatureGauntlet)).body, { status: 200, featured: null });
		assert.deepEqual(calls, [["listGauntlets"], ["unfeatureGauntlet"]]);
	});

	test("card ids are checked", async () => {
		const save = gauntlet.changeGauntlet("save");
		for (const id of ["../x", "1765000000000-0A1B2C3D", "176500000000-0a1b2c3d", undefined]) {
			const { status, body } = await ask(save, { params: { id } });
			assert.equal(status, 400, String(id));
			assert.deepEqual(body, { status: 400, message: "Invalid gauntlet" });
		}
		assert.deepEqual(calls, []);
		const { body } = await ask(save, { params: { id: CARD.id } });
		assert.deepEqual(calls, [["changeGauntlet", CARD.id, "save"]]);
		assert.deepEqual(body, answers.changeGauntlet);
		answers.changeGauntlet = { status: 404, message: "Gauntlet not found" };
		const gone = await ask(gauntlet.changeGauntlet("feature"), { params: { id: CARD.id } });
		assert.equal(gone.status, 404);
	});
});
