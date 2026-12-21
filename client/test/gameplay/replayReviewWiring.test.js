/*
 *  replayReviewWiring.test.js  --  chess frontend tests
 *	How a replay wires its Review button (gameplay/replay/index.js startReview, run from the source on stubs): which games show it,
 *	what the review is handed (the request, the bar, the arrow, the line under the graph), 3D vs 2D, the page leaving & ?review=1
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, runFunctions } = require("../helpers/source.js");

const VIEWS = { TWO_D: "2d", THREE_D: "3d" };
const POSITIONS = [{ fen: "start" }, { fen: "after e4", move: { san: "e4" } }, { fen: "after e5", move: { san: "e5" } }];

/** startReview on stubs: reviewable & search are the page's, view the board on; out holds what it did */
function replay({ reviewable = true, search = "", view = VIEWS.TWO_D, answer = "asked" } = {}) {
	const out = { said: [], options: null, started: 0, assigned: [], gets: [], evalOn: 0, evals: [], onWindow: {}, reviewScores: [] };
	const els = {};
	const el = (id) => (els[id] ??= { id, hidden: true, handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; } });
	const game = { GAME_URL: "/api/chess", GAME_ID: "g1" };
	const review = { start: () => out.started++, stop: () => { } };
	const { startReview } = runFunctions(readSrc("js/gameplay/replay/index.js"), ["startReview"], {
		window: { location: { search, pathname: "/replay/g1", assign: (url) => out.assigned.push(url) }, addEventListener: (type, fn) => { out.onWindow[type] = fn; } },
		document: { getElementById: el },
		replayPeek: { reviewable },
		showStatus: (area, text) => out.said.push([area, text]),
		t: (text) => text,
		createReview: (options) => { out.options = options; return review; },
		getReview: (url, id) => { out.gets.push([url, id]); return answer; },
		game,
		setMoveLabels() { },
		useLocalEval: () => out.evalOn++,
		showLocalEval: (chance) => out.evals.push(chance),
		useReviewScores: (chances) => out.reviewScores.push(chances),
		go() { }, onStep() { }, at() { }, applyPeek() { },
		positions: POSITIONS,
		currentView: () => view,
		VIEWS,
	});
	startReview();
	return { out, els, game, review, click: () => els.replayReview.handlers.click() };
}

test("a game that can't be reviewed says so on ?review=1 & builds no review", () => {
	const { out, els } = replay({ reviewable: false, search: "?review=1" });
	assert.deepEqual(out.said, [["replay", "This game can't be reviewed"]]);
	assert.equal(out.options, null);
	assert.notEqual(els.reviewBox?.hidden, false, "the box stays hidden");
});

test("a game that can't be reviewed, opened without ?review=1, says nothing & builds nothing", () => {
	const { out, els } = replay({ reviewable: false });
	assert.deepEqual(out.said, []);
	assert.equal(out.options, null);
	assert.equal(els.reviewBox, undefined);
});

test("a reviewable game shows the review box & doesn't start until asked", () => {
	const { out, els } = replay();
	assert.equal(els.reviewBox.hidden, false);
	assert.equal(out.started, 0);
	assert.equal(out.options.elements.button, els.replayReview);
});

test("the review asks the server for this game's review", async () => {
	const { out } = replay();
	assert.equal(await out.options.post(), "asked");
	assert.deepEqual(out.gets, [["/api/chess", "g1"]]);
	assert.deepEqual(out.reviewScores, [], "asking alone leaves the monitor's graph alone");
});

test("a review going on the page hands its win chances to the monitor's graph", () => {
	const { out } = replay();
	out.options.onShow({ positions: [{ winChance: 50 }, { winChance: 61.4 }, { winChance: 100 }] });
	assert.deepEqual(out.reviewScores, [[50, 61.4, 100]]);
});

test("the bar switches to the review's numbers once & shows each chance rounded", () => {
	const { out } = replay();
	out.options.showEval(61.4);
	out.options.showEval(38.6);
	assert.equal(out.evalOn, 1, "useLocalEval only on the first number");
	assert.deepEqual(out.evals, [61, 39]);
});

test("the engine's arrow is put on the game & the board redrawn", () => {
	const { out, game } = replay();
	const arrow = { from: "e2", to: "e4" };
	out.options.setArrow(arrow);
	assert.equal(game.engineArrow, arrow);
	assert.equal(game.refresh, true);
});

test("the line under the graph gets a ply's move & the position before it, nothing at the start", () => {
	const { out } = replay();
	assert.deepEqual(out.options.playedAt(1), { san: "e4", fenBefore: "start" });
	assert.deepEqual(out.options.playedAt(2), { san: "e5", fenBefore: "after e4" });
	assert.equal(out.options.playedAt(0), null);
	assert.equal(out.options.playedAt(3), null, "past the last move");
});

test("Review in 3D starts the review on the page, no reload", () => {
	const { out, click } = replay({ view: VIEWS.THREE_D });
	click();
	assert.deepEqual(out.assigned, []);
	assert.equal(out.started, 1);
});

test("Review in 2D starts the review on the page", () => {
	const { out, click } = replay();
	click();
	assert.deepEqual(out.assigned, []);
	assert.equal(out.started, 1);
});

test("leaving the page stops the review", () => {
	const { out, review } = replay();
	assert.equal(out.onWindow.pagehide, review.stop);
});

test("?review=1 starts a reviewable game's review at once", () => {
	const { out } = replay({ search: "?review=1" });
	assert.equal(out.started, 1);
	assert.deepEqual(out.said, []);
});
