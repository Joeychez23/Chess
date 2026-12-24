// THE LEADERBOARD PAGE (/leaderboard): A ROW'S TEXT, THE LIST loadLeaderboard DRAWS ON STUB ELEMENTS, & THAT IT NEVER WRITES SERVER TEXT AS HTML.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO ITS FUNCTIONS' SOURCE IS RUN ON ITS OWN (CUT BY test/helpers/source.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, srcFiles, HTML_WRITES, functionBody, runFunctions, strictFunction } = require("../helpers/source.js");
const { element } = require("../helpers/element.js");

const { t, tn } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const source = readSrc("js/pages/leaderboard/index.js");
const body = (name) => functionBody(source, name);
const rowText = (player) => strictFunction("player", "tn", body("rowText"))(player, tn);

test("a row reads rank, name, rating and games", () => {
	assert.equal(rowText({ rank: 1, username: "Bob", rating: 1612, rated_games: 14 }), "1 // Bob // 1612 // 14 games");
});

/** loadLeaderboard & rowText run together on stubs, answering the GET with answer */
async function leaderboard(answer, myName) {
	const page = { noPlayers: element("p"), playerList: element("ol") };
	page.noPlayers.innerText = "Loading...";
	const { loadLeaderboard } = runFunctions(source, ["loadLeaderboard", "rowText"], {
		...page, t, tn, USER_URL: "/api/user", document: { createElement: element }, getLeaderboard: async () => answer,
	});
	await loadLeaderboard(myName);
	return { ...page, links: page.playerList.children.map((row) => row.children[0]) };
}
const players = Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, username: `p${i + 1}`, rating: 2000 - i, rated_games: 12 }));
players[6].username = "Bob"; // YOUR OWN ROW IN THE TESTS BELOW
players[9].username = "Ann Lee"; // A NAME ITS LINK HAS TO ENCODE

test("the full list of 50 draws a profile link per player, highest first", async () => {
	const { links, noPlayers } = await leaderboard({ status: 200, players }, "someone");
	assert.equal(links.length, 50);
	assert.equal(links[0].tag, "a");
	assert.equal(links[0].innerText, "1 // p1 // 2000 // 12 games");
	assert.equal(links[49].innerText, "50 // p50 // 1951 // 12 games");
	assert.equal(links[9].href, "/u/Ann%20Lee");
	assert.equal(noPlayers.hidden, true);
});

test("the leaderboard marks your own row, whatever its case, and no other", async () => {
	const { links } = await leaderboard({ status: 200, players }, "bOb");
	assert.deepEqual(links.flatMap((link, i) => (link.attributes["aria-current"] ? [[i, link.attributes["aria-current"]]] : [])), [[6, "true"]]);
	const unnamed = await leaderboard({ status: 200, players }, null); // NO USERNAME PICKED YET
	assert.ok(unnamed.links.every((link) => !("aria-current" in link.attributes)));
});

test("no ranked players and no answer each say so", async () => {
	const empty = await leaderboard({ status: 200, players: [] }, "bob");
	assert.equal(empty.noPlayers.hidden, false);
	assert.equal(empty.noPlayers.innerText, "No ranked players yet. A rating is ranked after 10 rated games.");
	assert.equal(empty.links.length, 0);
	for (const answer of [{ status: 500 }, undefined]) {
		const failed = await leaderboard(answer, "bob");
		assert.equal(failed.noPlayers.innerText, "Couldn't load the leaderboard. Try again.");
		assert.equal(failed.links.length, 0);
	}
});

test("no file of the leaderboard page writes server text as HTML", () => {
	const files = srcFiles("js/pages/leaderboard");
	assert.ok(files.length >= 1);
	for (const file of files) { assert.doesNotMatch(readSrc(file), HTML_WRITES, file); }
});
