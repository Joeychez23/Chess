/*
 *  boardMenuMarkup.test.js  --  chess frontend tests
 *	The board pages' menu markup (play.html, also built as analysis & puzzles and sent for replay & watch): the hidden phone tabs,
 *	the group classes & visible group names the overlay styles, the closing hint, their Spanish & the ids other code finds,
 *	and the board's bar (pages/utils/siteBar.js boardBar) that now holds the menu button
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { SRC, readSrc } = require("../helpers/source.js");
const { stripComments } = require("../helpers/cssRules.js");

const play = readSrc("js/pages/play/play.html");
const game = require("../../src/js/i18n/es/game.json");
const menu = play.match(/<nav id="menuContainer"[\s\S]*?<\/nav>/)[0];
const list = menu.match(/<div id="menuButtonList">[\s\S]*<\/div>/)[0];

test("the menu has a hidden two-tab list, panel first", () => {
	const tabs = menu.match(/<div id="menuTabs"([^>]*)>([\s\S]*?)<\/div>/);
	assert.ok(tabs, "#menuTabs is in the menu");
	assert.match(tabs[1], /role="tablist"/);
	assert.match(tabs[1], /aria-label="Menu"/);
	assert.match(tabs[1], /\shidden(\s|$)/);
	const buttons = [...tabs[2].matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, attrs, text]) => ({
		id: attrs.match(/id="([^"]+)"/)[1], type: attrs.match(/type="([^"]+)"/)?.[1], role: attrs.match(/role="([^"]+)"/)?.[1],
		selected: attrs.match(/aria-selected="([^"]+)"/)?.[1], controls: attrs.match(/aria-controls="([^"]+)"/)?.[1], text,
	}));
	assert.deepEqual(buttons, [
		{ id: "menuPanelTab", type: "button", role: "tab", selected: "true", controls: "moveList", text: "Moves" },
		{ id: "menuListTab", type: "button", role: "tab", selected: "false", controls: "menuButtonList", text: "Menu" },
	]);
	// RIGHT AFTER THE RATING LINE, BEFORE THE BUTTON LIST
	assert.ok(menu.indexOf('id="ratingDisplay"') < menu.indexOf('id="menuTabs"'));
	assert.ok(menu.indexOf('id="menuTabs"') < menu.indexOf('id="menuButtonList"'));
});

test("the menu's groups carry their classes in order", () => {
	const groups = [...list.matchAll(/<ul\b[^>]*\bclass="(menu[A-Z]\w*)"[^>]*>/g)].map((match) => match[1]);
	assert.deepEqual(groups, ["menuGame", "menuActions", "menuView", "menuEnd", "menuNav", "menuAccount", "menuLegal"]);
	assert.equal((list.match(/<ul /g) || []).length, 7, "every group has its class");
});

test("group names are hidden from screen readers and come first in their group", () => {
	const names = [...list.matchAll(/<li class="menuGroupName"([^>]*)>([^<]*)<\/li>/g)];
	assert.deepEqual(names.map((name) => name[2]), ["This game", "View", "End the game", "Go to", "Account"]);
	for (const name of names) { assert.match(name[1], /aria-hidden="true"/); }
	for (const [group, text] of [["menuGame", "This game"], ["menuView", "View"], ["menuEnd", "End the game"], ["menuNav", "Go to"], ["menuAccount", "Account"]]) {
		const body = list.match(new RegExp(`class="${group}">([\\s\\S]*?)</ul>`))[1];
		assert.match(body.match(/<li[^>]*>([^<]*)/)[0], new RegExp(`^<li class="menuGroupName"${group == "menuNav" ? ' id="menuNavName"' : ""} aria-hidden="true">${text}$`), group); // ONLY "Go to" HAS AN id: IT IS RENAMED
	}
	assert.match(list, /aria-hidden="true">This game<\/li>\s*<li><button class="menuButton" id="optResume">/); // RESUME FOLLOWS ITS NAME
});

test("the closing hint follows the last group inside the button list", () => {
	assert.match(list, /class="menuLegal">[\s\S]*?<\/ul>\s*<p id="menuKeys">Esc or the X closes it, the game goes on underneath<\/p>\s*<\/div>$/);
});

test("every new string has a Spanish entry", () => {
	const strings = ["This game", "View", "End the game", "Go to", "Account", "Menu", "Moves", "Analysis", "Puzzle", "Esc or the X closes it, the game goes on underneath",
		"Sound", "On", "Off", "Auto lean", "Eval bar", "Status display", "Effects", "Badges", "2D", "3D"];
	assert.deepEqual(strings.filter((text) => typeof game[text] !== "string" || !game[text]), []);
	// game.json MERGES LAST (i18n/index.js): A DIFFERENT VALUE FOR A KEY ANOTHER es FILE HAS WOULD CHANGE THAT PAGE'S WORDING TOO
	const dir = path.join(SRC, "js/i18n/es");
	for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".json") && name != "game.json")) {
		const other = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
		for (const text of strings) { if (typeof other[text] == "string") { assert.equal(game[text], other[text], `${text} in ${file}`); } }
	}
});

test("the ids other code relies on are kept", () => {
	const ids = ["menuContainer", "resultDisplay", "resultReason", "ratingDisplay", "menuButtonList", "optResume", "optHint", "optTakeback",
		"optDraw", "optTypeMove", "optChat", "optChatUnread", "optMonitor", "optSound", "optFlip", "optView", "optResetView", "optAutoLean",
		"optStatusDisplay", "optEvalBar", "optPgn", "optWatchLink", "optRestart", "optCancelRematch", "optReview", "optReplay", "optHome",
		"optAnalysis", "optLeaderboard", "optSettings", "optExit", "langBtn", "menuNavName"];
	assert.deepEqual(ids.filter((id) => (play.match(new RegExp(`id="${id}"`, "g")) || []).length !== 1), []);
});

// THE ITEMS OF ONE MENU GROUP IN ORDER: THE GROUP NAME AS "name", EVERY OTHER li BY ITS CONTROL'S id
function groupItems(group) {
	const body = list.match(new RegExp(`class="${group}">([\\s\\S]*?)</ul>`))[1];
	return [...body.matchAll(/<li([^>]*)>(?:<[^>]*\bid="([^"]+)")?/g)].map(([, attrs, id]) => (/menuGroupName/.test(attrs) ? "name" : id));
}

test("the page prints the board's bar once and no longer prints the tab bar", () => {
	assert.equal(play.split("<%= boardBar(current) %>").length - 1, 1);
	assert.ok(play.indexOf("<%= boardBar(current) %>") < play.indexOf('<nav id="menuContainer"'), "the bar comes before the menu");
	assert.ok(!play.includes("boardTabs("), "no tab bar call is left");
});

test("the menu button is only in the bar", () => {
	assert.ok(!play.includes('id="optBtn"'));
});

test("the Go to group holds the four pages and can be renamed", () => {
	assert.match(list, /class="menuNav">\s*<li class="menuGroupName" id="menuNavName" aria-hidden="true">Go to<\/li>/);
	assert.deepEqual(groupItems("menuNav"), ["name", "optHome", "optAnalysis", "optLeaderboard", "optSettings"]);
	const body = list.match(/class="menuNav">([\s\S]*?)<\/ul>/)[1];
	assert.ok(!body.includes("langBtn"));
	// SAME HREFS & hidden AS BEFORE: LEADERBOARD & SETTINGS ARE FOR SIGNED IN PLAYERS
	assert.match(body, /<li><a class="menuButton" id="optHome" href="\/">Home<\/a><\/li>/);
	assert.match(body, /<li><a class="menuButton" id="optAnalysis" href="\/analysis">Analysis<\/a><\/li>/);
	assert.match(body, /<li hidden><a class="menuButton" id="optLeaderboard" href="\/leaderboard">Leaderboard<\/a><\/li>/);
	assert.match(body, /<li hidden><a class="menuButton" id="optSettings" href="\/settings">Settings<\/a><\/li>/);
});

test("the Account group has a name, the language button and Exit, in that order", () => {
	assert.match(list, /class="menuAccount">\s*<li class="menuGroupName" aria-hidden="true">Account<\/li>/);
	assert.deepEqual(groupItems("menuAccount"), ["name", "langBtn", "optExit"]);
});

test("the menu button fades in with the page in 3D too, where its bar is not a box", () => {
	// IN 3D THE BAR IS display: contents, SO ITS OPACITY HIDES NOTHING: THE BUTTON NEEDS ITS OWN. NOT ONLY WITH #board3D:
	// IT IS ADDED AFTER THE FIRST PAINT, AND THE BUTTON'S OWN TRANSITION WOULD SHOW IT FADING OUT THEN
	const style = stripComments(play.match(/<head>[\s\S]*?<style>([\s\S]*?)<\/style>/)[1]);
	const hide = style.match(/([^{}]*)\{\s*opacity:\s*0;\s*\}/);
	assert.ok(hide, "the loading rule sets opacity 0");
	const selectors = hide[1].split(",").map((selector) => selector.trim());
	assert.ok(selectors.includes("html.loadingPage body > *"));
	assert.ok(selectors.includes("html.loadingPage body > .boardBar > #optBtn"), selectors.join(" | "));
});

test("the bar is printed in the page's body between the monitor's stop and the menu, so the stop still comes before the menu button", () => {
	assert.match(play, /<button id="monitorStop"[^>]*><\/button>[^\n]*\n\s*(?:<!--[^\n]*-->\s*)?<%= boardBar\(current\) %>(?:\s*<!--[^\n]*-->)?\s*<nav id="menuContainer"/);
});
