// A REPLAY'S PEEK SHEET LINE (client/src/js/gameplay/replay/peek.js): WHAT A STEP, A REVIEW'S LINE OR A STOP SETS, & WHAT THE CLOSED
// SHEET SAYS: ONLY A FAILURE & THE FIRST LINE OF THE REVIEW SHOWN, NEVER A PROGRESS LINE. THE IDLE TITLE: THE RESULT OF A CLOSED GAME ONLY

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { peekEvent, idleResult } = require("../../src/js/gameplay/replay/peek.js");

const START = { review: false, saidShown: false };
const running = (text) => ({ kind: "running", title: text, detail: "", act: false });
const failed = (text) => ({ kind: "failed", title: text, detail: "", act: true });
const shown = (title, detail) => ({ kind: "shown", title, detail, act: false });

function run(events) { // EACH EVENT'S RESULT, THE STATE CARRIED FROM ONE TO THE NEXT
	let state = START;
	return events.map((event) => { const out = peekEvent(state, event); state = { review: out.review, saidShown: out.saidShown }; return out; });
}

test("a step before any review sets the idle line", () => {
	assert.equal(peekEvent(START, { kind: "step" }).idle, true);
});
test("a progress line is set with no Review button and is never said", () => {
	const outs = run([running("Waiting for other reviews…"), running("Reviewing… 3 / 9"), running("Reviewing… 9 / 9")]);
	for (const out of outs) {
		assert.equal(out.say, "");
		assert.equal(out.act, false);
		assert.equal(out.idle, false);
	}
	assert.deepEqual(outs[1].line, { title: "Reviewing… 3 / 9", detail: "" });
});
test("a step while the review runs leaves the progress line", () => {
	const [, step] = run([running("Reviewing… 3 / 9"), { kind: "step" }]);
	assert.equal(step.idle, false);
	assert.equal(step.line, null);
	assert.equal(step.say, "");
});
test("a failure is said, with the Review button back, and the next step puts the idle line back", () => {
	const [, fail, step] = run([running("Reviewing… 3 / 9"), failed("The review queue is full. Try again later."), { kind: "step" }]);
	assert.equal(fail.say, "The review queue is full. Try again later.");
	assert.equal(fail.act, true);
	assert.equal(step.idle, true);
});
test("the first line of the review shown is said, title then detail; later steps are not", () => {
	const [, first, second, third] = run([running("Reviewing… 9 / 9"), shown("Start", "+0.20"), shown("Qh4?? Blunder", "Best was e5 · -5.11"), shown("c4", "")]);
	assert.equal(first.say, "Start. +0.20");
	assert.deepEqual(first.line, { title: "Start", detail: "+0.20" });
	assert.equal(second.say, "");
	assert.equal(third.say, "");
});
test("a line with no detail is said as its title alone", () => {
	assert.equal(peekEvent(START, shown("c4", "")).say, "c4");
	assert.equal(peekEvent(START, failed("Couldn't review")).say, "Couldn't review");
});
test("the say rule doesn't depend on the order of calls: kind decides, not what came before", () => {
	assert.equal(peekEvent(START, running("Reviewing… 1 / 9")).say, ""); // NO EARLIER STATE TO LEAN ON
	assert.equal(peekEvent({ review: true, saidShown: true }, failed("Down")).say, "Down");
});
test("a stop before the review is shown puts the idle line back, and steps keep it", () => {
	const [, stop, step] = run([running("Reviewing… 3 / 9"), { kind: "idle" }, { kind: "step" }]);
	assert.equal(stop.idle, true);
	assert.equal(stop.review, false);
	assert.equal(step.idle, true);
});
test("once shown, steps leave the review's line alone", () => {
	const [, step] = run([shown("Start", ""), { kind: "step" }]);
	assert.equal(step.idle, false);
});

test("idle title: the result only for a closed game", () => {
	assert.equal(idleResult({ state: "CLOSED" }, "White Wins!"), "White Wins!");
	assert.equal(idleResult({ state: "OPEN" }, "Chess"), ""); // play.html'S DEFAULT TITLE IS NEVER THE RESULT
	assert.equal(idleResult({}, "You vs Bob"), "");
	assert.equal(idleResult(undefined, "Chess"), "");
});

test("the replay sends every step, the review's lines and a stop through peekEvent", () => {
	const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/replay/index.js"), "utf8");
	const show = src.slice(src.indexOf("function show(i)"));
	assert.match(show.slice(0, show.indexOf("\n}\n")), /if \(replayPeek\) \{ applyPeek\(\{ kind: "step" \}\); \}/);
	assert.match(src, /onPeek: applyPeek,/);
	assert.match(src, /onIdle: function \(\) \{ applyPeek\(\{ kind: "idle" \}\); \}/);
	assert.match(src, /const out = peekEvent\(replayPeek, event\);/);
});

/** The replay's own applyPeek & idlePeek, run on a stub sheet: { apply(event), state, calls } */
function replayPeekOnStubs(state) {
	const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/replay/index.js"), "utf8");
	const cut = (name) => { const start = src.indexOf(`function ${name}(`); assert.notEqual(start, -1, `replay has ${name}`); return src.slice(start, src.indexOf("\n}\n", start) + 2); };
	const calls = [];
	const sheet = { setText: (line) => calls.push(["setText", line]), setAct: (act) => calls.push(["setAct", act]), say: (text) => calls.push(["say", text]) };
	const { reviewPeek } = require("../../src/js/gameplay/review/view.js");
	const apply = new Function("replayPeek", "peekEvent", "peekSheet", "reviewPeek", "t", "moveText", `${cut("idlePeek")}${cut("applyPeek")} return applyPeek;`)(
		state, peekEvent, () => sheet, reviewPeek, (text) => text, { textContent: "12... Nxe4" });
	return { apply, state, calls };
}

test("applyPeek keeps the review's state: a step after a progress line leaves that line, never the idle one", () => {
	const peek = replayPeekOnStubs({ reviewable: true, result: "", review: false, saidShown: false });
	peek.apply(running("Reviewing… 3 / 9"));
	assert.equal(peek.state.review, true, "the review is running");
	peek.calls.length = 0;
	peek.apply({ kind: "step" });
	assert.deepEqual(peek.calls, [], "the step sets nothing");
});

test("applyPeek says the first line of the review shown once, then later lines are set but not said", () => {
	const peek = replayPeekOnStubs({ reviewable: true, result: "", review: false, saidShown: false });
	peek.apply(shown("Start", "+0.20"));
	assert.equal(peek.state.saidShown, true);
	peek.apply(shown("c4", ""));
	assert.deepEqual(peek.calls.filter(([name]) => name === "say"), [["say", "Start. +0.20"]]);
	assert.deepEqual(peek.calls.at(-2), ["setText", { title: "c4", detail: "" }]);
});

test("applyPeek gives a failure the Review button back and a progress line none", () => {
	const peek = replayPeekOnStubs({ reviewable: true, result: "", review: false, saidShown: false });
	peek.apply(running("Reviewing… 3 / 9"));
	assert.deepEqual(peek.calls.at(-1), ["setAct", null]);
	peek.apply(failed("Couldn't review"));
	assert.deepEqual(peek.calls.find(([name, act]) => name === "setAct" && act), ["setAct", { label: "Review", target: "replayReview" }]);
});

test("the idle line on a replay: the result and the move, with Review only when the game can be reviewed", () => {
	const peek = replayPeekOnStubs({ reviewable: true, result: "White Wins!", review: false, saidShown: false });
	peek.apply({ kind: "step" });
	assert.equal(peek.calls[0][0], "setText");
	assert.match(JSON.stringify(peek.calls[0][1]), /White Wins!/);
	assert.match(JSON.stringify(peek.calls[0][1]), /12\.\.\. Nxe4/);
	assert.deepEqual(peek.calls[1], ["setAct", { label: "Review", target: "replayReview" }]);
	const closed = replayPeekOnStubs({ reviewable: false, result: "", review: false, saidShown: false });
	closed.apply({ kind: "step" });
	assert.deepEqual(closed.calls[1], ["setAct", null]);
});

test("moves that can't be replayed: the result or Moves with no move and no Review button, and no peek state for later steps", () => {
	const src = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/gameplay/replay/index.js"), "utf8");
	const start = src.indexOf("export function startReplay(");
	const failure = src.slice(src.indexOf("} catch (err) {", start), src.indexOf("\n\t}\n", start));
	assert.match(failure, /peekSheet\(\)\.setText\(reviewPeek\(\{ kind: "idle", result, move: "" \}, t\)\);/);
	assert.doesNotMatch(failure, /setAct/);
	assert.match(failure, /return showStatus\(/);
	assert.ok(src.indexOf("replayPeek = {", start) > src.indexOf("} catch (err) {", start), "replayPeek is set only once the moves replay");
});
