// THE LIVE GAMES PAGE (/live): A ROW'S TEXT & LINK, ITS MENU, & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO liveRow'S SOURCE IS RUN ON ITS OWN (AS leaderboardPage.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/live/index.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "../../src/js/pages/live/live.html"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const liveRow = (game) => new Function("game", "t", body("liveRow"))(game, t);

test("a live game's row names both players and links to its board", () => {
	assert.deepEqual(liveRow({ game_id: "g 1", white_name: "alice", black_name: null }), { text: "alice vs Player", href: "/watch/g%201" });
});

test("the live page's menu links Home, Leaderboard and Settings, and not itself", () => {
	const nav = fs.readFileSync(path.join(__dirname, "../../src/js/pages/utils/siteNav.js"), "utf8");
	for (const link of ['key: "home", href: "/"', 'key: "leaderboard", href: "/leaderboard"', 'key: "watch", href: "/live"']) { assert.ok(nav.includes(link), link); }
	assert.match(nav, /"\/settings"/); // THE ACCOUNT GROUP
	assert.match(source, /renderSiteNav\(\{ signedIn: true, current: "watch" \}\)/); // aria-current MARKS THE PAGE ITSELF
	assert.match(html, /<div id="menuButtonList"><\/div>/);
});

test("the page never writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});
