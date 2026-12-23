/*
 *  sidePanelMarkup.test.js  --  chess frontend tests
 *	The side panel's markup in play.html (#moveList): its children in order, the hidden title & opening head, the engine lines' score
 *	& moves spans, the game review inside it (not over the board), the depth meter, the puzzle panel's gauntlet & unlimited controls, the FEN or PGN fold out of the analysis panel & their Spanish
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");

const play = readSrc("js/pages/play/play.html");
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

test("the evaluation graph is a slider the keyboard reaches, with a focus ring", () => {
	assert.match(play, /<svg id="reviewGraph" role="slider" tabindex="0" aria-label="Evaluation graph" aria-valuemin="0"/);
	assert.ok(Object.hasOwn(game, "Evaluation graph"), "its name's Spanish");
	assert.match(require("fs").readFileSync(require("path").join(__dirname, "../../src/css/boardTools.css"), "utf8"), /#reviewGraph:focus-visible \{/);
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

test("the puzzle panel holds the gauntlet and unlimited controls, and no rating", () => {
	const puzzle = block("section", "puzzlePanel");
	const ids = ["gauntletHead", "gauntletCount", "gauntletLine", "gauntletBoxes", "puzzleStatus", "puzzleInfo", "puzzleShow", "puzzleRetry", "puzzleNext",
		"gauntletForfeit", "puzzleSource", "gauntletCard", "gauntletKeep", "gauntletSave", "gauntletFeature", "gauntletNew", "puzzleMode", "modeGauntlet",
		"modeUnlimited", "puzzleForm", "puzzleRange", "puzzleLength", "puzzleTheme", "puzzleStart", "gauntletSignIn", "gauntletResume", "gauntletNote"];
	for (const id of ids) { assert.match(puzzle, new RegExp(`id="${id}"`), id); }
	assert.doesNotMatch(play, /id="puzzleRating/);
	assert.ok(puzzle.indexOf('id="gauntletBoxes"') < puzzle.indexOf('id="puzzleStatus"'), "the boxes come first");
	assert.match(tagOf("gauntletBoxes"), /^<ol /);
	assert.match(tagOf("puzzleMode"), /role="tablist"/);
	assert.match(tagOf("modeGauntlet"), /role="tab"/);
	assert.match(tagOf("gauntletNote"), /role="status"/);
	assert.match(tagOf("puzzleForm"), /^<form /);
	assert.match(tagOf("puzzleForm"), /role="tabpanel"/);
	assert.match(tagOf("puzzleForm"), /aria-labelledby="mode(Gauntlet|Unlimited)"/);
	const forms = [...puzzle.matchAll(/<form[\s\S]*?<\/form>/g)].map((m) => m[0]);
	assert.ok(!forms.some((form) => form.includes('id="gauntletForfeit"')), "Forfeit is not in a form");
});

test("the new words have Spanish", () => {
	assert.equal(game["Your puzzle rating"], undefined, "the rating's label is gone");
	assert.equal(game["Puzzle rating"], undefined, "the old label's key is gone");
	assert.equal(game["Resume gauntlet"], "Seguir la serie");
	assert.equal(game["Load FEN or PGN"], "Cargar FEN o PGN");
});
