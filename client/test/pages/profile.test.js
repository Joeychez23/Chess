// THE PROFILE PAGE (/u/:username, client/src/js/pages/profile/): THE RATING CHART'S POINTS & LABEL (chart.js), THE RECORD LINE & RESULT WORD (text.js),
// AND THE PAGE ITSELF (index.js): WHAT THE FRIEND BUTTON SAYS & THAT NOTHING FROM THE SERVER IS WRITTEN AS HTML.
// EACH PART KEEPS ITS OWN SETUP IN ITS OWN BLOCK

/* ---------------------------------------------------------------- */
// The rating chart
/* ---------------------------------------------------------------- */
{
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chartPoints, chartLabel } = require("../../src/js/pages/profile/chart.js");

const history = [{ at: 1, rating: 1500 }, { at: 2, rating: 1520 }, { at: 3, rating: 1480 }];

test("points spread evenly across the width, highest rating at the top", () => {
	assert.equal(chartPoints(history, 100, 50, 0), "0,25 50,0 100,50");
});

test("padding keeps the line off the edges", () => {
	assert.equal(chartPoints(history, 100, 50, 10), "10,25 50,10 90,40");
});

test("a rating that never changed draws a flat line through the middle", () => {
	assert.equal(chartPoints([{ at: 1, rating: 1500 }, { at: 2, rating: 1500 }], 100, 50, 0), "0,25 100,25");
});

test("fewer than two points draws nothing", () => {
	assert.equal(chartPoints([], 100, 50), "");
	assert.equal(chartPoints([{ at: 1, rating: 1500 }], 100, 50), "");
	assert.equal(chartPoints(undefined, 100, 50), "");
});

test("the label says where the rating started, ended and its range", () => {
	assert.equal(chartLabel(history), "Rating over 2 rated games: from 1500 to 1480, lowest 1480, highest 1520");
	assert.equal(chartLabel([{ at: 1, rating: 1500 }, { at: 2, rating: 1512 }]), "Rating over 1 rated game: from 1500 to 1512, lowest 1500, highest 1512");
	assert.equal(chartLabel([]), "No rated games yet");
	assert.equal(chartLabel(undefined), "No rated games yet");
});

test("coordinates are whole numbers", () => {
	const four = [{ at: 1, rating: 1500 }, { at: 2, rating: 1510 }, { at: 3, rating: 1505 }, { at: 4, rating: 1530 }];
	assert.equal(chartPoints(four, 100, 50, 0), "0,50 33,33 67,42 100,0");
});

test("one rated game reads as 1 rated game", () => {
	assert.equal(chartLabel([{ at: 1, rating: 1500 }, { at: 1, rating: 1520 }]), "Rating over 1 rated game: from 1500 to 1520, lowest 1500, highest 1520");
});
}

/* ---------------------------------------------------------------- */
// The record line & result word
/* ---------------------------------------------------------------- */
{
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordLine, resultWord } = require("../../src/js/pages/profile/text.js");

test("the record line", () => {
	assert.equal(recordLine({ wins: 3, losses: 1, draws: 2 }), "3 W // 1 L // 2 D");
	assert.equal(recordLine(undefined), "0 W // 0 L // 0 D");
});

test("the result is from the profile owner's side", () => {
	assert.equal(resultWord({ winner: "w", player_color: "w" }), "Won");
	assert.equal(resultWord({ winner: "w", player_color: "b" }), "Lost");
	assert.equal(resultWord({ winner: "draw", player_color: "b" }), "Draw");
});

test("an aborted game reads Aborted, not Draw", () => {
	assert.equal(resultWord({ winner: "draw", reason: "abort", player_color: "b" }), "Aborted");
});
}

/* ---------------------------------------------------------------- */
// The page
/* ---------------------------------------------------------------- */
{
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/profile/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const friendButton = (friends, username) => new Function("friends", "username", "t", body("friendButton"))(friends, username, t);

const friends = { friends: [{ username: "Bob" }], sent: [{ username: "Cara" }], received: [{ username: "Dan" }] };

test("the friend button says what pressing it would do", () => {
	assert.deepEqual(friendButton(friends, "bob"), { text: "Remove friend", action: "remove" });
	assert.deepEqual(friendButton(friends, "BOB"), { text: "Remove friend", action: "remove" });
	assert.deepEqual(friendButton(friends, "Cara"), { text: "Request sent", action: null });
	assert.deepEqual(friendButton(friends, "DAN"), { text: "Accept request", action: "accept" });
	assert.deepEqual(friendButton(friends, "Eve"), { text: "Add friend", action: "request" });
	assert.deepEqual(friendButton(undefined, "Eve"), { text: "Add friend", action: "request" });
});

// THE FRIEND BUTTON'S OWN FUNCTIONS, RUN TOGETHER ON STUBS SO THEY SHARE THE PAGE'S STATE
function friendButtonPage(friendsList) {
	const friendBtn = { innerText: "", hidden: false, disabled: false, focused: 0, focus() { this.focused++; } };
	const friendStatusLine = { textContent: "", hidden: true };
	const profileNote = { innerText: "" };
	const sent = [];
	const friendAction = async (url, action, username) => { sent.push([url, action, username]); return { status: 200 }; };
	const getFriends = async () => ({ status: 200, ...friendsList() });
	const page = new Function("t", "tm", "friendAction", "getFriends", "friendBtn", "profileNote", "friendStatusLine", `
		const USER_URL = "/api/user"; const USERNAME = "Bob"; const BLOCKED = false;
		let FRIEND_ACTION = null; let confirmRemove = false;
		function friendButton(friends, username) {${body("friendButton")}
}
		function friendStatus(friends, username) {${body("friendStatus")}
}
		async function drawFriendButton() {${body("drawFriendButton")}
}
		async function handleFriendButton() {${body("handleFriendButton")}
}
		return { drawFriendButton, handleFriendButton };`)(t, (m) => m, friendAction, getFriends, friendBtn, profileNote, friendStatusLine);
	return { ...page, friendBtn, profileNote, friendStatusLine, sent };
}

test("Remove friend asks for a second press before it sends", async () => {
	let list = { friends: [{ username: "bob" }], sent: [], received: [] };
	const page = friendButtonPage(() => list);
	await page.drawFriendButton();
	assert.equal(page.friendBtn.innerText, "Remove friend");
	assert.equal(page.friendStatusLine.textContent, "Your friend");
	assert.equal(page.friendStatusLine.hidden, false);
	await page.handleFriendButton();
	assert.equal(page.friendBtn.innerText, "Press again to remove");
	assert.equal(page.profileNote.innerText, "This removes Bob from your friends. Press again to remove them."); // A SCREEN READER HEARS THE FIRST PRESS
	assert.deepEqual(page.sent, []);
	list = { friends: [], sent: [], received: [] };
	await page.handleFriendButton();
	assert.deepEqual(page.sent, [["/api/user", "remove", "Bob"]]);
	assert.equal(page.profileNote.innerText, "You and Bob are no longer friends.");
	assert.equal(page.friendBtn.innerText, "Add friend");
	assert.ok(page.friendBtn.focused > 0); // THE KEYBOARD STAYS ON THE BUTTON
});

test("a redraw puts an unconfirmed Remove friend back", async () => {
	const page = friendButtonPage(() => ({ friends: [{ username: "Bob" }], sent: [], received: [] }));
	await page.drawFriendButton();
	await page.handleFriendButton();
	await page.drawFriendButton();
	assert.equal(page.friendBtn.innerText, "Remove friend");
	await page.handleFriendButton();
	assert.deepEqual(page.sent, []); // THE FIRST PRESS AFTER A REDRAW ASKS AGAIN
});

test("a profile's watch link", () => {
	const watchLink = new Function("gameId", body("watchLink"));
	assert.equal(watchLink("abc"), "/watch/abc");
	assert.equal(watchLink(null), null);
});

test("a card game you played in links to its final board", () => {
	const element = (tag) => ({ tag, children: [], append(...items) { this.children.push(...items); }, setAttribute() {} });
	const { resultMark } = require("../../src/js/pages/profile/text.js");
	const gameRow = new Function("document", "t", "resultMark", "resultWord", "reasonText", "opponentText", "game", "levels", body("gameRow"));
	const row = (game) => {
		return gameRow({ createElement: element }, t, resultMark, () => "Won", () => "", () => "Chess Cards", game, {}).children[0];
	};
	const game = { game_id: "g 1", mode: "cards", opponent_name: "Bob", can_open: true, can_replay: false };
	const link = row(game);
	assert.equal(link.tag, "a");
	assert.equal(link.href, "/play/g%201");
	const plain = row({ ...game, can_open: false });
	assert.equal(plain.tag, "div");
	assert.equal(plain.className, "gameRow");
	const links = (item) => typeof item == "object" && (item.tag == "a" || item.children.some(links));
	assert.ok(!plain.children.some(links));
});

test("an aborted game's row says so only in its result word, the reason tail is left off", () => {
	const reasonLine = (r) => ({ abort: "Game aborted", checkmate: "by Checkmate" })[r] || "";
	const reasonText = (r) => new Function("reasonLine", "t", "reason", body("reasonText"))(reasonLine, t, r);
	assert.equal(reasonText("abort"), "");
	assert.equal(reasonText("checkmate"), " · By Checkmate");
});

test("the page never writes server text as HTML", () => {
	assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(source));
});

test("an opponent who was deleted or has no name left is not linked", () => {
	const element = (tag) => ({ tag, children: [], append(...items) { this.children.push(...items); }, setAttribute() {} });
	const { resultMark } = require("../../src/js/pages/profile/text.js");
	const gameRow = new Function("document", "t", "resultMark", "resultWord", "reasonText", "opponentText", "game", "levels", body("gameRow"));
	const row = (game) => {
		return gameRow({ createElement: element }, t, resultMark, () => "Won", () => "", () => "vs Friend", game, {}).children[0];
	};
	const links = (item) => typeof item == "object" && (item.tag == "a" || item.children.some(links));
	const game = { game_id: "g1", mode: "chess", ai: false, can_open: false, can_replay: false };
	assert.ok(row({ ...game, opponent_name: "Bob" }).children.some(links)); // A NAMED FRIEND IS LINKED
	assert.ok(!row({ ...game, opponent_name: null }).children.some(links));
	assert.ok(!row({ ...game, opponent_name: "Deleted player" }).children.some(links));
});
}
