// THE SETTINGS PAGE'S THEME (pages/settings/index.js & settings.html): THE TILES, "YOUR TABLE" IN THE THEME & ITS SAVE ON THIS DEVICE & THE ACCOUNT.
// THE PAGE NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (test/helpers/settingsPage.js)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { source, html, run, pageScope, savingRig, el } = require("../helpers/settingsPage.js");

/** a theme picked on the tiles, then the account save autosave would send */
async function change(theme, { response = { status: 200 }, kept = true } = {}) {
	const rig = savingRig({ kept });
	rig.scope.setRadio("theme", theme);
	rig.scope.themeTiles.fire("change");
	const answer = await rig.send("theme", response);
	const refused = answer?.status === 200 ? null : rig.options.theme.refused(answer);
	return { ...rig.scope.calls, rig, refused };
}

test("the tiles list every theme", () => {
	assert.match(html, /<details class="group" id="boardGroup"[^>]*>[\s\S]*?<div class="themeTiles" id="themeTiles"><\/div>[\s\S]*?id="themeNote"/);
	assert.match(html, /<div id="themePreview" aria-hidden="true"><canvas><\/canvas><\/div>/);
	const scope = pageScope({ readTheme: () => "test-set", t: (text) => `T:${text}` });
	scope.groups.theme = []; // THE TILES' RADIOS, ONCE MADE
	scope.document.createElement = (tag) => { const made = el({ tag }); if (tag === "input") { scope.groups.theme.push(made); } return made; };
	run("showThemes", scope);
	const tiles = scope.themeTiles.children;
	assert.deepEqual(tiles.map((tile) => [tile.tag, tile.className, tile.dataset.themeId]), [["label", "themeTile", "classic"], ["label", "themeTile", "test-set"]]);
	const [radio, swatch, name] = tiles[1].children;
	assert.deepEqual([radio.tag, radio.type, radio.name, radio.value], ["input", "radio", "theme", "test-set"]);
	assert.deepEqual([swatch.tag, swatch.className, swatch["@aria-hidden"], swatch.children.map((i) => i.tag)], ["span", "swatch", "true", ["i", "i", "i"]]);
	assert.deepEqual([name.tag, name.textContent], ["span", "T:Test set"]);
	assert.equal(scope.checkedValue("theme"), "test-set");
	assert.deepEqual(scope.calls.drawn, ["test-set"]);
});

test("a change saves on this device, redraws the table and saves to the account", async () => {
	const result = await change("test-set");
	assert.deepEqual(result.stored, ["test-set"]);
	assert.deepEqual(result.drawn, ["test-set"]);
	assert.deepEqual(result.rig.changed, [result.rig.options.theme]);
	assert.deepEqual(result.requests, [{ url: "/api/user/settings/theme", method: "PUT", body: { theme: "test-set" } }]);
	assert.equal(result.refused, null);
	assert.equal(result.rig.options.theme.note(), result.rig.scope.themeNote);
});

test("a change recolours the page at once", async () => {
	const result = await change("test-set");
	assert.deepEqual(result.applied, ["test-set"]); // RAN AFTER THE THEME WAS PICKED, BEFORE THE ACCOUNT ANSWERED
});

test("the account save waits 600ms, so arrow keys across the tiles send once; the page recolours at once", () => {
	const rig = savingRig();
	assert.equal(rig.options.theme.wait, 600);
	rig.scope.setRadio("theme", "test-set");
	rig.scope.themeTiles.fire("change");
	assert.deepEqual([rig.scope.calls.stored, rig.scope.calls.applied, rig.scope.calls.drawn], [["test-set"], ["test-set"], ["test-set"]]);
});

test("the storage-blocked reason belongs to the pick that was sent, not a later one", async () => {
	let answer;
	const rig = savingRig({ kept: true, request: () => new Promise((done) => answer = done) });
	rig.scope.setRadio("theme", "test-set");
	rig.scope.themeTiles.fire("change");
	const sent = rig.options.theme.send("test-set");
	rig.scope.themeKept = false; // A LATER PICK THIS DEVICE COULDN'T KEEP
	answer({ status: 200 });
	assert.deepEqual(await sent, { status: 200 });
});

test("a refused account save keeps the device's choice", async () => {
	let result = await change("test-set", { response: { status: 500 } });
	assert.deepEqual(result.stored, ["test-set"]);
	assert.equal(result.rig.options.theme.revert, false, "the tile stays on the device's choice");
	assert.equal(result.refused, "Saved on this device. Couldn't save it to your account. Try again.");
	result = await change("test-set", { response: null });
	assert.equal(result.refused, "Saved on this device. Couldn't save it to your account. Try again.");
	result = await change("test-set", { response: { status: 429 } });
	assert.equal(result.refused, "Too many changes. Try again in a few minutes.");
	result = await change("test-set", { kept: false });
	assert.equal(result.refused, "This browser can't keep it (storage is blocked).");
	assert.equal(result.requests.length, 1); // THE ACCOUNT SAVE STILL GOES
});

test("the saved settings line up the device and the account first", async () => {
	const order = [];
	let device = "classic";
	const scope = pageScope({
		syncTheme: async (account, save) => { order.push(["sync", account]); device = account; await save("classic"); },
		readTheme: () => { order.push(["read", device]); return device; },
		applySiteTheme: () => scope.calls.applied.push(device),
		getUserGameData: async () => ({ status: 200, games_finished: 0, settings: { ai_level: 1300, ai_color: "alternate", friend_color: "random", theme: "test-set" } }),
		syncLanguage: () => {}, showNotify: () => {}, gamesFinished: el()
	});
	await run("loadSettings", scope, { playerId: "p1", levelsLoaded: Promise.resolve() });
	assert.deepEqual(order, [["sync", "test-set"], ["read", "test-set"]]);
	assert.equal(scope.checkedValue("theme"), "test-set");
	assert.deepEqual(scope.calls.drawn, ["test-set"]);
	assert.deepEqual(scope.calls.applied, ["test-set"]);
	assert.deepEqual(scope.calls.requests[0], { url: "/api/user/settings/theme", method: "PUT", body: { theme: "classic" } });
});

test("the page takes the site theme before its language and draws the table through preview.js", () => {
	const lines = source.split("\n");
	const errors = lines.findIndex((line) => line.startsWith('require("../utils/reportErrors.js").startErrorReports()'));
	assert.match(lines[errors + 1], /^require\("\.\.\/\.\.\/gameplay\/themes\/index\.js"\)\.applySiteTheme\(\);/);
	assert.match(source, /const \{[^}]*\bshowTable\b[^}]*\bdrawTable\b[^}]*\} = require\("\.\/preview\.js"\)/);
	assert.match(source, /const \{ saveOnChange \} = require\("\.\/autosave\.js"\)/);
	assert.match(source, /themeTiles\.addEventListener\("change", /);
});
