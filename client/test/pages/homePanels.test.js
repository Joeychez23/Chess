/*
 *  homePanels.test.js  --  chess frontend tests
 *	Home's figures strip, Recent results, Puzzles panel & leaderboard top three (client/src/js/pages/home/panels.js).
 *	The DOM & fetch are stubbed by hand
 *
 */

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

/** A bare element: text, attributes, children, listeners & click() */
function element(tag) {
	const listeners = {};
	const attributes = {};
	return {
		tag, textContent: "", innerText: "", className: "", href: "", children: [], hidden: false,
		setAttribute: (name, value) => { attributes[name] = String(value); },
		getAttribute: (name) => attributes[name] ?? null,
		addEventListener: (type, listener) => { listeners[type] = listener; },
		append(...children) { this.children.push(...children); },
		replaceChildren(...children) { this.children = children; },
		querySelector(selector) { return all(this).slice(1).find((node) => node.tag === selector) || null; },
		click: () => listeners.click?.(),
		set innerHTML(_) { throw new Error("innerHTML used"); }
	};
}
const all = (node) => [node, ...node.children.flatMap(all)];
const text = (node) => all(node).map((each) => each.textContent || each.innerText).join(" ");

let page;
beforeEach(() => {
	page = {};
	for (const id of ["figTurn", "figInvites", "figRating", "figPuzzles", "figFriends"]) {
		page[id] = element("a");
		page[id].append(element("b"), element("span"));
	}
	for (const id of ["resultsList", "topThreeList", "pzRating", "pzAttempts"]) { page[id] = element(id === "resultsList" ? "ul" : id === "topThreeList" ? "ol" : "p"); }
	page.topThree = element("section");
	page.topThree.hidden = true;
	page.pzAttempts.hidden = true;
	put("document", { getElementById: (id) => page[id] || null, createElement: (tag) => element(tag) });
});

// continue.js & siteNav.js mix require() into ES modules (webpack allows it). Both sit two folders under src/js, so one
// require anchored in pages/home resolves their paths
put("require", require("node:module").createRequire(require.resolve("../../src/js/pages/home/panels.js")));
const panels = require("../../src/js/pages/home/panels.js");
const closed = (game) => ({ game_id: "g1", mode: "standard", reason: "checkmate", winner: "white", player_color: "white", ai: false, opponent_name: "Ada", ...game });

test("a draw is D, a win W, a loss L", () => {
	const [draw, win, loss] = panels.recentResults([closed({ winner: "draw" }), closed({}), closed({ winner: "black" })]);
	assert.equal(draw.mark, "D");
	assert.equal(win.mark, "W");
	assert.equal(loss.mark, "L");
	assert.equal(win.reviewHref, "/replay/g1?review=1");
	assert.equal(win.rematchName, "Ada");
});

test("an aborted game is A, with no review and no rematch", () => {
	const [row] = panels.recentResults([closed({ reason: "abort", winner: null })]);
	assert.equal(row.mark, "A");
	assert.equal(row.reviewHref, null);
	assert.equal(row.rematchName, null);
});

test("an AI win offers no rematch; a card game no review and no rematch", () => {
	const [ai, cards] = panels.recentResults([closed({ ai: true, opponent_name: undefined }), closed({ mode: "cards", game_id: "c 1" })]);
	assert.equal(ai.mark, "W");
	assert.equal(ai.rematchName, null);
	assert.equal(cards.reviewHref, null);
	assert.equal(cards.rematchName, null);
});

test("Recent results keeps the first three", () => {
	const five = [1, 2, 3, 4, 5].map((n) => closed({ game_id: `g${n}` }));
	assert.deepEqual(panels.recentResults(five).map((row) => row.gameId), ["g1", "g2", "g3"]);
	assert.deepEqual(panels.recentResults(undefined), []);
});

test("showResults draws the rows as text, and Rematch passes the opponent's name", () => {
	const named = [];
	const rows = panels.recentResults([closed({}), closed({ game_id: "g2", ai: true, winner: "draw" })]);
	panels.showResults(rows, { titleFor: (row) => `vs <b>${row.gameId}</b>`, onRematch: (name) => named.push(name) });
	const items = page.resultsList.children;
	assert.equal(items.length, 2);
	assert.match(text(items[0]), /vs <b>g1<\/b>/);
	const review = all(items[0]).find((node) => node.tag === "a" && node.className === "btn");
	assert.equal(review.href, "/replay/g1?review=1");
	const rematch = all(items[0]).filter((node) => node.tag === "button");
	assert.equal(rematch.length, 1);
	rematch[0].click();
	assert.deepEqual(named, ["Ada"]);
	assert.equal(all(items[1]).filter((node) => node.tag === "button").length, 0); // AN AI GAME: NO REMATCH
});

test("topThreeRows: the top three, plus your own row when you are below them", () => {
	const players = Array.from({ length: 50 }, (_, i) => ({ rank: i + 1, username: `p${i + 1}`, rating: 2000 - i, rated_games: 20 }));
	assert.deepEqual(panels.topThreeRows(players, "P41").map((row) => row.rank), [1, 2, 3, 41]);
	assert.deepEqual(panels.topThreeRows(players, "p2").map((row) => row.rank), [1, 2, 3]);
	assert.deepEqual(panels.topThreeRows(players, null).map((row) => row.rank), [1, 2, 3]);
});

test("loadTopThree with a failing request resolves and leaves the panel hidden", async () => {
	put("fetch", async () => { throw new Error("offline"); });
	await panels.loadTopThree("/api/user", "Bob");
	assert.equal(page.topThree.hidden, true);
	put("fetch", async () => ({ status: 200, json: async () => ({ status: 200, players: [] }) }));
	await panels.loadTopThree("/api/user", "Bob");
	assert.equal(page.topThree.hidden, true); // AN EMPTY LIST TOO
});

test("loadTopThree fills the list and shows the panel", async () => {
	let asked;
	put("fetch", async (url) => { asked = url; return { status: 200, json: async () => ({ status: 200, players: [{ rank: 1, username: "Ada", rating: 1700, rated_games: 30 }, { rank: 2, username: "Bob", rating: 1600, rated_games: 12 }] }) }; });
	await panels.loadTopThree("/api/user", "bob");
	assert.equal(asked, "/api/user/leaderboard");
	assert.equal(page.topThree.hidden, false);
	assert.equal(page.topThreeList.children.length, 2);
	const own = all(page.topThreeList.children[1]).find((node) => node.tag === "a");
	assert.equal(own.href, "/u/Bob");
	assert.equal(own.getAttribute("aria-current"), "true");
	assert.match(text(page.topThreeList.children[0]), /Ada/);
});

test("figureValues with no data gives 0 counts and dash ratings", () => {
	assert.deepEqual(panels.figureValues({}), { turn: "0", invites: "0", rating: "—", puzzles: "—", friends: "0" });
});

test("figureValues counts your turns, invites, friends online and shows provisional ratings", () => {
	const fulls = { a: { ai: true }, b: { game_board: "8/8/8/8/8/8/8/8 w - - 0 5", player_color: "b" }, c: null };
	const gameData = { rating: { rating: 1412, provisional: true }, puzzle_rating: { rating: 1530, provisional: false, attempts: 4 }, received_invites: [{}, {}], open_game_list: [{}] };
	const friendData = { status: 200, friends: [{ online: true }, { online: false }] };
	const values = panels.figureValues({ gameData, friendData, fulls });
	assert.deepEqual(values, { turn: "1", invites: "2", rating: "1412?", puzzles: "1530", friends: "1" });
});

test("showFigures fills each figure and links the rating to the profile", () => {
	panels.showFigures({ turn: "1", invites: "2", rating: "1412?", puzzles: "—", friends: "3" }, { profileHref: "/u/Bob" });
	assert.equal(page.figTurn.querySelector("b").textContent, "1");
	assert.equal(page.figInvites.querySelector("b").textContent, "2");
	assert.equal(page.figRating.querySelector("b").textContent, "1412?");
	assert.equal(page.figPuzzles.querySelector("b").textContent, "—");
	assert.equal(page.figFriends.querySelector("b").textContent, "3");
	assert.equal(page.figRating.href, "/u/Bob");
});

test("showPuzzlePanel shows a provisional rating and the attempts, or a dash with attempts hidden", () => {
	panels.showPuzzlePanel({ rating: 1480, provisional: true, attempts: 3 });
	assert.equal(page.pzRating.textContent, "1480?");
	assert.equal(page.pzAttempts.hidden, false);
	assert.match(page.pzAttempts.textContent, /3/);
	panels.showPuzzlePanel(undefined);
	assert.equal(page.pzRating.textContent, "—");
	assert.equal(page.pzAttempts.hidden, true);
});

test("each Recent results row links its game: a card game to its page, any other to its replay", () => {
	const [normal, cards] = panels.recentResults([closed({}), closed({ mode: "cards", game_id: "c 1" })]);
	assert.equal(normal.href, "/replay/g1");
	assert.equal(cards.href, "/play/c%201");
	panels.showResults([normal, cards], { titleFor: (row) => `vs ${row.gameId}` });
	const titles = page.resultsList.children.map((item) => all(item).find((node) => node.className === "resTitle"));
	assert.deepEqual(titles.map((title) => [title.tag, title.href, title.innerText]), [["a", "/replay/g1", "vs g1"], ["a", "/play/c%201", "vs c 1"]]);
});

test("Review's accessible name is the translated review sentence with the opponent, not the title", () => {
	panels.showResults(panels.recentResults([closed({})]), { titleFor: () => "vs Ada // Checkmate", opponentFor: () => "vs Ada" });
	const review = all(page.resultsList.children[0]).find((node) => node.tag === "a" && node.className === "btn");
	assert.equal(review.getAttribute("aria-label"), "Review the game against vs Ada");
});

test("loadTopThree resolves with the panel hidden when the leaderboard is malformed", async () => {
	put("fetch", async () => ({ status: 200, json: async () => ({ status: 200, players: {} }) }));
	await panels.loadTopThree("/api/user", "Bob");
	assert.equal(page.topThree.hidden, true);
});

test("loadTopThree hides a panel it showed before when a later request fails", async () => {
	put("fetch", async () => ({ status: 200, json: async () => ({ status: 200, players: [{ rank: 1, username: "Ada", rating: 1700, rated_games: 30 }] }) }));
	await panels.loadTopThree("/api/user", "Bob");
	assert.equal(page.topThree.hidden, false);
	put("fetch", async () => ({ status: 429, json: async () => ({ status: 429 }) }));
	await panels.loadTopThree("/api/user", "Bob");
	assert.equal(page.topThree.hidden, true);
});
