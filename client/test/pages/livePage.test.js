// THE LIVE GAMES PAGE (/live): A ROW'S TEXT & LINK, ITS MENU, & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO liveRow'S SOURCE IS RUN ON ITS OWN (AS leaderboardPage.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody } = require("../helpers/source.js");
const { renderPage } = require("../helpers/html.js");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const source = readSrc("js/pages/live/index.js");
// THE PAGE AS WEBPACK BUILDS IT: SIGNED IN, LIVE IS THE CURRENT PAGE
const html = renderPage("js/pages/live/live.html", "live");
const body = (name) => functionBody(source, name);
const liveRow = (game) => new Function("game", "t", body("liveRow"))(game, t);

test("a live game's row names both players and links to its board", () => {
	assert.deepEqual(liveRow({ game_id: "g 1", white_name: "alice", black_name: null }), { text: "alice vs Player", href: "/watch/g%201" });
});

test("the live page's sidebar links neither Settings nor itself, and its site bar has Settings and marks Watch as the current page", () => {
	const menu = html.match(/<nav id="menuContainer"[\s\S]*?<\/nav>/)[0];
	const links = [...menu.matchAll(/<a class="menuButton" href="([^"]+)">/g)].map((match) => match[1]);
	assert.ok(!links.includes("/settings") && !links.includes("/live"));
	const bar = html.match(/<header class="siteBar">[\s\S]*?<\/header>/)[0];
	assert.match(bar, /<a href="\/settings">Settings<\/a>/);
	assert.match(bar, /<a href="\/live" aria-current="page">Watch<\/a>/);
});

test("the page never writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});
