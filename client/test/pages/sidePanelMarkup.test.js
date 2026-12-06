/*
 *  sidePanelMarkup.test.js  --  chess frontend tests
 *	The side panel's markup in play.html (#moveList): its children in order, the hidden title & opening head, the engine lines' score
 *	& moves spans, the game review inside it (not over the board), the depth meter, the puzzle rating's parts, the FEN or PGN fold out of the analysis panel & their Spanish
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const play = fs.readFileSync(path.join(__dirname, "../../src/js/pages/play/play.html"), "utf8");
const game = require("../../src/js/i18n/es/game.json");
const panel = play.match(/<section id="moveList"[\s\S]*\n\t<\/section>/)[0];
const tagOf = (id) => panel.match(new RegExp(`<\\w+[^>]*\\bid="${id}"[^>]*>`))?.[0];
const block = (tag, id) => panel.match(new RegExp(`<${tag} id="${id}"[\\s\\S]*?</${tag}>`))[0];

test("the panel's children come in the pinned order", () => {
	const ids = ["panelHead", "analysisPanel", "puzzlePanel", "reviewBox", "moveListTabs", "moveListRows", "chatPane", "explorerBox", "analysisLoadBox"];
	const at = ids.map((id) => panel.indexOf(`id="${id}"`));
	at.forEach((index, i) => assert.notEqual(index, -1, `#${ids[i]} is in #moveList`));
	assert.deepEqual([...at].sort((a, b) => a - b), at);
});

test("the game review is a panel section with its button, status, title, graph and table, and nothing of it is outside the panel", () => {
	const review = block("section", "reviewBox");
	for (const id of ["replayReview", "reviewStatus", "reviewPanel", "reviewTitle", "reviewGraph", "reviewSummary"]) { assert.match(review, new RegExp(`id="${id}"`), id); }
	assert.equal(play.split('id="reviewBox"').length, 2, "one review box");
	assert.ok(Object.hasOwn(game, "Review"), "the title's Spanish");
});

test("the head holds a hidden title and a hidden opening", () => {
	assert.match(play, /<header id="panelHead"><h2 id="panelTitle" hidden><\/h2><p id="panelOpening" hidden><\/p><\/header>/);
});

test("the FEN or PGN form is in a hidden fold after the panel, not in the analysis panel", () => {
	assert.match(tagOf("analysisLoadBox"), /^<details[^>]*\shidden[\s>]/);
	const box = block("details", "analysisLoadBox");
	assert.match(box, /<summary>Load FEN or PGN<\/summary>/);
	assert.match(box, /<form id="analysisLoad">/);
	assert.ok(!block("section", "analysisPanel").includes('id="analysisLoad"'));
});

test("each engine line has a score span, a space, then a moves span", () => {
	const lines = [...panel.matchAll(/<button[^>]*class="engineLine"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]);
	assert.equal(lines.length, 3);
	for (const inner of lines) { assert.equal(inner, '<span class="lineScore"></span> <span class="lineMoves"></span>'); }
});

test("Max depth is a 10 to 30 slider in steps of 1, its meter in the rail and its label shown", () => {
	assert.match(tagOf("engineLimit"), /type="range" min="10" max="30" step="1" value="20"/);
	assert.ok(block("div", "engineLimitRow").includes('<span id="engineMeter" hidden><i></i></span>'));
	assert.doesNotMatch(tagOf("engineLimitLabel"), /srOnly/);
	assert.ok(panel.includes('<output id="engineLimitValue" for="engineLimit">20</output>'));
	assert.ok(!panel.includes("No limit"));
});

test("the puzzle rating has a hidden label, a value and a change, read out together", () => {
	assert.ok(panel.includes('<p id="puzzleRating" aria-live="polite" aria-atomic="true"><span id="puzzleRatingLabel" hidden>Your puzzle rating</span> <b id="puzzleRatingValue"></b> <em id="puzzleRatingChange"></em></p>'));
});

test("the new words have Spanish", () => {
	assert.equal(game["Your puzzle rating"], "Tu puntuación de problemas");
	assert.equal(game["Puzzle rating"], undefined, "the old label's key is gone");
	assert.equal(game["Load FEN or PGN"], "Cargar FEN o PGN");
});
