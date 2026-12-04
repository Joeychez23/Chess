/*
 *  siteNav.test.js  --  chess frontend
 *	The site's links
 *	The one list of links every non-board page draws into its menu, the counts beside Games & Friends, with no browser
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src/js");

/**
 * @description A small stand-in for the DOM: elements with children, attributes, a classList, a dataset & ".class" lookups
 */
class El {
	constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.className = ""; this.hidden = false; this.text = ""; }
	get classList() { const el = this; return { add(...c) { el.className = [el.className, ...c].join(" ").trim(); }, contains(c) { return el.className.split(" ").includes(c); } }; }
	set id(v) { this.attrs.id = v; }
	get id() { return this.attrs.id; }
	set href(v) { this.attrs.href = v; }
	get href() { return this.attrs.href; }
	setAttribute(k, v) { this.attrs[k] = String(v); }
	getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
	append(...nodes) { for (const n of nodes) { if (n instanceof El) { n.parentElement = this; } this.children.push(typeof n == "string" ? { text: n } : n); } }
	appendChild(n) { this.append(n); return n; }
	replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
	set textContent(v) { this.text = v; this.children = []; }
	get textContent() { return this.text + this.children.map((c) => c.textContent ?? c.text).join(""); }
	walk() { return this.children.filter((c) => c instanceof El).flatMap((c) => [c, ...c.walk()]); }
	querySelectorAll(sel) { return this.walk().filter((el) => el.classList.contains(sel.slice(1))); }
	querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

/**
 * @description Runs siteNav.js on the stand-in DOM, with t() as the English text and stubbed requests
 * @param  {[object]} stubs [{ getUserGameData, getFriends }]
 * @return {[object]} nav [the module's exports, plus body & list]
 */
function loadNav(stubs = {}) {
	const body = new El("body");
	const list = new El("div");
	list.id = "menuButtonList";
	body.append(list);
	const document = { body, createElement: (tag) => new El(tag), getElementById: (id) => (id == "menuButtonList" ? list : body.walk().find((el) => el.id == id) || null), querySelectorAll: (sel) => body.querySelectorAll(sel), querySelector: (sel) => body.querySelector(sel) };
	const modules = {
		"../../i18n/index.js": { t: (text, vars = {}) => text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) },
		"../../gameplay/validate/index.js": { getUserGameData: stubs.getUserGameData || (async () => ({})), getFriends: stubs.getFriends || (async () => ({})) },
	};
	const source = fs.readFileSync(path.join(SRC, "pages/utils/siteNav.js"), "utf8").replace(/^export /gm, "");
	const exported = new Function("require", "document", `${source}\nreturn { SITE_LINKS, GUEST_LINKS, siteLinks, navCounts, renderSiteNav, setNavCounts, loadNavCounts, fillSiteNav };`)((name) => modules[name], document);
	return { ...exported, body, list };
}

const navLinks = (nav) => nav.list.children[0].querySelectorAll(".menuButton");

test("the site links, in order, with their addresses", () => {
	const { SITE_LINKS } = loadNav();
	assert.deepEqual(SITE_LINKS.map((l) => [l.key, l.href, l.text]), [
		["home", "/", "Home"], ["games", "/#games", "Games"], ["puzzles", "/puzzles", "Puzzles"], ["analysis", "/analysis", "Analysis"],
		["friends", "/#friends", "Friends"], ["leaderboard", "/leaderboard", "Leaderboard"], ["watch", "/live", "Watch"], ["experimental", "/#experimental", "Experimental"],
	]);
	assert.deepEqual(SITE_LINKS.filter((l) => l.count).map((l) => l.count), ["games", "friends"]);
	assert.deepEqual(SITE_LINKS.filter((l) => l.gold).map((l) => l.key), ["experimental"]);
});

test("signed out, the links are Home, Puzzles & Analysis", () => {
	const { siteLinks, SITE_LINKS } = loadNav();
	assert.deepEqual(siteLinks({ signedIn: false }).map((l) => l.key), ["home", "puzzles", "analysis"]);
	assert.equal(siteLinks({ signedIn: true }), SITE_LINKS);
});

test("counts are open games plus invites, and friends online", () => {
	const { navCounts } = loadNav();
	assert.deepEqual(navCounts({ open_game_list: [{}, {}] }, { status: 200, friends: [{ online: true }, { online: false }] }), { games: 2, friends: 1 });
	assert.deepEqual(navCounts({ open_game_list: [{}], received_invites: [{}, {}] }, { status: 500, friends: [{ online: true }] }), { games: 3, friends: 0 });
});

test("missing data counts 0", () => {
	const { navCounts } = loadNav();
	assert.deepEqual(navCounts(null, null), { games: 0, friends: 0 });
	assert.deepEqual(navCounts(undefined, { status: 200 }), { games: 0, friends: 0 });
});

test("the menu has Navigation, Account & Legal groups; the current page is marked", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "puzzles" });
	assert.deepEqual(nav.list.children.map((g) => [g.tagName, g.getAttribute("role"), g.getAttribute("aria-label")]), [["UL", "group", "Navigation"], ["UL", "group", "Account"], ["UL", "group", "Legal"]]);
	const links = navLinks(nav);
	assert.deepEqual(links.map((a) => a.dataset.nav), ["home", "games", "puzzles", "analysis", "friends", "leaderboard", "watch", "experimental"]);
	assert.equal(links[0].querySelector(".navNo").textContent, "No. 01");
	assert.equal(links[0].querySelector(".navNo").getAttribute("aria-hidden"), "true");
	assert.equal(links[7].querySelector(".navNo").textContent, "No. 08");
	assert.equal(links[1].textContent, "No. 02Games");
	assert.equal(links[1].querySelector(".navCount").hidden, true);
	assert.deepEqual(links.map((a) => a.getAttribute("aria-current")), [null, null, "page", null, null, null, null, null]);
	assert.deepEqual(links.filter((a) => a.classList.contains("navGold")).map((a) => a.dataset.nav), ["experimental"]);
	assert.equal(nav.list.children[2].querySelectorAll(".menuButton").map((a) => a.href).join(" "), "/privacy /terms /licenses");
});

test("signed in, Account has the profile, Settings, the language button & Logout", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: true, username: "a/b", current: "home" });
	const account = nav.list.children[1].querySelectorAll(".menuButton");
	assert.equal(account[0].id, "menuProfile");
	assert.equal(account[0].href, "/u/a%2Fb");
	assert.equal(account[0].textContent, "a/b", "the profile item names the player");
	assert.equal(account[1].href, "/settings");
	assert.equal(account[2].tagName, "BUTTON");
	assert.equal(account[2].id, "langBtn");
	assert.equal(account[2].getAttribute("translate"), "no");
	assert.ok(account[3].classList.contains("logoutBtn"));
	assert.equal(account[3].tagName, "BUTTON");
});

test("signed in without a username, the profile goes to Settings", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: true, current: "home" });
	assert.equal(nav.list.children[1].querySelector(".menuButton").href, "/settings");
});

test("signed out, Account is the language button & Sign in, and only the guest links show", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: false, current: "analysis" });
	assert.deepEqual(navLinks(nav).map((a) => a.dataset.nav), ["home", "puzzles", "analysis"]);
	const account = nav.list.children[1].querySelectorAll(".menuButton");
	assert.deepEqual(account.map((a) => [a.tagName, a.id, a.getAttribute("type") ?? a.type, a.getAttribute("translate")]), [["BUTTON", "langBtn", "button", "no"], ["A", undefined, undefined, null]]);
	assert.deepEqual([account[1].href, account[1].textContent], ["/login", "Sign in"]);
});

test("drawing the menu twice leaves one footer, with the three legal links", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "home" });
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "home" });
	const feet = nav.body.children.filter((c) => c.classList && c.classList.contains("siteFoot"));
	assert.equal(feet.length, 1);
	assert.equal(feet[0].tagName, "FOOTER");
	assert.deepEqual(feet[0].walk().filter((el) => el.tagName == "A").map((a) => a.href), ["/privacy", "/terms", "/licenses"]);
	assert.equal(nav.list.children.length, 3);
});

test("counts show above 0 and hide at 0", () => {
	const nav = loadNav();
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "home" });
	nav.setNavCounts({ games: 3, friends: 0 });
	const count = (key) => navLinks(nav).find((a) => a.dataset.nav == key).querySelector(".navCount");
	assert.equal(count("games").hidden, false);
	assert.equal(count("games").textContent, "3");
	assert.equal(count("friends").hidden, true);
	nav.setNavCounts({ games: 0, friends: 2 });
	assert.equal(count("games").hidden, true);
	assert.equal(count("friends").hidden, false);
	assert.equal(count("friends").textContent, "2");
});

test("loadNavCounts asks for games & friends and fills the counts", async () => {
	const asked = [];
	const nav = loadNav({
		getUserGameData: async (url, id) => { asked.push([url, id]); return { open_game_list: [{}], received_invites: [{}] }; },
		getFriends: async (url) => { asked.push([url]); return { status: 200, friends: [{ online: true }] }; },
	});
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "home" });
	await nav.loadNavCounts({ chessUrl: "/api/chess", userUrl: "/api/user", playerId: "p1" });
	assert.deepEqual(asked, [["/api/chess", "p1"], ["/api/user"]]);
	assert.equal(navLinks(nav)[1].querySelector(".navCount").textContent, "2");
	assert.equal(navLinks(nav)[4].querySelector(".navCount").textContent, "1");
});

test("loadNavCounts with a failing request resolves and leaves the counts hidden", async () => {
	const nav = loadNav({ getUserGameData: () => Promise.reject(new Error("offline")), getFriends: () => Promise.reject(new Error("offline")) });
	nav.renderSiteNav({ signedIn: true, username: "joe", current: "home" });
	await assert.doesNotReject(nav.loadNavCounts({ chessUrl: "/api/chess", userUrl: "/api/user", playerId: "p1" }));
	assert.ok(navLinks(nav).every((a) => a.querySelector(".navCount").hidden));
});

/**
 * @description A signed in menu with request stubs that note what was asked
 * @return {[object]} { nav, asked }
 */
function signedInNav() {
	const asked = [];
	const nav = loadNav({
		getUserGameData: async (url, id) => { asked.push([url, id]); return { open_game_list: [{}, {}] }; },
		getFriends: async (url) => { asked.push([url]); return { status: 200, friends: [{ online: true }] }; },
	});
	nav.renderSiteNav({ signedIn: true, current: "watch" });
	return { nav, asked };
}

test("fillSiteNav names the profile item as text, links it encoded, and asks for the counts with the player's id", async () => {
	const { nav, asked } = signedInNav();
	await nav.fillSiteNav({ username: "al ice/<b>?", userId: "auth0|p9" });
	const profile = nav.list.children[1].querySelector(".menuButton");
	assert.equal(profile.href, "/u/al%20ice%2F%3Cb%3E%3F");
	assert.equal(profile.textContent, "al ice/<b>?");
	assert.equal(profile.children.length, 0, "the name is text, never markup");
	assert.deepEqual(asked, [["/api/chess", "p9"], ["/api/user"]]);
	assert.equal(navLinks(nav)[1].querySelector(".navCount").textContent, "2");
	assert.equal(navLinks(nav)[4].querySelector(".navCount").textContent, "1");
});

test("fillSiteNav without a username keeps the profile item on Settings", async () => {
	const { nav } = signedInNav();
	await nav.fillSiteNav({ userId: "auth0|p9" });
	assert.equal(nav.list.children[1].querySelector(".menuButton").href, "/settings");
});

test("fillSiteNav asks for nothing without an auth0 id, and never throws", async () => {
	for (const user of [{ username: "joe", userId: "google|x" }, { username: "joe" }, null, undefined]) {
		const { nav, asked } = signedInNav();
		await assert.doesNotReject(async () => nav.fillSiteNav(user));
		assert.deepEqual(asked, [], String(user?.userId));
		assert.ok(navLinks(nav).every((a) => a.querySelector(".navCount").hidden));
	}
});

test("fillSiteNav takes the answers the page already asked for instead of asking again", async () => {
	const { nav, asked } = signedInNav();
	await nav.fillSiteNav({ username: "joe", userId: "auth0|p9" }, { friendData: Promise.resolve({ status: 200, friends: [{ online: true }, { online: true }] }) });
	assert.deepEqual(asked, [["/api/chess", "p9"]], "only the games are asked for");
	assert.equal(navLinks(nav)[4].querySelector(".navCount").textContent, "2");
	const again = signedInNav();
	await again.nav.fillSiteNav({ userId: "auth0|p9" }, { gameData: Promise.resolve({ open_game_list: [{}] }), friendData: Promise.resolve({ status: 500 }) });
	assert.deepEqual(again.asked, []);
	assert.equal(navLinks(again.nav)[1].querySelector(".navCount").textContent, "1");
});

test("fillSiteNav with a failing answer resolves and leaves the counts hidden", async () => {
	const { nav } = signedInNav();
	await assert.doesNotReject(nav.fillSiteNav({ userId: "auth0|p9" }, { friendData: Promise.reject(new Error("offline")) }));
	assert.ok(navLinks(nav).every((a) => a.querySelector(".navCount").hidden));
});

/**
 * @description A board page's menu before siteNav draws into it: the game's own groups (play.html)
 * @return {[object]} nav [loadNav()'s, with "Current game" & "End the game" groups in the list]
 */
function boardNav() {
	const nav = loadNav();
	for (const label of ["Current game", "End the game"]) {
		const ul = new El("ul");
		ul.setAttribute("role", "group");
		ul.setAttribute("aria-label", label);
		nav.list.append(ul);
	}
	return nav;
}
const labels = (nav) => nav.list.children.map((g) => g.getAttribute("aria-label"));

test("keep: the board page's own groups stay first and the site groups follow", () => {
	const nav = boardNav();
	const own = nav.list.children.slice();
	nav.renderSiteNav({ signedIn: true, current: "analysis", keep: true });
	assert.deepEqual(labels(nav), ["Current game", "End the game", "Navigation", "Account", "Legal"]);
	assert.equal(nav.list.children[0], own[0], "the game's groups are the same elements, not copies");
	assert.equal(nav.list.children[1], own[1]);
	assert.ok(nav.list.children.slice(2).every((g) => g.dataset.siteNav !== undefined), "the site groups are marked");
	assert.ok(own.every((g) => g.dataset.siteNav === undefined));
	const links = nav.list.children[2].querySelectorAll(".menuButton");
	assert.equal(links.find((a) => a.dataset.nav == "analysis").getAttribute("aria-current"), "page");
});

test("keep: the legal links open a new tab and no footer is added", () => {
	const nav = boardNav();
	nav.renderSiteNav({ signedIn: false, keep: true });
	const legal = nav.list.children[4].querySelectorAll(".menuButton");
	assert.deepEqual(legal.map((a) => [a.href, a.getAttribute("target"), a.getAttribute("rel")]), [["/privacy", "_blank", "noopener"], ["/terms", "_blank", "noopener"], ["/licenses", "_blank", "noopener"]]);
	assert.ok(!nav.body.children.some((c) => c.classList && c.classList.contains("siteFoot")), "the Legal group stays in the dropdown");
	assert.ok(nav.list.children[2].querySelectorAll(".menuButton").every((a) => a.getAttribute("target") === null), "site links stay in the tab");
});

test("keep: drawing again replaces only the site groups and keeps the language button already filled", () => {
	const nav = boardNav();
	nav.renderSiteNav({ signedIn: false, keep: true });
	const langItem = nav.body.walk().find((el) => el.id == "langBtn").parentElement;
	langItem.hidden = true; // startLanguage hid it (Spanish off)
	nav.renderSiteNav({ signedIn: true, username: "joe", keep: true });
	assert.deepEqual(labels(nav), ["Current game", "End the game", "Navigation", "Account", "Legal"]);
	assert.equal(nav.list.children[2].querySelectorAll(".menuButton").length, 8, "the signed in links");
	const account = nav.list.children[3];
	assert.equal(account.children[2], langItem, "the same item, still hidden");
	assert.equal(account.children[2].hidden, true);
	assert.equal(nav.body.walk().filter((el) => el.id == "langBtn").length, 1);
	assert.ok(account.children[3].children[0].classList.contains("logoutBtn"));
});

test("without keep, a page's other groups are replaced as before and the site groups are marked", () => {
	const nav = boardNav();
	nav.renderSiteNav({ signedIn: false });
	assert.deepEqual(labels(nav), ["Navigation", "Account", "Legal"]);
	assert.ok(nav.list.children[2].querySelectorAll(".menuButton").every((a) => a.getAttribute("target") === null));
});
