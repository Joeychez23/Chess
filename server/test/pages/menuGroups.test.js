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
		], // THE SITE'S GROUPS FOLLOW, DRAWN BY renderSiteNav({ keep: true }) (THE BOARD PAGES' TEST BELOW)
	};

	for (const [page, groups] of Object.entries(expected)) {
		test(`${page} has its groups in order`, () => {
			assert.deepEqual(menuGroups(page), groups);
		});
	}

	// play.html is also served as analysis.html & puzzles.html: its game groups stay, the site's groups are added after them
	const BOARD_PAGES = { play: 'signedIn: urlSignedIn, current: watching ? "watch" : undefined, keep: true', analysis: 'signedIn: urlSignedIn, current: "analysis", keep: true', puzzles: 'signedIn: false, current: "puzzles", keep: true' };
	for (const [page, args] of Object.entries(BOARD_PAGES)) {
		test(`${page} adds the site's groups after the game's, before startLanguage, and fills them once the player is known`, () => {
			const script = fs.readFileSync(path.join(client, "src/js/pages", page, "index.js"), "utf8");
			assert.ok(script.includes(`renderSiteNav({ ${args} })`), args);
			assert.ok(script.indexOf("renderSiteNav({") < script.indexOf("startLanguage();"), "renderSiteNav draws #langBtn before startLanguage fills or hides it");
			assert.ok(script.indexOf("renderSiteNav({") < script.indexOf('require("../../gameplay/index.js")'), "and before the game's modules look for the menu's items");
			assert.match(script, /if \(sessionUser\) \{[^\n]*fillSiteNav\(sessionUser\); \}/, "a signed in player's profile item & counts");
			assert.doesNotMatch(script, /optSettings|optExit/, "the old static items are gone");
		});
	}

	test("play marks Watch as the current page only on /watch/:gameId, known before the menu is drawn", () => {
		const script = fs.readFileSync(path.join(client, "src/js/pages/play/index.js"), "utf8");
		assert.ok(script.includes('const watching = window.location.pathname.startsWith("/watch/");'));
		assert.ok(script.indexOf("const watching =") < script.indexOf("renderSiteNav({"), "watching is set before renderSiteNav reads it");
	});

	test("play.html keeps no static site items", () => {
		const html = fs.readFileSync(pageFile("play"), "utf8");
		assert.doesNotMatch(html, /id="(optHome|optAnalysis|optSettings|optExit|langBtn)"|aria-label="(Navigation|Account|Legal)"/);
	});

	// These pages draw their menu from renderSiteNav (client/src/js/pages/utils/siteNav.js, its groups are pinned in client/test/pages/siteNav.test.js)
	test("home has its groups in order from siteNav, and names the player itself", () => { // Home learns the player in startHome, so it renders with username null & names #menuProfile there
		const html = fs.readFileSync(pageFile("home"), "utf8");
		assert.match(html, /<body id="body" class="barPage">/);
		assert.match(html, /<div id="menuButtonList"><\/div>/);
		const script = fs.readFileSync(path.join(client, "src/js/pages/home/index.js"), "utf8");
		assert.ok(script.includes('renderSiteNav({ signedIn: true, username: null, current: "home" })'));
		assert.ok(script.indexOf("renderSiteNav({") < script.indexOf("startLanguage();"), "renderSiteNav draws #langBtn before startLanguage fills or hides it");
	});

	const SITE_NAV = { settings: "signedIn: true", profile: "signedIn: true", leaderboard: 'signedIn: true, current: "leaderboard"', live: 'signedIn: true, current: "watch"', reports: "signedIn: true", join: "signedIn: true",
		guest: 'signedIn: false, current: "home"', login: "signedIn: false", signup: "signedIn: false", privacy: "signedIn: false", terms: "signedIn: false", licenses: "signedIn: false", unsubscribe: "signedIn: false" };
	const SCRIPTS = { signup: "login", privacy: "legal", terms: "legal", licenses: "legal" };
	for (const [page, args] of Object.entries(SITE_NAV)) {
		test(`${page} has its groups in order from siteNav`, () => {
			const html = fs.readFileSync(pageFile(page), "utf8");
			assert.match(html, /<body id="body" class="barPage">/);
			assert.match(html, /<div id="menuButtonList"><\/div>/);
			const script = fs.readFileSync(path.join(client, "src/js/pages", SCRIPTS[page] || page, "index.js"), "utf8");
			assert.ok(script.includes(`renderSiteNav({ ${args}`), args);
			assert.ok(script.indexOf("renderSiteNav({") < script.indexOf("startLanguage();"), "renderSiteNav draws #langBtn before startLanguage fills or hides it");
			if (args.startsWith("signedIn: true")) { assert.match(script, /^\tfillSiteNav\(sessionUser[,)]/m, "a signed in page names the player & loads the counts"); }
		});
	}
});

describe("the menus' labels & link types", () => {
	const read = (file) => fs.readFileSync(/^[a-z]+\.html$/.test(file) ? pageFile(file.replace(".html", "")) : path.join(client, file), "utf8");

	test("the site's links leave the game the way Home did, Logout goes through the game's exit, a new tab leaves it running", () => {
		const wiring = read("src/js/gameplay/index.js");
		assert.match(wiring, /document\.querySelectorAll\("\[data-site-nav\] a:not\(\[target\]\)"\)\) \{ link\.addEventListener\("click", handleLeave\); \}/);
		assert.match(wiring, /document\.querySelector\("\[data-site-nav\] \.logoutBtn"\)\?\.addEventListener\("click", handleExit\)/);
		const handler = read("src/js/gameplay/menu/endGame.js").match(/export function handleLeave[\s\S]*?\n}/)[0];
		assert.ok(handler.indexOf("e.metaKey") < handler.indexOf("e.preventDefault"));
		assert.ok(handler.indexOf("e.metaKey") < handler.indexOf("stopFrames"));
		assert.match(handler, /stopFrames\(\);[\s\S]*leaveGame\(\);[\s\S]*cancelRematch[\s\S]*fillThenGo\(link, link\.href\)/);
	});

	test("the end of game group moves above the site's links", () => {
		assert.match(read("src/js/gameplay/menu/endGame.js"), /insertBefore\(group, group\.parentElement\.querySelector\("\[data-site-nav\]"\)\)/);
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
			assert.doesNotMatch(html, /aria-current/);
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
