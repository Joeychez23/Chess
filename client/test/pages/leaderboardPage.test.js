// THE LEADERBOARD PAGE (/leaderboard): A ROW'S TEXT & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO rowText'S SOURCE IS RUN ON ITS OWN (CUT BY test/helpers/source.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody } = require("../helpers/source.js");

const { tn } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const source = readSrc("js/pages/leaderboard/index.js");
const body = (name) => functionBody(source, name);
const rowText = (player) => new Function("player", "tn", body("rowText"))(player, tn);

test("a row reads rank, name, rating and games", () => {
	assert.equal(rowText({ rank: 1, username: "Bob", rating: 1612, rated_games: 14 }), "1 // Bob // 1612 // 14 games");
});

test("the page never writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});
