/*
 *  boardBarMenu.test.js  --  chess frontend tests
 *	The board pages' bar & the menu (gameplay/menu/boardBar.js): what the menu's "Go to" group keeps beside the bar, the menu's title
 *	while a game is going, & which of the bar's links a member or a guest sees
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { goToItems, gameTitle, showFor, setUpBar } = require("../../src/js/gameplay/menu/boardBar.js");

test("in 3D there is no bar, so the menu keeps every page, as before", () => {
	assert.deepEqual(goToItems({ threeD: true, narrow: false, signedIn: true }), { home: true, analysis: true, leaderboard: true, settings: true, name: "Go to" });
	assert.deepEqual(goToItems({ threeD: true, narrow: false, signedIn: false }), { home: true, analysis: true, leaderboard: false, settings: false, name: "Go to" });
});

test("in 2D at 800px and up the bar holds every page and the menu repeats none", () => {
	for (const signedIn of [true, false]) {
		assert.deepEqual(goToItems({ threeD: false, narrow: false, signedIn }), { home: false, analysis: false, leaderboard: false, settings: false, name: "Go to" });
	}
});

test("under 800px the menu keeps what the four tabs have no room for, under the name More", () => {
	assert.deepEqual(goToItems({ threeD: false, narrow: true, signedIn: true }), { home: false, analysis: true, leaderboard: true, settings: false, name: "More" });
	assert.deepEqual(goToItems({ threeD: false, narrow: true, signedIn: false }), { home: false, analysis: false, leaderboard: false, settings: false, name: "More" }); // A GUEST'S ANALYSIS IS A TAB
});

test("the menu's title says who is playing, and Chess when the name isn't known", () => {
	const t = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (all, key) => vars[key]);
	assert.equal(gameTitle("Ada", t), "You vs Ada");
	assert.equal(gameTitle("", t), "Chess");
	assert.equal(gameTitle(undefined, t), "Chess");
});

test("a member sees the member's links in the bar and a guest the guest's", () => {
	const items = () => [{ dataset: { member: "" }, hidden: true }, { dataset: { guest: "" }, hidden: false }, { dataset: {}, hidden: false }];
	const member = items();
	showFor(member, true);
	assert.deepEqual(member.map((item) => item.hidden), [false, true, false]);
	const guest = items();
	showFor(guest, false);
	assert.deepEqual(guest.map((item) => item.hidden), [true, false, false]);
});

// A SMALL PAGE: THE BAR'S MEMBER & GUEST LINKS, ITS PROFILE LINK, & THE MENU'S FOUR "Go to" ITEMS IN THEIR li
function page({ withBar = true } = {}) {
	const item = (data) => ({ dataset: data, hidden: "member" in data });
	const marked = [item({ member: "" }), item({ guest: "" }), item({ member: "" })];
	const byId = { barProfile: Object.assign(marked[2], { href: "/settings" }), menuNavName: { textContent: "" } };
	for (const id of ["optHome", "optAnalysis", "optLeaderboard", "optSettings"]) { byId[id] = { parentElement: { hidden: false } }; }
	const bar = { querySelectorAll: (selector) => (selector == "[data-member], [data-guest]" ? marked : []) };
	const doc = { querySelector: (selector) => (selector == ".boardBar" && withBar ? bar : null), getElementById: (id) => byId[id] ?? null };
	const goTo = () => ({ home: !byId.optHome.parentElement.hidden, analysis: !byId.optAnalysis.parentElement.hidden,
		leaderboard: !byId.optLeaderboard.parentElement.hidden, settings: !byId.optSettings.parentElement.hidden, name: byId.menuNavName.textContent });
	return { doc, marked, byId, goTo };
}
const words = (text) => text;

test("setting up the bar gives a member the member's links and their profile link", () => {
	const { doc, marked, byId } = page();
	setUpBar({ signedIn: true, username: "ada lovelace", narrow: false }, doc, words);
	assert.deepEqual(marked.map((item) => item.hidden), [false, true, false]);
	assert.equal(byId.barProfile.href, "/u/ada%20lovelace");
});

test("setting up the bar leaves a guest the guest's links", () => {
	const { doc, marked, byId } = page();
	setUpBar({ signedIn: false, username: null, narrow: false }, doc, words);
	assert.deepEqual(marked.map((item) => item.hidden), [true, false, true]);
	assert.equal(byId.barProfile.href, "/settings");
});

test("setting up the bar shows the menu's Go to items the Go to rule keeps, in 2D wide, 2D narrow and 3D", () => {
	for (const signedIn of [true, false]) {
		for (const [threeD, narrow] of [[false, false], [false, true], [true, false]]) {
			const { doc, goTo } = page();
			setUpBar({ signedIn, username: signedIn ? "ada" : null, threeD, narrow }, doc, words);
			assert.deepEqual(goTo(), goToItems({ threeD, narrow, signedIn }), JSON.stringify({ signedIn, threeD, narrow }));
		}
	}
});

test("a page without the bar is left alone", () => {
	const { doc, marked, goTo } = page({ withBar: false });
	const before = goTo();
	assert.doesNotThrow(() => setUpBar({ signedIn: true, username: "ada", narrow: false }, doc, words));
	assert.deepEqual(marked.map((item) => item.hidden), [true, false, true]);
	assert.deepEqual(goTo(), before);
});

test("the title is only set while a game is going: a finished game keeps its result and a board that only shows a game its own title", () => {
	const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js", file), "utf8");
	const endGame = read("gameplay/menu/endGame.js");
	const setTitle = endGame.slice(endGame.indexOf("export function setGameTitle(name)"), endGame.indexOf("\n}", endGame.indexOf("export function setGameTitle(name)")));
	assert.match(setTitle, /titleName = name \|\| "";/);
	assert.match(setTitle, /if \(!game\.gameOver && !game\.readOnly\) \{ resultDisplay\.innerText = gameTitle\(titleName, t\); \}/);
	assert.match(endGame, /resultDisplay\.innerText = gameTitle\(titleName, t\); \/\/ WHO IS PLAYING/, "a restart or a rematch keeps the name");
	assert.match(read("gameplay/bots/say.js"), /setGameTitle\(bot\.name\)/, "the bot's name");
	assert.match(read("pages/play/index.js"), /if \(loaded && friendName\) \{ setGameTitle\(friendName\); \}/, "the friend's name, once the game is up");
});
