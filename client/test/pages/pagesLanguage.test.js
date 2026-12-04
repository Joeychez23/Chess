// THE GUEST, JOIN, LEADERBOARD, LIVE, LOGIN, PROFILE, SETTINGS & UNSUBSCRIBE PAGES IN SPANISH: EACH STARTS ITS LANGUAGE FIRST & HAS THE MENU'S
// LANGUAGE BUTTON, SETTINGS TELLS THE ACCOUNT ITS LANGUAGE, & THE TEXT THE SCRIPTS WRITE READS IN SPANISH WITH NAMES AS TYPED
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");
const pages = require("../../src/js/i18n/es/pages.json");

const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const es = makeI18n({ lang: "es", words: pages, patterns: [] });

const SCRIPTS = ["guest", "join", "leaderboard", "live", "login", "profile", "settings", "unsubscribe"];
const HTML = ["guest/guest.html", "join/join.html", "leaderboard/leaderboard.html", "live/live.html", "login/login.html", "login/signup.html", "profile/profile.html", "settings/settings.html", "unsubscribe/unsubscribe.html"];

test("each page starts its language before it writes text", () => {
	for (const page of SCRIPTS) {
		const source = read(`${page}/index.js`);
		assert.match(source, /const \{[^}]*\bstartLanguage\b[^}]*\} = require\("\.\.\/\.\.\/i18n\/index\.js"\)/, page);
		const start = source.search(/^startLanguage\(\);/m);
		assert.ok(start > 0, `${page} calls startLanguage()`);
		const firstCall = source.search(/^(?!require\(|renderSiteNav\(|startLanguage\(|const |let |import )[A-Za-z_][\w.]*\(/m);
		assert.ok(start < firstCall, `${page}: startLanguage() runs before the page's other calls`);
		assert.ok(source.search(/^renderSiteNav\(/m) > 0 && source.search(/^renderSiteNav\(/m) < start, `${page}: renderSiteNav() draws #langBtn before startLanguage() fills it`);
	}
	for (const file of HTML) {
		const menu = /<nav id="menuContainer"[\s\S]*?<\/nav>/.exec(read(file))[0];
		assert.match(menu, /<div id="menuButtonList"><\/div>/, file); // renderSiteNav DRAWS IT, WITH #langBtn SIGNED IN OR OUT
	}
});

test("the settings page tells the account its language once the settings load", async () => {
	const source = read("settings/index.js");
	assert.match(source, /const \{[^}]*\bsyncLanguage\b[^}]*\} = require\("\.\.\/\.\.\/i18n\/index\.js"\)/);
	const synced = [], requests = [];
	const el = () => ({ value: "", innerText: "", dataset: {} });
	const run = new Function("playerId", "levelsLoaded", "getUserGameData", "CHESS_URL", "USER_URL", "request", "syncLanguage", "showNotify", "notifyBoxes", "chatValue", "t",
		"gamesFinished", "aiLevelSelect", "aiColorSelect", "friendColorSelect", "statusDisplaySelect", "chatSelect", "syncTheme", "saveTheme", "readTheme", "applySiteTheme", "themeSelect", "showThemePreview", `return (async () => {${body(source, "loadSettings")}\n})();`);
	const load = (gameData) => run("p1", Promise.resolve(), async () => gameData, "/api/chess", "/api/user", async (url, options) => { requests.push({ url, options }); return { status: 200 }; },
		(account, save) => synced.push({ account, save }), () => {}, [], (chat) => chat || "on", (text, vars = {}) => text.replace(/\{(\w+)\}/g, (m, k) => k in vars ? vars[k] : m),
		el(), el(), el(), el(), el(), el(), async () => {}, async () => {}, () => "classic", () => {}, { value: "classic" }, () => {});
	await load({ status: 200, games_finished: 3, settings: { ai_level: 1300, ai_color: "alternate", friend_color: "random", language: "es" } });
	assert.equal(synced.length, 1);
	assert.equal(synced[0].account, "es");
	await synced[0].save("en");
	assert.equal(requests[0].url, "/api/user/settings/language");
	assert.equal(requests[0].options.method, "PUT");
	assert.deepEqual(JSON.parse(requests[0].options.body), { language: "en" });
	await load({ status: 404 }); // NO ROW YET: NOTHING TO COMPARE WITH
	assert.equal(synced.length, 1);
});

test("a record reads in Spanish with G, P and T", () => {
	assert.equal(es.t("{wins} W // {losses} L // {draws} D", { wins: 3, losses: 1, draws: 2 }), "3 G // 1 P // 2 T");
	assert.equal(es.t("Friends // 0 W // 0 L // 0 D"), "Amigos // 0 G // 0 P // 0 T");
	assert.equal(es.t("Draw", {}, "result"), "Tablas");
});

test("a name that is also a dictionary word is shown as typed", () => {
	const liveRow = new Function("game", "t", body(read("live/index.js"), "liveRow"));
	assert.equal(liveRow({ game_id: "g", white_name: "Player", black_name: "Draw" }, es.t).text, "Player vs Draw");
	assert.equal(liveRow({ game_id: "g", white_name: null, black_name: "{white}" }, es.t).text, "Jugador vs {white}");
	const rowText = new Function("player", "tn", body(read("leaderboard/index.js"), "rowText"));
	assert.equal(rowText({ rank: 2, username: "Saved", rating: 1500, rated_games: 1 }, es.tn), "2 // Saved // 1500 // 1 partida");
	assert.equal(rowText({ rank: 2, username: "Saved", rating: 1500, rated_games: 12 }, es.tn), "2 // Saved // 1500 // 12 partidas");
});
