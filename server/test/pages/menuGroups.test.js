/*
 *  menuGroups.test.js  --  chess server tests
 *	Every page's menu (client/src/js/pages/<page>/*.html): the groups, their order & no numbers on the buttons (nav.css)
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const client = path.join(__dirname, "../../../client");
// Each page's .html sits in its page folder (signup with login, privacy and terms with legal)
const PAGE_FOLDERS = { signup: "login", privacy: "legal", terms: "legal", licenses: "legal" };
const pageFile = (page) => path.join(client, "src/js/pages", PAGE_FOLDERS[page] || page, `${page}.html`);

/** The menu's groups: [[label, [every item's words or id]]] */
function menuGroups(page) {
	const html = fs.readFileSync(pageFile(page), "utf8");
	const list = html.match(/<div id="menuButtonList">([\s\S]*?)<\/div>/)[1];
	return [...list.matchAll(/<ul role="group" aria-label="([^"]+)">([\s\S]*?)<\/ul>/g)].map(([, label, items]) => [
		label,
		[...items.matchAll(/<li[^>]*><(?:a|button)[^>]*>([^<]+)</g)].map((item) => item[1]),
	]);
}

describe("the menus' groups", () => {
	const expected = {
		play: [
			["Current game", ["Resume"]],
			["Game actions", ["Hint", "Takeback", "Offer Draw", "Type a Move", "Chat", "Monitor"]],
			["View", ["Turn Sound: Off", "Flip Board", "View: 3D", "Reset View", "Turn Auto Lean: On", "Status Display: Effects", "Turn Eval Bar: On", "Download PGN", "Copy Watch Link"]],
			["End the game", ["Restart", "Cancel", "Review", "Replay"]],
			["Navigation", ["Home", "Analysis", "Settings"]],
			["Account", ["Exit"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		home: [
			["On this page", ["Invites", "Your games", "Finished games", "Friends"]],
			["Navigation", ["Settings"]],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		guest: [
			["On this page", ["Play the AI"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		settings: [
			["Settings", []],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		profile: [
			["Navigation", ["Settings"]],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		leaderboard: [
			["Navigation", ["Settings"]],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		live: [
			["Navigation", ["Settings"]],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		login: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		signup: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		privacy: [
			["Settings", []],
			["Legal", ["Terms", "Licenses"]],
		],
		terms: [
			["Settings", []],
			["Legal", ["Privacy", "Licenses"]],
		],
		licenses: [
			["Settings", []],
			["Legal", ["Privacy", "Terms"]],
		],
		join: [
			["Settings", []],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		unsubscribe: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		reports: [
			["Navigation", ["Settings"]],
			["Account", ["Logout"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
	};

	for (const [page, groups] of Object.entries(expected)) {
		test(`${page} has its groups in order`, () => {
			assert.deepEqual(menuGroups(page), groups);
		});
	}
});

describe("the menus' labels & link types", () => {
	const read = (file) => fs.readFileSync(/^[a-z]+\.html$/.test(file) ? pageFile(file.replace(".html", "")) : path.join(client, file), "utf8");

	test("Play's Home & Settings are links, Settings starts hidden", () => {
		const play = read("play.html");
		assert.match(play, /<li><a class="menuButton" id="optHome" href="\/">Home<\/a><\/li>/);
		assert.match(play, /<li hidden><a class="menuButton" id="optSettings" href="\/settings">Settings<\/a><\/li>/);
	});

	test("Play shows Settings to signed in players & says Login/Signup to guests", () => {
		const page = read("src/js/pages/play/index.js");
		assert.match(page, /optSettingsBtn\.parentElement\.hidden = !sessionUser/);
		assert.match(page, /sessionUser \? t\("Logout"\) : t\("Login\/Signup"\)/); // THROUGH t(): THE SAME WORDS IN ENGLISH (i18n)
	});

	test("Home, Analysis & Settings leave the game the same way, a new tab leaves it running", () => {
		assert.match(read("src/js/gameplay/index.js"), /optHomepageBtn\.addEventListener\("click", handleLeave\);\s+document\.getElementById\("optAnalysis"\)\.addEventListener\("click", handleLeave\);\s+optSettingsBtn\.addEventListener\("click", handleLeave\);/);
		const handler = read("src/js/gameplay/menu/endGame.js").match(/export function handleLeave[\s\S]*?\n}/)[0];
		assert.ok(handler.indexOf("e.metaKey") < handler.indexOf("e.preventDefault"));
		assert.ok(handler.indexOf("e.metaKey") < handler.indexOf("stopFrames"));
		assert.match(handler, /stopFrames\(\);[\s\S]*leaveGame\(\);[\s\S]*cancelRematch[\s\S]*fillThenGo\(link, link\.href\)/);
	});

	test("Replay & Review leave the game like Home, so a waiting rematch is cancelled", () => {
		const wiring = read("src/js/gameplay/index.js");
		for (const id of ["optReplay", "optReview"]) { assert.match(wiring, new RegExp(`getElementById\\("${id}"\\)\\.addEventListener\\("click", handleLeave\\)`), id); }
	});

	const titles = { play: "Chess", join: "Join game", home: "Home", guest: "Home", settings: "Settings", profile: "Profile", leaderboard: "Leaderboard", login: "Login/Signup", signup: "Login/Signup", privacy: "Privacy", terms: "Terms" };
	for (const [page, title] of Object.entries(titles)) {
		test(`${page}'s menu is titled ${title} & has no item for the page it's on`, () => {
			const html = read(`${page}.html`);
			assert.equal(html.match(/<div id="resultDisplay">([^<]*)</)[1], title);
			assert.doesNotMatch(html.match(/<nav id="menuContainer"[\s\S]*?<\/nav>/)[0], /aria-current/); // THE SITE BAR MARKS THE PAGE, THE MENU DOESN'T
		});
	}
});

describe("the menu's styles", () => {
	const css = fs.readFileSync(path.join(client, "src/css/nav.css"), "utf8");

	test("the buttons have no numbers", () => {
		assert.doesNotMatch(css, /counter-(reset|increment)|counter\(|\.menuButton[^{]*::before/);
	});

	test("scrolling the menu doesn't scroll the page, & short screens get columns", () => {
		assert.match(css, /overscroll-behavior: contain/);
		assert.match(css, /@media \(max-height: 500px\)[\s\S]*column-count: 2/);
	});
});
