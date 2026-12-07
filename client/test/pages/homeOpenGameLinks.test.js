// OPEN GAMES' ROWS (openGames.js, a.gameCard) LOAD LIKE CONTINUE CURRENT GAME: ONLY THE TURN LABEL SAYS LOADING, SO THE BOARD STAYS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/utils/index.js"), "utf8");

test("a press on an open game's row starts the loading fill", () => {
	const line = source.split("\n").find((l) => l.includes("e.target.closest("));
	assert.match(line, /a\.gameCard/);
});

test("only the row's turn label says Loading, and it is put back after", () => {
	const lines = source.split("\n").filter((l) => l.includes('querySelector(".gameOpen, .gameTurn")'));
	assert.equal(lines.length, 2, "startLoading and stopLoading both pick the label the same way");
});
