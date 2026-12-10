// THE PEEK SHEET'S ONE LINE ON A REPLAY (client/src/js/gameplay/review/view.js reviewPeek): BEFORE A REVIEW, WHILE IT IS MADE, WHEN IT
// FAILED & ON EACH STEP OF THE REVIEW SHOWN. LABEL NAMES, "Start" & "Best was {move}" GO THROUGH t(), THE OTHER TEXTS ARRIVE TRANSLATED

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { reviewPeek } = require("../../src/js/gameplay/review/view.js");

const { t } = makeI18n({ lang: "en", words: {} });
const es = makeI18n({ lang: "es", words: { "Inaccuracy": "Imprecisión", "Best was {move}": "Lo mejor era {move}", "Moves": "Jugadas", "Start|replay": "Inicio" } }).t;

test("idle: the game's result and the move shown", () => {
	assert.deepEqual(reviewPeek({ kind: "idle", result: "White Wins!", move: "7... c4" }, t), { title: "White Wins!", detail: "7... c4" });
});
test("idle with no result: Moves, translated", () => {
	assert.deepEqual(reviewPeek({ kind: "idle", result: "", move: "Start" }, t), { title: "Moves", detail: "Start" });
	assert.equal(reviewPeek({ kind: "idle", result: "", move: "" }, es).title, "Jugadas");
});
test("running and failed: the line as given, no detail", () => {
	assert.deepEqual(reviewPeek({ kind: "running", text: "Reviewing… 12 / 46" }, t), { title: "Reviewing… 12 / 46", detail: "" });
	assert.deepEqual(reviewPeek({ kind: "failed", text: "The review queue is full. Try again later." }, t), { title: "The review queue is full. Try again later.", detail: "" });
});
test("shown: a labelled move gets its mark, its name, the best move and the score", () => {
	const note = { san: "c4", label: "inaccuracy", best: "Qxa1", score: "-5.11" };
	assert.deepEqual(reviewPeek({ kind: "shown", note }, t), { title: "c4?! Inaccuracy", detail: "Best was Qxa1 · -5.11" });
});
test("shown: the label name and Best was go through t()", () => {
	const note = { san: "c4", label: "inaccuracy", best: "Qxa1", score: "-5.11" };
	assert.deepEqual(reviewPeek({ kind: "shown", note }, es), { title: "c4?! Imprecisión", detail: "Lo mejor era Qxa1 · -5.11" });
});
test("shown: a move with no label, or the best move, is just the move", () => {
	assert.deepEqual(reviewPeek({ kind: "shown", note: { san: "e4", label: "", best: null, score: "+0.20" } }, t), { title: "e4", detail: "+0.20" });
	assert.deepEqual(reviewPeek({ kind: "shown", note: { san: "Nf3", label: "best", best: null, score: "0.00" } }, t), { title: "Nf3", detail: "0.00" });
});
test("shown at the start (no move): Start, translated", () => {
	assert.deepEqual(reviewPeek({ kind: "shown", note: { san: "", label: "", best: null, score: "+0.20" } }, t), { title: "Start", detail: "+0.20" });
	assert.equal(reviewPeek({ kind: "shown", note: { san: "", label: "", best: null, score: "" } }, es).title, "Inicio");
});
test("shown: the best move alone, or nothing at all", () => {
	assert.equal(reviewPeek({ kind: "shown", note: { san: "Qh4", label: "blunder", best: "e5", score: "" } }, t).detail, "Best was e5");
	assert.deepEqual(reviewPeek({ kind: "shown", note: { san: "Qh4", label: "blunder", best: null, score: "" } }, t), { title: "Qh4?? Blunder", detail: "" });
});
