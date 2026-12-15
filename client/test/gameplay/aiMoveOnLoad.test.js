/*
 *  aiMoveOnLoad.test.js  --  chess frontend tests
 *	A game that opens on the AI's turn asks the server for the AI's move once (issue 671): the render loop's startAiSlide is the
 *	only place that asks. moves/index.js & gameplay/index.js only load in the browser, so the checks read the source
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SRC, readSrc, functionSource } = require("../helpers/source.js");

const body = (file, name) => functionSource(readSrc(`js/gameplay/${file}`), name);
const jsFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true })
	.flatMap((entry) => entry.isDirectory() ? jsFiles(path.join(dir, entry.name)) : entry.name.endsWith(".js") ? [path.join(dir, entry.name)] : []);

test("only the render loop's startAiSlide asks for the AI's move (one /ai-move request a turn)", () => {
	const callers = jsFiles(path.join(SRC, "js"))
		.flatMap((file) => (fs.readFileSync(file, "utf8").match(/(?<!function )\bplayAi\(/g) || []).map(() => path.relative(SRC, file)));
	assert.deepEqual(callers, ["js/gameplay/index.js"]);
	assert.match(body("index.js", "startAiSlide"), /await playAi\(/);
});

test("a game that loads on the AI's turn hands the turn to the render loop without asking itself", () => {
	const load = body("moves/index.js", "setInitialData");
	assert.doesNotMatch(load, /playAi|aiMove/);
	assert.match(load, /if \(game\.opponentColor == chessInst\.turn\(\)\) \{[^\n]*\n\t+game\.tiles = setTiles\(\);\n\t+giveAiTurn\(\);\n\t+return;/);
});
