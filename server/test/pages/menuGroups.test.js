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
const template = require("lodash/template");
const { siteBar, siteMenuFoot, boardBar } = require(path.join(client, "src/js/pages/utils/siteBar.js"));

// Each page's build values, read from webpack.config.js's templateParameters so this table can't drift: [signedIn, current]
const PAGE_PARAMS = Object.fromEntries(require(path.join(client, "webpack.config.js"))({}, { mode: "development" }).plugins
	.filter((plugin) => plugin.userOptions?.templateParameters?.siteBar && !plugin.userOptions.filename.includes("-signed-in")) // THE BOARD PAGES GET boardBar, NOT THE SITE BAR
	.map((plugin) => [plugin.userOptions.filename.replace(/\.html$/, ""), [plugin.userOptions.templateParameters.signedIn, plugin.userOptions.templateParameters.current]]));
/** The page's template rendered as webpack builds it (signedIn defaults to the page's own build) */
function render(page, signedIn = (PAGE_PARAMS[page] || [false])[0]) {
	const current = (PAGE_PARAMS[page] || [])[1] ?? null;
	return template(fs.readFileSync(pageFile(page), "utf8"))({ process, htmlWebpackPlugin: {}, siteBar, siteMenuFoot, boardBar, signedIn, current });
}

/** The menu's groups: [[label, [every item's words or id]]] */
function menuGroups(page, signedIn) {
	const html = render(page, signedIn);
	const list = html.match(/<div id="menuButtonList">([\s\S]*?)<\/div>/)[1];
	return [...list.matchAll(/<ul role="group" aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/ul>/g)].map(([, label, items]) => [
		label,
		[...items.matchAll(/<li[^>]*><(?:a|button)[^>]*>([^<]+)</g)].map((item) => item[1]),
	]);
}

describe("the menus' groups", () => {
	const HELP = ["Help", ["Rules of chess"]]; // siteMenuFoot ENDS EVERY REGULAR PAGE'S MENU
	const MORE = ["More", ["Analysis", "Leaderboard", "Experimental"]]; // siteMenuFoot, SIGNED IN ONLY: CHESS CARDS NEEDS AN ACCOUNT
	const expected = {
		play: [
			["Current game", ["Resume"]],
			["Game actions", ["Hint", "Takeback", "Offer Draw", "Type a Move", "Chat", "Monitor"]],
			["View", ["Turn Sound: Off", "Flip Board", "View: 3D", "Reset View", "Turn Auto Lean: On", "Status Display: Effects", "Turn Eval Bar: On", "Download PGN", "Copy Watch Link"]],
			["End the game", ["Restart", "Cancel", "Review", "Replay"]],
			["Navigation", ["Home", "Analysis", "Leaderboard", "Settings"]],
			["Account", ["Exit"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
		],
		home: [
			["On this page", ["Open games", "Recent games"]],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		guest: [
			["On this page", ["Play the AI"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			HELP,
		],
		settings: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		profile: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		friends: [
			["On this page", ["Waiting on you", "Your friends", "Challenge"]],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		leaderboard: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		live: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		login: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			HELP,
		],
		signup: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			HELP,
		],
		privacy: [
			["Settings", []],
			["Legal", ["Terms", "Licenses"]],
			HELP,
		],
		terms: [
			["Settings", []],
			["Legal", ["Privacy", "Licenses"]],
			HELP,
		],
		licenses: [
			["Settings", []],
			["Legal", ["Privacy", "Terms"]],
			HELP,
		],
		join: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		unsubscribe: [
			["Settings", []],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			HELP,
		],
		experimental: [
			["Settings", []],
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
		reports: [
			["Account", ["Sign out"]],
			["Legal", ["Privacy", "Terms", "Licenses"]],
			MORE,
			HELP,
		],
	};

	for (const [page, groups] of Object.entries(expected)) {
		test(`${page} has its groups in order`, () => {
			assert.deepEqual(menuGroups(page), groups);
		});
	}

	// THE LEGAL PAGES ARE ALSO BUILT SIGNED IN (privacy-signed-in.html …): THEIR MENU GAINS Sign out BEFORE Legal
	for (const page of ["privacy", "terms", "licenses"]) {
		test(`${page} signed in adds the Account group`, () => {
			const groups = menuGroups(page, true);
			assert.deepEqual(groups.map(([label]) => label), ["Settings", "Account", "Legal", "More", "Help"]);
			assert.deepEqual(groups[1], ["Account", ["Sign out"]]);
		});
	}

	test("unsubscribe has no Account group even if rendered signed in", () => {
		assert.ok(!menuGroups("unsubscribe", true).some(([label]) => label == "Account"));
	});
});

describe("the regular pages' generated site bar", () => {
	for (const page of Object.keys(PAGE_PARAMS)) {
		test(`${page} opens its body with the generated bar, marks its main & its Legal group`, () => {
			const raw = fs.readFileSync(pageFile(page), "utf8");
			assert.match(raw, /<body id="body">\n\t<%= siteBar\(\{ signedIn, current \}\) %>\n\t<nav id="menuContainer"/);
			assert.doesNotMatch(raw, /<header/);
			assert.match(raw, /<main class="page( \w+)*" id="content">/); // A PAGE MAY ADD ITS OWN CLASS (SETTINGS: settingsPage)
			assert.match(raw, /<ul role="group" aria-label="Legal" class="menuLegal">/);
			assert.match(raw, /\t\t\t<%= siteMenuFoot\(\{ signedIn \}\) %>\n\t\t<\/div>\n\t<\/nav>/);
			assert.doesNotMatch(raw, /href="\/settings">Settings</); // SETTINGS IS IN THE BAR NOW
			assert.doesNotMatch(raw, />Logout</);
			const html = render(page);
			assert.equal((html.match(/<header class="siteBar">/g) || []).length, 1);
			assert.match(html, /<body id="body">\n\t<a class="skipLink" href="#content">/);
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

	test("the built board page has one bar with one menu button and one set of site links, straight in the body before the menu", () => {
		for (const page of ["play"]) {
			const html = render(page);
			assert.equal(html.match(/id="optBtn"/g).length, 1);
			assert.equal(html.match(/id="boardTabs"/g).length, 1);
			assert.equal(html.match(/<header class="boardBar">/g).length, 1);
			assert.doesNotMatch(html, /class="siteBar"/, "never the site page's class: it tells a site page from a board page");
			assert.match(html, /<button id="monitorStop"[^>]*><\/button>[\s\S]{0,400}?\n\t<header class="boardBar">[\s\S]*?\n\t<\/header>\s*<nav id="menuContainer"/, "one tab in: a direct child of body (the page's loading fade is on body's children)");
		}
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

	const titles = { play: "Chess", join: "Join game", home: "Home", guest: "Home", settings: "Settings", profile: "Profile", leaderboard: "Leaderboard", friends: "Friends", login: "Login/Signup", signup: "Login/Signup", privacy: "Privacy", terms: "Terms" };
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

	test("scrolling the menu doesn't scroll the page, & a short screen tightens the sidebar, its buttons still 44px", () => {
		assert.match(css, /overscroll-behavior: contain/);
		const short = css.match(/@media \(max-height: 500px\) \{[^\n]*\n([\s\S]*?)\n\}/)[1];
		assert.match(short, /body:has\(\.siteBar\) #menuContainer #menuButtonList ul \{\s*gap: 4px;/);
		assert.match(short, /body:has\(\.siteBar\) #menuContainer \.menuButton \{\s*min-height: 44px;/);
	});
});
