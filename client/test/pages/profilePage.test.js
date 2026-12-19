// THE PROFILE PAGE ITSELF (client/src/js/pages/profile/index.js), RUN ON STUB ELEMENTS: THE FRIEND LINE & BUTTON, A GAME ROW, SHOW ALL,
// AN EMPTY RECORD & WHEN THE GAUNTLETS BOX SHOWS

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SRC, readSrc, functionBody, runFunctions } = require("../helpers/source.js");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH
const { resultWord, recordScore, recordCounts, resultMark, formLabel } = require("../../src/js/pages/profile/text.js");
const { reasonTail } = require("../../src/js/pages/utils/gameText.js"); // reasonText's shared tail, as Home's
const source = readSrc("js/pages/profile/index.js");
const body = (name) => functionBody(source, name);

/** A stand-in element: text, children, attributes, classes & style */
function element(tag = "div") {
	const node = {
		tag, className: "", hidden: false, style: {}, attributes: {}, children: [], _text: "",
		get textContent() { return this._text + this.children.map((child) => (typeof child == "string" ? child : child.textContent)).join(""); },
		set textContent(value) { this._text = String(value); this.children = []; },
		get innerText() { return this.textContent; }, set innerText(value) { this.textContent = value; },
		append(...items) { this.children.push(...items); },
		replaceChildren(...items) { this._text = ""; this.children = items; },
		setAttribute(name, value) { this.attributes[name] = String(value); },
		getAttribute(name) { return this.attributes[name]; },
		classList: {
			set: new Set(),
			toggle(name) { if (this.set.has(name)) { this.set.delete(name); return false; } this.set.add(name); return true; },
			remove(name) { this.set.delete(name); },
			contains(name) { return this.set.has(name); },
		},
	};
	node.classList = { ...node.classList, set: new Set() };
	return node;
}
const document = { createElement: element };

test("the friend line names a friend and says when they are online", () => {
	const friendStatus = new Function("t", "friends", "username", body("friendStatus")).bind(null, t);
	assert.equal(friendStatus({ friends: [{ username: "Bob", online: true }] }, "bob"), "Your friend · Online");
	assert.equal(friendStatus({ friends: [{ username: "Bob", online: false }] }, "BOB"), "Your friend");
	assert.equal(friendStatus({ friends: [{ username: "Cara" }] }, "Bob"), "");
	assert.equal(friendStatus(undefined, "Bob"), "");
});

/** gameRow's source, run with its globals & arguments by name */
const gameRowFn = new Function("document", "t", "resultMark", "resultWord", "reasonText", "opponentText", "game", "levels", body("gameRow"));
const gameRow = (game) => gameRowFn(
	document, t, resultMark, resultWord, (reason) => (reason == "checkmate" ? " · By Checkmate" : ""), () => "vs Ada", game, {}).children[0];

test("a row is a mark, the opponent, the colour and how it ended", () => {
	const row = gameRow({ game_id: "g1", ai: true, player_color: "w", winner: "w", reason: "checkmate", can_replay: true });
	assert.equal(row.tag, "a");
	assert.deepEqual(row.children.map((child) => child.className), ["mark w", "srOnly", "gameWho", "gameGo"]);
	assert.equal(row.children[0].textContent, "W");
	assert.equal(row.children[0].attributes["aria-hidden"], "true");
	assert.equal(row.children[0].title, "Won");
	assert.equal(row.children[1].textContent, "Won, ");
	assert.equal(row.children[2].children[0].textContent, "vs Ada");
	assert.equal(row.children[2].children[1].textContent, "White · By Checkmate");
	assert.equal(row.children[3].textContent, "Replay");
});

test("an aborted game gets a dash mark and no reason", () => {
	const row = gameRow({ game_id: "g1", ai: true, player_color: "w", winner: "draw", reason: "abort", can_replay: false, can_open: false });
	assert.equal(row.children[0].className, "mark a");
	assert.equal(row.children[0].textContent, "–");
	assert.equal(row.children[0].title, "Aborted"); // THE DASH SAYS SO ON HOVER
	assert.equal(row.children[2].children[1].textContent, "White");
	assert.equal(row.children.length, 3); // NO REPLAY OR BOARD: IT DOESN'T LINK
});

function recentGames(count) {
	const page = { recentList: element("ul"), formStrip: element("ol"), moreGames: element("button"), noRecent: element("p") };
	const games = Array.from({ length: count }, (_, i) => ({ game_id: `g${i}`, player_color: "w", winner: i % 2 ? "b" : "w", reason: "checkmate" }));
	const run = new Function("document", "t", "resultMark", "formLabel", "gameRow", "recentList", "formStrip", "moreGames", "noRecent", "GAMES_SHOWN", "games", "levels",
		body("listRecentGames"));
	run(document, t, resultMark, formLabel, () => element("li"), page.recentList, page.formStrip, page.moreGames, page.noRecent, 8, games, {});
	page.toggle = () => new Function("t", "recentList", "moreGames", body("toggleGames"))(t, page.recentList, page.moreGames);
	return page;
}

test("Show all appears only past eight games", () => {
	assert.equal(recentGames(8).moreGames.hidden, true);
	const page = recentGames(9);
	assert.equal(page.moreGames.hidden, false);
	assert.equal(page.moreGames.textContent, "Show all 9");
	page.toggle();
	assert.equal(page.moreGames.attributes["aria-expanded"], "true");
	assert.equal(page.moreGames.textContent, "Show fewer");
	assert.ok(page.recentList.classList.contains("all"));
	page.toggle();
	assert.equal(page.moreGames.textContent, "Show all 9");
	assert.equal(page.moreGames.attributes["aria-expanded"], "false");
});

test("the form strip reads as counts", () => {
	const page = recentGames(3);
	assert.equal(page.formStrip.children.length, 3);
	assert.equal(page.formStrip.attributes["aria-label"], "Last 3 games: 2 won, 0 drawn, 1 lost");
	assert.equal(page.formStrip.hidden, false);
});

test("no games leaves no form strip and no Show all", () => {
	const page = recentGames(0);
	assert.equal(page.formStrip.children.length, 0);
	assert.equal(page.formStrip.hidden, true);
	assert.equal(page.moreGames.hidden, true);
	assert.equal(page.noRecent.textContent, "No finished games yet.");
});

function record(totals) {
	const ids = { friendScore: element("span"), friendBar: element("div"), friendCounts: element("p") };
	const doc = { createElement: element, getElementById: (id) => ids[id] };
	new Function("document", "t", "recordScore", "recordCounts", "prefix", "totals", body("drawRecord"))(doc, t, recordScore, recordCounts, "friend", totals);
	return ids;
}

test("a record with no games shows a dash and an empty bar", () => {
	const ids = record({ wins: 0, losses: 0, draws: 0 });
	assert.equal(ids.friendScore.textContent, "—");
	assert.equal(ids.friendBar.children.length, 0);
});

test("a record's bar has a part per kind of result it has", () => {
	const ids = record({ wins: 14, losses: 11, draws: 0 });
	assert.equal(ids.friendScore.textContent, "56%score");
	assert.deepEqual(ids.friendBar.children.map((part) => [part.className, part.style.flex]), [["w", "14"], ["l", "11"]]);
	assert.deepEqual(ids.friendCounts.children.map((count) => count.textContent), ["14 won", "0 drawn", "11 lost"]);
});

function gauntlets(profile) {
	const page = { gauntletsBox: element(), featuredWrap: element(), recentGauntlets: element() };
	page.recentGauntlets.hidden = !profile.is_me; // loadProfile, FROM gauntletSections
	new Function("t", "drawCard", "featuredCard", "featuredWrap", "recentGauntlets", "gauntletsBox", "card", body("showFeatured"))(
		t, () => {}, element(), page.featuredWrap, page.recentGauntlets, page.gauntletsBox, profile.gauntlet);
	return page;
}

test("the gauntlets box hides for a visitor with nothing featured", () => {
	assert.equal(gauntlets({ is_me: false, gauntlet: null }).gauntletsBox.hidden, true);
	const mine = gauntlets({ is_me: true, gauntlet: null });
	assert.equal(mine.gauntletsBox.hidden, false);
	assert.equal(mine.featuredWrap.hidden, true);
	const theirs = gauntlets({ is_me: false, gauntlet: { id: "c1" } });
	assert.equal(theirs.gauntletsBox.hidden, false);
	assert.equal(theirs.featuredWrap.hidden, false);
});

function rating(history, whole, provisional = false) {
	const page = { ratingNumber: element(), profileRating: element(), ratingCaptionLine: element(), ratingTrendLine: element() };
	page.profileRating.hidden = true;
	const { ratingCaption, trendLine } = require("../../src/js/pages/profile/text.js");
	const { ratingText } = require("../../src/js/pages/utils/ratingText.js");
	new Function("document", "t", "ratingText", "ratingCaption", "trendLine", "ratingNumber", "profileRating", "ratingCaptionLine", "ratingTrendLine", "rating", "history", "whole", body("showRating"))(
		document, t, ratingText, ratingCaption, trendLine, page.ratingNumber, page.profileRating, page.ratingCaptionLine, page.ratingTrendLine, { rating: 1431, provisional, rated_games: history.length - 1 }, history, whole);
	return page;
}

test("the rating shows its change in its own element, and no trend for a single point", () => {
	const history = [1500, 1490, 1506].map((r, at) => ({ at, rating: r }));
	const page = rating(history, true, true);
	assert.equal(page.ratingNumber.textContent, "1431?");
	assert.equal(page.ratingTrendLine.children[0].textContent, "+6");
	assert.equal(page.ratingTrendLine.textContent, "+6 in the last 2 games · best 1506");
	assert.equal(page.profileRating.hidden, false);
	assert.equal(rating(history, false).ratingTrendLine.textContent, "+6 in the last 2 games");
	const alone = rating([{ at: 0, rating: 1500 }], true);
	assert.equal(alone.ratingTrendLine.hidden, true);
	assert.equal(alone.ratingTrendLine.children.length, 0);
});

test("the signed-in line shows on your own profile only", () => {
	assert.match(body("loadProfile"), /signedInAs\.hidden = !profile\.is_me;/);
});

test("boxes are no longer numbered", () => {
	assert.doesNotMatch(source, /numberBoxes/);
});

/* ---------------------------------------------------------------- */
// the friend button, watch link, card rows & reasons
/* ---------------------------------------------------------------- */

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
	assert.equal(watchLink("a b/c?d"), "/watch/a%20b%2Fc%3Fd"); // AN ID THAT NEEDS ENCODING
	assert.equal(watchLink(null), null);
});

test("your own profile never shows Watch: its button stays hidden in the hidden actions row", () => {
	const load = body("loadProfile");
	assert.ok(load.indexOf("if (profile.is_me) { return") < load.indexOf("watchButton.hidden = !watchHref;"), "the own-profile return comes before Watch is shown");
	assert.ok(load.indexOf("if (profile.is_me) { return") < load.indexOf("profileActions.hidden = false;"));
	const html = readSrc("js/pages/profile/profile.html");
	assert.match(html, /<div class="actions" id="profileActions" hidden>/);
	assert.match(html, /<a class="btn btnLine" id="watchLink" href="\/" hidden>/);
});

test("a card game you played in links to its final board", () => {
	const element = (tag) => ({ tag, children: [], append(...items) { this.children.push(...items); }, setAttribute() {} });
	const { resultMark } = require("../../src/js/pages/profile/text.js");
	const gameRow = gameRowFn;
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
	const reasonText = (r) => new Function("t", "reason", "reasonTail", body("reasonText"))(t, r, reasonTail);
	assert.equal(reasonText("abort"), "");
	assert.equal(reasonText("checkmate"), " · By Checkmate");
});

test("no file of the profile page writes server text as HTML", () => {
	const files = fs.readdirSync(path.join(SRC, "js/pages/profile")).filter((file) => file.endsWith(".js"));
	assert.ok(files.length >= 4); // index, chart, gauntlets, text
	for (const file of files) {
		assert.doesNotMatch(readSrc(`js/pages/profile/${file}`), /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|createContextualFragment|document\.write/, file);
	}
});

test("an opponent who was deleted or has no name left is not linked", () => {
	const element = (tag) => ({ tag, children: [], append(...items) { this.children.push(...items); }, setAttribute() {} });
	const { resultMark } = require("../../src/js/pages/profile/text.js");
	const gameRow = gameRowFn;
	const row = (game) => {
		return gameRow({ createElement: element }, t, resultMark, () => "Won", () => "", () => "vs Friend", game, {}).children[0];
	};
	const links = (item) => typeof item == "object" && (item.tag == "a" || item.children.some(links));
	const game = { game_id: "g1", mode: "chess", ai: false, can_open: false, can_replay: false };
	assert.ok(row({ ...game, opponent_name: "Bob" }).children.some(links)); // A NAMED FRIEND IS LINKED
	assert.ok(!row({ ...game, opponent_name: null }).children.some(links));
	assert.ok(!row({ ...game, opponent_name: "Deleted player" }).children.some(links));
});

/* ---------------------------------------------------------------- */
// loadProfile on stubs: own profile, someone else's, missing & no answer
/* ---------------------------------------------------------------- */

const { gauntletSections } = require("../../src/js/pages/profile/gauntlets.js");

/** loadProfile, showMissing & watchLink run together on stub elements, with the page's HTML starting state (Challenge's row hidden) */
function profilePage(answer) {
	const calls = [];
	const stub = () => ({ hidden: true, innerText: "", href: "" });
	const page = { profileTitle: stub(), profileActions: stub(), profileBoxes: stub(), signedInAs: stub(), challengeLink: stub(), watchButton: stub(), recentGauntlets: stub() };
	const { loadProfile } = runFunctions(source, ["loadProfile", "showMissing", "watchLink"], {
		...page, t, gauntletSections, USER_URL: "/api/user", NOT_FOUND: source.match(/const NOT_FOUND = "(.*)";/)[1], USERNAME: null, BLOCKED: false, document: {},
		getProfile: async (url, username) => { calls.push(`getProfile ${username}`); return answer; },
		botLevels: async () => ({}), chartOffset: () => 0, showRating() {}, drawRecord() {}, drawChart() {}, listRecentGames() {}, showFeatured() {},
		listGauntlets: async () => { calls.push("listGauntlets"); }, drawBlockButton: () => { calls.push("drawBlockButton"); }, drawFriendButton: async () => { calls.push("drawFriendButton"); },
	});
	return { loadProfile, page, calls };
}
const profile = (fields) => ({ status: 200, username: "Bob B", rating: { rating: 1500, provisional: true, rated_games: 0 }, rating_history: [], ...fields });

test("your own profile hides Challenge and the friend button", async () => {
	const { loadProfile, page, calls } = profilePage(profile({ is_me: true }));
	await loadProfile("bob b");
	assert.equal(page.profileTitle.innerText, "Bob B");
	assert.equal(page.profileBoxes.hidden, false);
	assert.equal(page.signedInAs.hidden, false);
	assert.equal(page.profileActions.hidden, true);
	assert.equal(page.challengeLink.href, "");
	assert.deepEqual(calls, ["getProfile bob b", "listGauntlets"]); // NO FRIEND OR BLOCK BUTTON DRAWN
});

test("someone else's profile shows Challenge for them and the friend button", async () => {
	const { loadProfile, page, calls } = profilePage(profile({ is_me: false }));
	await loadProfile("bob b");
	assert.equal(page.profileActions.hidden, false);
	assert.equal(page.signedInAs.hidden, true);
	assert.equal(page.challengeLink.href, "/friends?challenge=Bob%20B");
	assert.equal(page.watchButton.hidden, true); // NO watch_game_id
	assert.deepEqual(calls, ["getProfile bob b", "drawBlockButton", "drawFriendButton"]);
});

test("a missing player says no player has that username, no answer says the profile couldn't load", async () => {
	for (const [answer, text] of [[{ status: 404 }, "No player has that username"], [{ status: 500 }, "Couldn't load this profile. Try again."], [undefined, "Couldn't load this profile. Try again."]]) {
		const { loadProfile, page } = profilePage(answer);
		await loadProfile("ghost");
		assert.equal(page.profileTitle.innerText, text);
		assert.equal(page.profileBoxes.hidden, true);
		assert.equal(page.profileActions.hidden, true);
	}
	const empty = profilePage(profile({}));
	await empty.loadProfile(""); // /u/ WITH NO NAME, OR A BROKEN % SEQUENCE
	assert.equal(empty.page.profileTitle.innerText, "No player has that username");
	assert.deepEqual(empty.calls, []);
});

test("the rating reads 1431? while provisional and 1431 after", () => {
	const history = [{ at: 0, rating: 1500 }];
	assert.equal(rating(history, true, true).ratingNumber.textContent, "1431?");
	assert.equal(rating(history, true, false).ratingNumber.textContent, "1431");
});

test("a row with can_replay links to its replay, a row without it is plain", () => {
	const replay = gameRow({ game_id: "g 1", ai: true, player_color: "b", winner: "b", reason: "resign", can_replay: true });
	assert.equal(replay.tag, "a");
	assert.equal(replay.href, "/replay/g%201");
	const plain = gameRow({ game_id: "g 1", ai: true, player_color: "b", winner: "b", reason: "resign", can_replay: false, can_open: false });
	assert.equal(plain.tag, "div");
	assert.equal(plain.className, "gameRow");
	assert.equal(plain.href, undefined);
});
