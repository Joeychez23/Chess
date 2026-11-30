// THE LEADERBOARD PAGE (/leaderboard): A ROW'S TEXT & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO rowText'S SOURCE IS RUN ON ITS OWN (AS homeCards.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/leaderboard/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const rowText = (player) => new Function("player", body("rowText"))(player);

test("a row reads rank, name, rating and games", () => {
	assert.equal(rowText({ rank: 1, username: "Bob", rating: 1612, rated_games: 14 }), "1 // Bob // 1612 // 14 games");
});

test("the page never writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});
