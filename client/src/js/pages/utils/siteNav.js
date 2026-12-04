/*
 *  siteNav.js  --  chess frontend
 *	Site Links
 *	The one list of site links every page draws into its menu (a top bar at 900px & up), the Account & Legal
 *	groups, the footer's legal links, & the counts beside Games & Friends. The board pages (play.html) add them after the game's own groups
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { getUserGameData, getFriends } = require("../../gameplay/validate/index.js");
const { t } = require("../../i18n/index.js"); // The text the player reads, in the page's language

export const SITE_LINKS = [
	{ key: "home", href: "/", text: "Home" },
	{ key: "games", href: "/#games", text: "Games", count: "games" },
	{ key: "puzzles", href: "/puzzles", text: "Puzzles" },
	{ key: "analysis", href: "/analysis", text: "Analysis" },
	{ key: "friends", href: "/#friends", text: "Friends", count: "friends" },
	{ key: "leaderboard", href: "/leaderboard", text: "Leaderboard" },
	{ key: "watch", href: "/live", text: "Watch" },
	{ key: "experimental", href: "/#experimental", text: "Experimental", gold: true },
];

// Watch & Leaderboard need a session
export const GUEST_LINKS = SITE_LINKS.filter((link) => ["home", "puzzles", "analysis"].includes(link.key));

const LEGAL_LINKS = [["/privacy", "Privacy"], ["/terms", "Terms"], ["/licenses", "Licenses"]];

/* ---------------------------------------------------------------- */
// Links
/* ---------------------------------------------------------------- */

/**
 * @description The links a player sees, signed in or out
 * @param  {[object]} who [{ signedIn }]
 * @return {[array]} links [{ key, href, text, count?, gold? }]
 */
export function siteLinks({ signedIn }) {
	return signedIn ? SITE_LINKS : GUEST_LINKS;
}

/**
 * @description The numbers beside Games (open games + invites received) & Friends (friends online), 0 for missing data
 * @param  {[object]} gameData [getUserGameData()'s answer]
 * @param  {[object]} friendData [getFriends()'s answer]
 * @return {[object]} counts [{ games, friends }]
 */
export function navCounts(gameData, friendData) {
	const games = (gameData?.open_game_list?.length || 0) + (gameData?.received_invites?.length || 0);
	const friends = friendData?.status == 200 ? (friendData.friends || []).filter((friend) => friend.online === true).length : 0;
	return { games, friends };
}

/**
 * @description An element with a class & text
 */
function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) { node.className = className; }
	if (text !== undefined) { node.textContent = text; }
	return node;
}

/**
 * @description A menu item: <li> holding a link (or the element given), or the <li> given
 */
function item(child) {
	if (child.tagName == "LI") { return child; }
	const li = document.createElement("li");
	li.append(child);
	return li;
}

function link(href, text, className = "menuButton") {
	const a = el("a", className, text);
	a.href = href;
	return a;
}

function group(label, items) {
	const ul = document.createElement("ul");
	ul.setAttribute("role", "group");
	ul.setAttribute("aria-label", t(label));
	ul.append(...items.map(item));
	ul.dataset.siteNav = ""; // A board page's redraw replaces only these
	return ul;
}

/**
 * @description Fills #menuButtonList with the Navigation, Account & Legal groups, & adds the legal footer to the page once.
 * #langBtn is left empty: i18n's startPage() fills it, so this runs first.
 * keep (the board pages): the page's own groups stay & the site's groups go after them, the legal links open a new tab (the game
 * keeps running) & there is no footer. Drawn again, only the site's groups are replaced & the language item startLanguage filled is kept
 * @param  {[object]} page [{ signedIn, username, current: the key of this page's link, keep }]
 * @return {[void]}
 */
export function renderSiteNav({ signedIn, username, current, keep = false }) {
	const nav = siteLinks({ signedIn }).map((entry, n) => {
		const a = link(entry.href, "", entry.gold ? "menuButton navGold" : "menuButton");
		a.dataset.nav = entry.key;
		const count = el("span", "navCount");
		count.hidden = true;
		if (entry.count) { count.dataset.count = entry.count; }
		const no = el("span", "navNo", t("No. {n}", { n: String(n + 1).padStart(2, "0") }));
		no.setAttribute("aria-hidden", "true"); // A screen reader hears "Games", not "No. 02 Games"
		a.append(no, t(entry.text), count);
		if (entry.key == current) { a.setAttribute("aria-current", "page"); }
		return a;
	});
	let lang = keep && document.getElementById("langBtn")?.parentElement; // A redraw keeps the item startLanguage() already filled or hid
	if (!lang) {
		lang = el("button", "menuButton"); // Signed in or out: i18n's startLanguage() fills it, or hides it while Spanish is off
		lang.type = "button";
		lang.id = "langBtn";
		lang.setAttribute("translate", "no");
	}
	let account;
	if (signedIn) {
		const profile = link(username ? `/u/${encodeURIComponent(username)}` : "/settings", username || t("Profile")); // The spec: the bar names the player
		profile.id = "menuProfile"; // Without a username the item goes to /settings, where one is picked
		const logout = el("button", "menuButton logoutBtn", t("Logout"));
		logout.type = "button";
		account = [profile, link("/settings", t("Settings")), lang, logout];
	} else {
		account = [lang, link("/login", t("Sign in"))]; // The site's word for it
	}
	const legal = () => LEGAL_LINKS.map(([href, text]) => link(href, t(text)));
	const legalGroup = legal();
	if (keep) { legalGroup.forEach((a) => { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); }); }
	const groups = [group("Navigation", nav), group("Account", account), group("Legal", legalGroup)];
	const list = document.getElementById("menuButtonList");
	list.replaceChildren(...(keep ? [...list.children].filter((g) => g.dataset.siteNav === undefined) : []), ...groups);
	if (!keep && !document.querySelector(".siteFoot")) {
		const foot = el("footer", "siteFoot");
		foot.append(...legal().map((a) => { a.className = ""; return a; }));
		document.body.append(foot);
	}
}

/**
 * @description Shows each count above 0 beside its link, hides it at 0
 * @param  {[object]} counts [{ games, friends }]
 * @return {[void]}
 */
export function setNavCounts(counts) {
	for (const span of document.querySelectorAll(".navCount")) {
		const n = counts[span.dataset.count] || 0;
		span.textContent = n > 0 ? String(n) : "";
		span.hidden = !(n > 0);
	}
}

/**
 * @description Asks for the player's games & friends and fills the counts; any failure leaves them hidden, never throws
 * @param  {[object]} urls [{ chessUrl, userUrl, playerId }]
 * @return {[Promise]} done
 */
export async function loadNavCounts({ chessUrl, userUrl, playerId }, answers = {}) {
	try {
		const [gameData, friendData] = await Promise.all([answers.gameData || getUserGameData(chessUrl, playerId), answers.friendData || getFriends(userUrl)]);
		setNavCounts(navCounts(gameData, friendData));
	} catch (e) { /* the counts stay hidden */ }
}

/**
 * @description For the signed in pages that know the player only after the session check: names the profile item & fills the counts (not awaited by callers).
 * Asks for nothing without an auth0 id (no /user/undefined), & never throws
 * @param  {[object]} sessionUser [from auth.getUser(): { username, userId }]
 * @param  {[object]} answers [optional { gameData, friendData }: promises of the same requests the page already made, taken instead of asking again]
 * @return {[Promise]} done
 */
export async function fillSiteNav(sessionUser, answers = {}) {
	const profile = document.getElementById("menuProfile");
	if (profile && sessionUser?.username) {
		profile.href = `/u/${encodeURIComponent(sessionUser.username)}`;
		profile.textContent = sessionUser.username;
	}
	const playerId = String(sessionUser?.userId || "").split("auth0|")[1];
	if (playerId) { await loadNavCounts({ chessUrl: "/api/chess", userUrl: "/api/user", playerId }, answers); }
}
