// HOME IN THE PLAYER'S LANGUAGE: THE PAGE STARTS ITS LANGUAGE BEFORE IT WRITES TEXT, TELLS THE ACCOUNT ITS LANGUAGE, & THE SHARED
// LINES (pages/utils: TIME LEFT, START SETTINGS, RESULT REASONS) READ IN SPANISH THROUGH t & tn. EACH FUNCTION'S SOURCE IS RUN ON A
// SPANISH i18n (AS homeCards.test.js RUNS ITS BODIES ON STUBS)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const es = makeI18n({ lang: "es", words: require("../../src/js/i18n/es/home.json") });
const en = makeI18n({ lang: "en", words: {} });

test("the page starts its language before it writes text", () => {
	const home = src("home/index.js");
	assert.match(home, /startLanguage\(\);/);
	assert.ok(home.indexOf("startLanguage();") < home.indexOf("startBoxNav();"), "before the menu, the dropdowns & the boxes are filled");
	assert.ok(home.indexOf("renderSiteNav(") < home.indexOf("startLanguage();"), "the menu, with its language button, is drawn first");
	const nav = src("utils/siteNav.js"); // THE LANGUAGE BUTTON IS DRAWN BY renderSiteNav, EMPTY, translate="no"
	assert.match(nav, /lang\.id = "langBtn";/);
	assert.match(nav, /lang\.setAttribute\("translate", "no"\);/);
});

test("Home tells the account its language once the player's data is in", () => {
	const home = src("home/index.js");
	assert.match(home, /syncLanguage\(gameData\.settings\.language, saveLanguage\)/);
	const save = body(home, "saveLanguage");
	const calls = [];
	new Function("code", "request", "USER_URL", save)("es", (url, options) => calls.push([url, options]), "/api/user");
	assert.equal(calls[0][0], "/api/user/settings/language");
	assert.equal(calls[0][1].method, "PUT");
	assert.deepEqual(JSON.parse(calls[0][1].body), { language: "es" });
});

const timeLeftBody = /function timeLeftText\(deadline, now = Date\.now\(\)\) \{([\s\S]*?)\n\}/.exec(src("utils/timeLeft.js"))[1]; // A DEFAULT WITH () IN IT
const timeLeftText = (i18n, deadline, now) => new Function("deadline", "now", "t", timeLeftBody)(deadline, now, i18n.t);

test("time left reads in Spanish, and in English as before", () => {
	const now = 1_000_000_000;
	const at = (minutes) => now / 1000 + minutes * 60 + 1;
	assert.equal(timeLeftText(es, at(3 * 1440 + 120), now), "Quedan 3 d 2 h");
	assert.equal(timeLeftText(es, at(5 * 60 + 10), now), "Quedan 5 h 10 min");
	assert.equal(timeLeftText(es, at(12), now), "Quedan 12 min");
	assert.equal(timeLeftText(es, at(0), now), "Queda menos de un minuto");
	assert.equal(timeLeftText(es, now / 1000 - 5, now), "Sin tiempo");
	assert.equal(timeLeftText(en, at(3 * 1440 + 120), now), "3d 2h left");
	assert.equal(timeLeftText(en, at(5 * 60 + 10), now), "5h 10m left");
	assert.equal(timeLeftText(en, at(0), now), "Under a minute left");
});

const colorText = (i18n, color, params) => new Function("playerColor", "startParams", "t", "tn", body(src("utils/index.js"), "colorText"))(color, params, i18n.t, i18n.tn);

test("a game's start settings read in Spanish, and in English as before", () => {
	const all = { color: "random", fen: "x", takebacks: 0, days_per_move: 3, spectators: 0 };
	assert.equal(colorText(es, "w", all), "Juegas con blancas (al azar) // Posición elegida // Sin deshacer jugadas // 3 días por jugada // Sin espectadores");
	assert.equal(colorText(es, "b", { color: "alternate", days_per_move: 1 }), "Juegas con negras (alternando) // 1 día por jugada");
	assert.equal(colorText(en, "w", all), "You play white (random) // Set position // No takebacks // 3 days per move // No spectators");
	assert.equal(colorText(en, "b", { color: "alternate", days_per_move: 1 }), "You play black (alternating) // 1 day per move");
	assert.equal(colorText(en, "w", null), "You play white");
});

test("a result reason reads in Spanish; RESULT_REASONS keeps its English for the callers that compare it", () => {
	const source = src("utils/resultReasons.js");
	const REASONS = new Function(`${/const RESULT_REASONS = (\{[\s\S]*?\n\});/.exec(source)[1].replace(/^/, "return ")}`)();
	const reasonLine = (i18n, reason) => new Function("reason", "RESULT_REASONS", "t", body(source, "reasonLine"))(reason, REASONS, i18n.t);
	assert.equal(REASONS.checkmate, "by Checkmate");
	assert.equal(reasonLine(es, "checkmate"), "por jaque mate");
	assert.equal(reasonLine(es, "timeout"), "por tiempo");
	assert.equal(reasonLine(es, "king"), "por capturar al rey");
	assert.equal(reasonLine(es, "toString"), "");
	assert.equal(reasonLine(en, "king"), "by taking the King");
	for (const line of Object.values(REASONS)) { assert.notEqual(es.t(line), line, `${line} has its Spanish`); }
});
