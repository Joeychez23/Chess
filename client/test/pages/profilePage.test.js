// THE PROFILE PAGE ITSELF (client/src/js/pages/profile/index.js), RUN ON STUB ELEMENTS: THE FRIEND LINE, A GAME ROW, SHOW ALL,
// AN EMPTY RECORD & WHEN THE GAUNTLETS BOX SHOWS

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH
const { resultWord, recordScore, recordCounts, resultMark, formLabel } = require("../../src/js/pages/profile/text.js");
const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/profile/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];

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

const gameRow = (game) => new Function("document", "t", "resultMark", "resultWord", "reasonText", "opponentText", "game", "levels", body("gameRow"))(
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
	new Function("document", "t", "ratingCaption", "trendLine", "ratingNumber", "profileRating", "ratingCaptionLine", "ratingTrendLine", "rating", "history", "whole", body("showRating"))(
		document, t, ratingCaption, trendLine, page.ratingNumber, page.profileRating, page.ratingCaptionLine, page.ratingTrendLine, { rating: 1431, provisional, rated_games: history.length - 1 }, history, whole);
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
