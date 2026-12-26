// THE REVIEW ON THE REPLAY PAGE: ASKS THE SERVER, POLLS WHILE IT IS MADE, THEN DRAWS THE LABELS, GRAPH, SUMMARY, EVAL & ARROW.
// EVERYTHING IS INJECTED, SO IT RUNS ON PLAIN-OBJECT ELEMENTS, A FAKE post & FAKE TIMERS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { createReview, POLL_MS, MAX_MISSES, GRAPH_WIDTH, GRAPH_HEIGHT } = require("../../src/js/gameplay/review/index.js");

const { t } = makeI18n({ lang: "en", words: {} });
const flush = () => new Promise((resolve) => setImmediate(resolve));

const REVIEW = {
	version: 1,
	positions: [
		{ eval: 20, mate: null, winChance: 50, best: "e2e4" },
		{ eval: 30, mate: null, winChance: 60, best: "e7e5" },
		{ eval: null, mate: 0, winChance: 100, best: null },
	],
	labels: ["best", "blunder"],
	white: { accuracy: 90, inaccuracy: 0, mistake: 0, blunder: 0 },
	black: { accuracy: 40, inaccuracy: 0, mistake: 0, blunder: 1 },
};

function setup(answers, { ply = 0, ...options } = {}) { // options: MORE OF createReview'S OWN (onPeek, onIdle)
	const el = () => ({
		hidden: false, disabled: false, textContent: "", attrs: {}, listeners: {}, children: [],
		setAttribute(name, value) { this.attrs[name] = String(value); },
		addEventListener(type, fn) { this.listeners[type] = fn; },
		replaceChildren(...children) { this.children = children; },
		append(...children) { this.children.push(...children); },
		getBoundingClientRect: () => ({ left: 10, width: 600 }),
	});
	const elements = { button: el(), status: el(), panel: Object.assign(el(), { hidden: true }), graph: el(), graphLine: el(), graphCursor: el(), graphDots: el(), note: el(), summary: el() };
	const seen = { posts: 0, labels: [], evals: [], arrows: [], plies: [], timers: [], cleared: [], step: null };
	const post = () => { seen.posts++; const next = answers.shift(); return typeof next === "function" ? next() : Promise.resolve(next); };
	const review = createReview({
		gameId: "7", post, elements, t,
		setMoveLabels: (labels) => seen.labels.push(labels),
		showEval: (chance) => seen.evals.push(chance),
		setArrow: (arrow) => seen.arrows.push(arrow),
		goToPly: (i) => seen.plies.push(i),
		onStep: (fn) => { seen.step = fn; },
		currentPly: () => ply,
		createElement: (tag) => el(),
		createSvg: (tag) => Object.assign(el(), { tag }),
		playedAt: (i) => (i === 2 ? { san: "Qh4", fenBefore: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1" } : null),
		setTimer: (fn, ms) => { seen.timers.push({ fn, ms }); return seen.timers.length; },
		clearTimer: (id) => seen.cleared.push(id),
		...options,
	});
	return { review, elements, seen };
}

test("202 shows the progress and polls again after 2 s; 200 shows the review", async () => {
	const { review, elements, seen } = setup([{ status: 202, done: 3, total: 81 }, { status: 200, review: REVIEW }]);
	review.start();
	assert.equal(elements.button.disabled, true);
	await flush();
	assert.equal(elements.status.textContent, "Reviewing… 3 / 81");
	assert.equal(seen.timers.length, 1);
	assert.equal(seen.timers[0].ms, 2000);
	assert.equal(POLL_MS, 2000);
	seen.timers[0].fn();
	await flush();
	assert.equal(seen.posts, 2);
	assert.deepEqual(seen.labels, [REVIEW.labels]);
	assert.equal(elements.panel.hidden, false);
	assert.equal(elements.button.hidden, true);
	assert.equal(elements.status.textContent, "");
	assert.equal(elements.graph.attrs.viewBox, `0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`);
	assert.equal(elements.graphLine.attrs.points, "0,40 150,32 300,0");
	assert.equal(elements.summary.children.length, 4);
	assert.deepEqual(elements.summary.children[0].children.map((c) => c.textContent), ["Accuracy", "90%", "40%"]);
	assert.deepEqual(elements.summary.children[3].children.map((c) => String(c.textContent)), ["Blunders", "0", "1"]);
});

test("each step shows that position's eval and arrow; the last position of a mate has no arrow", async () => {
	const { review, elements, seen } = setup([{ status: 200, review: REVIEW }], { ply: 1 });
	review.start();
	await flush();
	// THE POSITION SHOWN WHEN THE REVIEW ARRIVES IS DRAWN AT ONCE
	assert.deepEqual(seen.evals, [60]);
	assert.deepEqual(seen.arrows, [["e7", "e5"]]);
	assert.equal(elements.graphCursor.attrs.x1, "150");
	assert.equal(elements.graphCursor.attrs.x2, "150");
	assert.equal(elements.graphCursor.attrs.y1, "0");
	assert.equal(elements.graphCursor.attrs.y2, String(GRAPH_HEIGHT));
	seen.step(0);
	assert.equal(seen.evals.at(-1), 50);
	assert.deepEqual(seen.arrows.at(-1), ["e2", "e4"]);
	assert.equal(elements.graphCursor.attrs.x1, "0");
	seen.step(2);
	assert.equal(seen.evals.at(-1), 100);
	assert.equal(seen.arrows.at(-1), null);
	assert.equal(elements.graphCursor.attrs.x1, "300");
});

test("a click on the graph jumps to the nearest ply", async () => {
	const { review, elements, seen } = setup([{ status: 200, review: REVIEW }]);
	review.start();
	await flush();
	elements.graph.listeners.click({ clientX: 10 + 380 }); // 380 / 600 OF 300 = 190 UNITS, NEAREST 150 (PLY 1)
	elements.graph.listeners.click({ clientX: 10 + 590 });
	assert.deepEqual(seen.plies, [1, 2]);
});

test("a 503 that ended the review shows the server's message, enables the button and stops polling", async () => {
	const { review, elements, seen } = setup([{ status: 503, ended: true, message: "The review queue is full. Try again later." }]);
	review.start();
	await flush();
	assert.equal(elements.status.textContent, "The review queue is full. Try again later.");
	assert.equal(elements.button.disabled, false);
	assert.equal(seen.timers.length, 0);
	assert.equal(elements.panel.hidden, true);
	review.start();
	assert.equal(seen.posts, 2); // A FAILED REVIEW CAN BE ASKED FOR AGAIN
});

// A MISS: NO ANSWER, OR ONE THAT SAYS NOTHING ABOUT THE REVIEW ITSELF. THE PAGE KEEPS ASKING, UP TO MAX_MISSES IN A ROW
const RUNNING = { status: 202, done: 3, total: 81 };
const LOST = "Lost contact with the server. Press Review to carry on.";
const MISSES = {
	"no answer": undefined,
	"a rejected post": () => Promise.reject(new Error("offline")),
	"a 503 without ended": { status: 503, message: "No connection" },
	"a 500 whose body has no status": { error: "Something went wrong on our side.", serverError: true }, // server/middleware/serverError.js, MARKED BY validate/index.js request
	"a 429": { status: 429, message: "Too many review requests. Try again in 12 seconds" },
};

/** Starts the review & runs every poll it sets, until it sets no more */
async function runPolls({ review, seen }) {
	review.start();
	await flush();
	for (let i = seen.timers.length - 1; i < seen.timers.length; i++) {
		if (i < 0) { return; }
		seen.timers[i].fn();
		await flush();
	}
}

for (const [name, miss] of Object.entries(MISSES)) {
	test(`${name} between two progress answers keeps the line and polls on`, async () => {
		const { review, elements, seen } = setup([RUNNING, miss, { status: 200, review: REVIEW }]);
		review.start();
		await flush();
		seen.timers[0].fn();
		await flush();
		assert.equal(elements.status.textContent, "Reviewing… 3 / 81");
		assert.equal(elements.button.disabled, true);
		assert.equal(seen.timers.length, 2);
		assert.equal(seen.timers[1].ms, POLL_MS);
		seen.timers[1].fn();
		await flush();
		assert.equal(elements.panel.hidden, false);
	});
}

test("ten misses in a row end the review, and Review starts a new count", async () => {
	const made = setup(Array(20).fill(undefined));
	await runPolls(made);
	assert.equal(MAX_MISSES, 10);
	assert.equal(made.seen.posts, 10);
	assert.equal(made.seen.timers.length, 9);
	assert.equal(made.elements.status.textContent, LOST);
	assert.equal(made.elements.button.disabled, false);
	await runPolls(made);
	assert.equal(made.seen.posts, 20);
});

test("the misses running out show the last answer's message, if it had one", async () => {
	const said = setup([...Array(9).fill(undefined), MISSES["a 429"]]);
	await runPolls(said);
	assert.equal(said.elements.status.textContent, MISSES["a 429"].message);
	const silent = setup([...Array(9).fill(MISSES["a 429"]), MISSES["a rejected post"]]);
	await runPolls(silent);
	assert.equal(silent.elements.status.textContent, LOST);
});

test("a progress answer resets the count of misses", async () => {
	const made = setup([...Array(9).fill(undefined), RUNNING, ...Array(9).fill(undefined), { status: 200, review: REVIEW }]);
	await runPolls(made);
	assert.equal(made.seen.posts, 20);
	assert.equal(made.elements.panel.hidden, false);
});

test("a refusal ends the review at once, with the fallback when it has no message", async () => {
	for (const answer of [{ status: 400 }, { status: 401 }, { status: 403 }, { status: 404 }, { status: 409 }, { status: 503, ended: true, serverError: true }]) {
		const { review, elements, seen } = setup([answer]);
		review.start();
		await flush();
		assert.equal(elements.status.textContent, "The review couldn't be made. Try again later.", String(answer.status));
		assert.equal(elements.button.disabled, false);
		assert.equal(seen.timers.length, 0);
	}
});

test("stop cancels a miss's timer, and ignores a post that rejects after it", async () => {
	const { review, elements, seen } = setup([undefined]);
	review.start();
	await flush();
	review.stop();
	assert.deepEqual(seen.cleared, [1]);
	assert.equal(elements.button.disabled, false);
	let reject;
	const late = setup([() => new Promise((_, no) => { reject = no; })]);
	late.review.start();
	late.review.stop();
	reject(new Error("offline"));
	await flush();
	assert.equal(late.seen.timers.length, 0);
	assert.equal(late.elements.status.textContent, "");
});

test("the lost contact line has its Spanish", () => {
	assert.ok(require("../../src/js/i18n/es/game.json")[LOST]); // SAID THROUGH A CONSTANT, WHICH coverage.test.js DOESN'T SEE
});

test("stop cancels the timer and a late answer changes nothing", async () => {
	let answer;
	const { review, elements, seen } = setup([{ status: 202, done: 1, total: 9 }, () => new Promise((resolve) => { answer = resolve; })]);
	review.start();
	await flush();
	review.stop();
	assert.deepEqual(seen.cleared, [1]);
	// A POST ALREADY IN FLIGHT WHEN stop IS CALLED
	const second = setup([() => new Promise((resolve) => { answer = resolve; })]);
	second.review.start();
	second.review.stop();
	answer({ status: 200, review: REVIEW });
	await flush();
	assert.equal(second.elements.panel.hidden, true);
	assert.deepEqual(second.seen.labels, []);
	assert.equal(seen.posts, 1);
	assert.equal(elements.status.textContent, ""); // stop CLEARS THE PROGRESS & FREES THE BUTTON, THE PAGE CAN ASK AGAIN
	assert.equal(elements.button.disabled, false);
});

test("start twice posts once", async () => {
	const { review, seen } = setup([{ status: 202, done: 0, total: 5 }]);
	review.start();
	review.start();
	await flush();
	review.start();
	assert.equal(seen.posts, 1);
});

test("the graph gets a dot on each inaccuracy, mistake and blunder, at the position the move made", async () => {
	const { review, elements } = setup([{ status: 200, review: REVIEW }]);
	review.start();
	await flush();
	assert.equal(elements.graphDots.children.length, 1); // "best" GETS NO DOT
	const dot = elements.graphDots.children[0];
	assert.equal(dot.tag, "line");
	assert.equal(dot.attrs["data-label"], "blunder");
	assert.equal(dot.attrs.x1, String(GRAPH_WIDTH)); // PLY 2 OF 3 POSITIONS: THE RIGHT EDGE
	assert.equal(dot.attrs.y1, "0"); // WHITE'S WIN CHANCE 100: THE TOP
	assert.equal(dot.attrs.x1, dot.attrs.x2);
});

test("the line under the graph names the move shown, its label, the move that was best and the score", async () => {
	const { review, elements, seen } = setup([{ status: 200, review: REVIEW }]);
	review.start();
	await flush();
	assert.deepEqual(elements.note.children.map((c) => c.textContent), ["", "", "", "+20.00"]); // THE START: ONLY THE SCORE
	seen.step(2);
	const [move, name, best, score] = elements.note.children;
	assert.equal(move.textContent, "Qh4??");
	assert.equal(move.attrs["data-label"], "blunder");
	assert.equal(name.textContent, "Blunder");
	assert.equal(best.textContent, "Best was e5"); // POSITION 1'S e7e5, IN SAN FROM THE POSITION BEFORE THE MOVE
	assert.equal(score.textContent, ""); // MATE 0: THE GAME IS OVER
});

// THE PEEK SHEET'S LINE (onPeek): THE REPLAY PUTS IT IN THE SHEET, act true SHOWS ITS REVIEW BUTTON, kind TELLS IT WHAT TO SAY (replay/peek.js)

function peekSetup(answers, more = {}) {
	const peeks = [];
	let idles = 0;
	const made = setup(answers, { onPeek: (peek) => peeks.push(peek), onIdle: () => { idles++; }, ...more });
	return { ...made, peeks, idles: () => idles };
}

test("each progress line goes to the peek, with no Review button", async () => {
	const { review, seen, peeks } = peekSetup([{ status: 202, waiting: 2, done: 0, total: 9 }, { status: 202, waiting: 0, done: 3, total: 9 }]);
	review.start();
	await flush();
	seen.timers[0].fn();
	await flush();
	assert.deepEqual(peeks, [
		{ kind: "running", title: "Waiting for other reviews…", detail: "", act: false },
		{ kind: "running", title: "Reviewing… 3 / 9", detail: "", act: false },
	]);
});

test("a review queued again after a restart shows its progress as soon as it runs", async () => {
	const { review, seen, peeks } = peekSetup([{ status: 202, waiting: 0, done: 0, total: 9 }, { status: 202, waiting: 1, done: 0, total: 9 }, { status: 202, waiting: 0, done: 0, total: 9 }]);
	review.start();
	await flush();
	for (let i = 0; i < 2; i++) { seen.timers.at(-1).fn(); await flush(); }
	assert.deepEqual(peeks.map(({ title }) => title), ["Reviewing… 0 / 9", "Waiting for other reviews…", "Reviewing… 0 / 9"]);
});

test("a failure goes to the peek with the Review button back", async () => {
	const { review, peeks } = peekSetup([{ status: 503, ended: true, message: "The review queue is full. Try again later." }]);
	review.start();
	await flush();
	assert.deepEqual(peeks, [{ kind: "failed", title: "The review queue is full. Try again later.", detail: "", act: true }]);
});

test("the review shown, then every step, goes to the peek", async () => {
	const { review, seen, peeks } = peekSetup([{ status: 200, review: REVIEW }]);
	review.start();
	await flush();
	assert.deepEqual(peeks, [{ kind: "shown", title: "Start", detail: "+20.00", act: false }]); // THE POSITION SHOWN WHEN IT ARRIVES
	seen.step(2);
	assert.deepEqual(peeks[1], { kind: "shown", title: "Qh4?? Blunder", detail: "Best was e5", act: false });
});

test("stop before the review is shown puts the idle line back; after, it doesn't", async () => {
	const early = peekSetup([{ status: 202, done: 1, total: 9 }]);
	early.review.start();
	await flush();
	early.review.stop();
	assert.equal(early.idles(), 1);
	const late = peekSetup([{ status: 200, review: REVIEW }]);
	late.review.start();
	await flush();
	late.review.stop();
	assert.equal(late.idles(), 0);
});

test("the graph is a slider: Left, Right, Home, End & the Page keys jump to a position; other keys & shortcuts pass", async () => {
	const { review, elements, seen } = setup([{ status: 200, review: REVIEW }], { ply: 1 });
	review.start();
	await flush();
	assert.equal(elements.graph.attrs["aria-valuemax"], "2");
	const press = (key, mods = {}) => {
		const event = { key, ...mods, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
		elements.graph.listeners.keydown(event);
		return event;
	};
	for (const [key, ply] of [["ArrowLeft", 0], ["ArrowRight", 2], ["ArrowDown", 0], ["ArrowUp", 2], ["Home", 0], ["End", 2], ["PageDown", 0], ["PageUp", 2]]) {
		const event = press(key);
		assert.equal(seen.plies.at(-1), ply, key);
		assert.ok(event.prevented && event.stopped, `${key} is the graph's`);
	}
	const before = seen.plies.length;
	for (const event of [press("Tab"), press("ArrowLeft", { altKey: true }), press("ArrowRight", { metaKey: true })]) { assert.equal(event.prevented, false); }
	assert.equal(seen.plies.length, before);
});

test("the slider says the position shown: the move, its label, the best move & the score", async () => {
	const { review, elements, seen } = setup([{ status: 200, review: REVIEW }]);
	review.start();
	await flush();
	assert.equal(elements.graph.attrs["aria-valuenow"], "0");
	assert.equal(elements.graph.attrs["aria-valuetext"], "Start, +20.00");
	seen.step(2);
	assert.equal(elements.graph.attrs["aria-valuenow"], "2");
	assert.match(elements.graph.attrs["aria-valuetext"], /^Qh4\?\? Blunder, Best was e5/);
});

test("onShow gets the review as it goes on the page, never one answered after stop", async () => {
	const shown = [];
	const { review } = setup([{ status: 200, review: REVIEW }], { onShow: (r) => shown.push(r) });
	review.start();
	await flush();
	assert.deepEqual(shown, [REVIEW]);
	let answer;
	const late = setup([() => new Promise((resolve) => { answer = resolve; })], { onShow: (r) => shown.push(r) });
	late.review.start();
	late.review.stop();
	answer({ status: 200, review: REVIEW });
	await flush();
	assert.equal(shown.length, 1);
});

