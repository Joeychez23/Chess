/*
 *  aiMoveOnLoad.test.js  --  chess frontend tests
 *	A game that opens on the AI's turn asks the server for the AI's move once (issue 671): the render loop's startAiSlide is the
 *	only place that asks. moves/index.js & gameplay/index.js only load in the browser, so the checks read the source
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { SRC, readSrc, functionSource } = require("../helpers/source.js");
const { walk } = require("../helpers/i18nScan.js"); // EVERY FILE UNDER A FOLDER

const body = (file, name) => functionSource(readSrc(`js/gameplay/${file}`), name);

test("only the render loop's startAiSlide asks for the AI's move (one /ai-move request a turn)", () => {
	const callers = walk(path.join(SRC, "js"), ".js").map((file) => path.relative(SRC, file))
		.flatMap((rel) => (readSrc(rel).match(/(?<!function )\bplayAi\(/g) || []).map(() => rel));
	assert.deepEqual(callers, ["js/gameplay/index.js"]);
	assert.match(body("index.js", "startAiSlide"), /await playAi\(/);
});

test("a game that loads on the AI's turn hands the turn to the render loop without asking itself", () => {
	const load = body("moves/index.js", "setInitialData");
	assert.doesNotMatch(load, /playAi|aiMove/);
	assert.match(load, /if \(game\.opponentColor == chessInst\.turn\(\)\) \{[^\n]*\n\t+game\.tiles = setTiles\(\);\n\t+giveAiTurn\(\);\n\t+\}/);
});
