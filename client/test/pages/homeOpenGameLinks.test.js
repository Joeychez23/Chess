// OPEN GAMES' ROWS (openGames.js, a.gameCard) LOAD LIKE CONTINUE CURRENT GAME: ONLY THE TURN LABEL SAYS LOADING, SO THE BOARD STAYS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody } = require("../helpers/source.js");

const source = readSrc("js/pages/utils/index.js");

test("a press on an open game's row starts the loading fill", () => {
	const line = source.split("\n").find((l) => l.includes("e.target.closest("));
	assert.match(line, /a\.gameCard/);
});

test("only the row's turn label says Loading, and it is put back after", () => {
	const lines = source.split("\n").filter((l) => l.includes('querySelector(".gameOpen, .gameTurn")'));
	assert.equal(lines.length, 1, "one place picks the label (loadingLabel)");
	assert.match(functionBody(source, "startLoading"), /const label = loadingLabel\(btn\);/, "startLoading picks it there");
	assert.match(functionBody(source, "stopLoading"), /loadingLabel\(loadingBtn\)\.innerText = loadingText;/, "stopLoading puts back the same one");
});
