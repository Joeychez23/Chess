// THE SETTINGS PAGE'S THEME BOX (pages/settings/index.js & settings.html): THE PICKER, ITS PREVIEW & ITS SAVE ON THIS DEVICE & THE ACCOUNT.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { t } = require("../../src/js/i18n/index.js"); // IN NODE THE MODULE READS ENGLISH: THE PAGE'S OWN AS A STAND-IN
const read = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const source = read("settings/index.js");
const html = read("settings/settings.html");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const async = (args, name) => new Function(...args, `return (async () => {${body(name)}\n})();`);

const THEMES = [{ id: "classic", label: "Classic" }, { id: "test-set", label: "Test set" }];
const GAME = { game_board: "start" }; // STANDS IN FOR START_PICTURE_GAME

function el(extra = {}) {
	return { value: "", textContent: "", innerText: "", dataset: {}, children: [], append(child) { this.children.push(child); }, replaceChildren(...kids) { this.children = kids; }, ...extra };
}
const doc = { createElement: (tag) => ({ tag, value: "", textContent: "" }) };

// handleSaveTheme ON STUBS: storage, the account save & the preview are recorded
async function change(theme, { response = { status: 200 }, kept = true } = {}) {
	const calls = { stored: [], applied: [], previews: [], requests: [] };
	let stored = "classic";
	const themeSelect = el({ value: theme }), themeNote = el();
	const storeTheme = (id) => { calls.stored.push(id); if (kept) { stored = id; } return kept; };
	const applySiteTheme = () => calls.applied.push(stored);
	const showThemePreview = (id) => calls.previews.push(id);
	const request = async (url, options) => { calls.requests.push({ url, options }); return response; };
	const saveTheme = (id) => new Function("theme", "request", "USER_URL", body("saveTheme"))(id, request, "/api/user");
	await async(["themeSelect", "themeNote", "storeTheme", "applySiteTheme", "showThemePreview", "saveTheme", "t"], "handleSaveTheme")(themeSelect, themeNote, storeTheme, applySiteTheme, showThemePreview, saveTheme, t);
	return { ...calls, note: themeNote.textContent };
}

test("the picker lists every theme", () => {
	assert.match(html, /<div class="box [^"]+" id="themeBox">[\s\S]*?<select id="themeSelect"[^>]*>\s*<\/select>[\s\S]*?<figure class="themePreview" id="themePreview"[^>]*>\s*<canvas><\/canvas>\s*<\/figure>[\s\S]*?id="themeNote"/);
	assert.ok(html.indexOf('id="themeBox"') > html.indexOf('id="uxBox"') && html.indexOf('id="themeBox"') < html.indexOf('id="notifyBox"'), "the box comes after User Experience");
	const themeSelect = el({ value: "" });
	const previews = [];
	const label = (text) => `T:${text}`;
	new Function("THEMES", "themeSelect", "document", "t", "readTheme", "showThemePreview", body("showThemes"))(THEMES, themeSelect, doc, label, () => "test-set", (id) => previews.push(id));
	assert.deepEqual(themeSelect.children.map((o) => [o.value, o.textContent]), [["classic", "T:Classic"], ["test-set", "T:Test set"]]);
	assert.equal(themeSelect.value, "test-set");
	assert.deepEqual(previews, ["test-set"]);
});

test("a change saves on this device, redraws the preview and saves to the account", async () => {
	const result = await change("test-set");
	assert.deepEqual(result.stored, ["test-set"]);
	assert.deepEqual(result.previews, ["test-set"]);
	assert.equal(result.requests.length, 1);
	assert.equal(result.requests[0].url, "/api/user/settings/theme");
	assert.equal(result.requests[0].options.method, "PUT");
	assert.deepEqual(JSON.parse(result.requests[0].options.body), { theme: "test-set" });
	assert.equal(result.note, "Saved. Your next game uses it.");
});

test("a change recolours the page at once", async () => {
	const result = await change("test-set");
	assert.deepEqual(result.applied, ["test-set"]); // RAN AFTER THE THEME WAS STORED
});

test("a refused account save keeps the device's choice", async () => {
	let result = await change("test-set", { response: { status: 500 } });
	assert.deepEqual(result.stored, ["test-set"]);
	assert.equal(result.note, "Saved on this device. Couldn't save it to your account. Try again.");
	result = await change("test-set", { response: null });
	assert.equal(result.note, "Saved on this device. Couldn't save it to your account. Try again.");
	result = await change("test-set", { response: { status: 429 } });
	assert.equal(result.note, "Too many changes. Try again in a few minutes.");
	result = await change("test-set", { kept: false });
	assert.equal(result.note, "This browser can't keep it (storage is blocked).");
	assert.equal(result.requests.length, 1); // THE ACCOUNT SAVE STILL GOES
});

test("only the latest preview stays on screen", async () => {
	const themePreview = el({ children: ["old canvas"] });
	const draws = [];
	const drawBoardPicture = (canvas, game, theme) => new Promise((resolve) => { canvas.theme = theme; draws.push({ canvas, game, theme, resolve }); });
	const scope = { previewToken: 0 }; // THE PAGE'S let previewToken, KEPT ACROSS CALLS THROUGH with
	const preview = new Function("scope", "themePreview", "document", "drawBoardPicture", "START_PICTURE_GAME", "theme",
		`with (scope) { return (async () => {${body("showThemePreview")}\n})(); }`);
	const a = preview(scope, themePreview, doc, drawBoardPicture, GAME, "classic");
	const b = preview(scope, themePreview, doc, drawBoardPicture, GAME, "test-set");
	assert.equal(draws.length, 2);
	assert.notEqual(draws[0].canvas, draws[1].canvas, "each preview draws into a fresh canvas");
	assert.equal(draws[1].game, GAME);
	draws[1].resolve();
	await b;
	draws[0].resolve(); // THE FIRST DRAW ENDS LAST
	await a;
	assert.equal(themePreview.children.length, 1);
	assert.equal(themePreview.children[0].theme, "test-set");
});

test("the saved settings line up the device and the account first", async () => {
	const order = [];
	let device = "classic";
	const themeSelect = el({ value: "classic" });
	const requests = [];
	const request = async (url, options) => { requests.push({ url, options }); return { status: 200 }; };
	const saveTheme = (id) => new Function("theme", "request", "USER_URL", body("saveTheme"))(id, request, "/api/user");
	const syncTheme = async (account, save) => { order.push(["sync", account]); device = account; await save("classic"); };
	const readTheme = () => { order.push(["read", device]); return device; };
	const run = async(["playerId", "levelsLoaded", "getUserGameData", "CHESS_URL", "USER_URL", "request", "syncLanguage", "showNotify", "notifyBoxes", "chatValue", "t",
		"gamesFinished", "aiLevelSelect", "aiColorSelect", "friendColorSelect", "statusDisplaySelect", "chatSelect",
		"syncTheme", "saveTheme", "readTheme", "applySiteTheme", "themeSelect", "showThemePreview"], "loadSettings");
	const previews = [], applied = [];
	await run("p1", Promise.resolve(), async () => ({ status: 200, games_finished: 0, settings: { ai_level: 1300, ai_color: "alternate", friend_color: "random", theme: "test-set" } }),
		"/api/chess", "/api/user", request, () => {}, () => {}, [], (chat) => chat || "on", t, el(), el(), el(), el(), el(), el(),
		syncTheme, saveTheme, readTheme, () => applied.push(device), themeSelect, (id) => previews.push(id));
	assert.deepEqual(order, [["sync", "test-set"], ["read", "test-set"]]);
	assert.equal(themeSelect.value, "test-set");
	assert.deepEqual(previews, ["test-set"]);
	assert.deepEqual(applied, ["test-set"]);
	assert.equal(requests[0].url, "/api/user/settings/theme");
	assert.deepEqual(JSON.parse(requests[0].options.body), { theme: "classic" });
});

test("the page takes the site theme before its language and reads the picture from the board picture module", () => {
	const lines = source.split("\n");
	const errors = lines.findIndex((line) => line.startsWith('require("../utils/reportErrors.js").startErrorReports()'));
	assert.match(lines[errors + 1], /^require\("\.\.\/\.\.\/gameplay\/themes\/index\.js"\)\.applySiteTheme\(\);/);
	assert.match(source, /const \{[^}]*\bdrawBoardPicture\b[^}]*\bSTART_PICTURE_GAME\b[^}]*\} = require\("\.\.\/utils\/boardPicture\.js"\)/);
	assert.match(source, /themeSelect\.addEventListener\("change", handleSaveTheme\)/);
});
