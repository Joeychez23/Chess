/*
 *  themes.test.js  --  chess frontend
 *	Board & piece themes
 *	Theme urls, the stored theme, the account sync, the 3D frame colour & the page mark, with no browser
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const MODULE = path.join(__dirname, "../../src/js/gameplay/themes/index.js");
const { THEMES, themedSprites, themeUrl, readTheme, storeTheme, syncTheme, tableBackground, frameColor, applySiteTheme } = require(MODULE);

/**
 * @description A Map-backed localStorage
 * @return {[object]} storage
 */
function memoryStorage() {
	const map = new Map();
	return {
		getItem: (key) => (map.has(key) ? map.get(key) : null),
		setItem: (key, value) => { map.set(key, String(value)); },
		removeItem: (key) => { map.delete(key); },
		clear: () => { map.clear(); },
	};
}

/**
 * @description A localStorage whose every call throws, as a browser that blocks storage does
 * @return {[object]} storage
 */
function blockedStorage() {
	const fail = () => { throw new Error("blocked"); };
	return { getItem: fail, setItem: fail, removeItem: fail, clear: fail };
}

globalThis.localStorage = memoryStorage();
THEMES.push({ id: "test-set", label: "Test", frame3d: 0x111111 });
test.beforeEach(() => { globalThis.localStorage = memoryStorage(); });

test("Classic keeps every url", () => {
	const sprites = ["A/images/board/table.webp", "A/images/white-pieces/wk-e1.png"];
	assert.deepEqual(themedSprites(sprites, "classic"), sprites);
});

test("a listed theme moves the 82 themed files and leaves the props", () => {
	const sprites = Array.from({ length: 88 }, (_, n) => `A/images/f${n}.png`);
	const out = themedSprites(sprites, "test-set");
	assert.equal(out.length, 88);
	assert.equal(out.filter((u, n) => u !== sprites[n]).length, 82);
	assert.equal(out[5], "A/images/themes/test-set/f5.png");
	for (let n = 52; n <= 57; n++) { assert.equal(out[n], sprites[n]); }
	assert.equal(out[58], "A/images/themes/test-set/f58.png");
});

test("3D urls move the same way", () => {
	assert.equal(themeUrl("A/images/3d/blend/pieces.glb", "test-set"), "A/images/themes/test-set/3d/blend/pieces.glb");
});

test("only the first /images/ moves", () => {
	assert.equal(themeUrl("https://cdn/images/x/images/y.png", "test-set"), "https://cdn/images/themes/test-set/x/images/y.png");
});

test("an unknown or tampered stored id reads as Classic", () => {
	for (const bad of ["../evil", "<img>", "nope", ""]) {
		localStorage.setItem("chess_theme", bad);
		assert.equal(readTheme(), "classic");
		assert.equal(themeUrl("A/images/x.png", bad), "A/images/x.png");
	}
	assert.equal(themeUrl("A/images/x.png", undefined), "A/images/x.png");
});

test("blocked storage reads Classic and storeTheme says false", () => {
	globalThis.localStorage = blockedStorage();
	assert.equal(readTheme(), "classic");
	assert.equal(storeTheme("test-set"), false);
});

test("storeTheme keeps the id and says true", () => {
	assert.equal(storeTheme("test-set"), true);
	assert.equal(readTheme(), "test-set");
});

test("a new device takes the account's theme without saving over it", async () => {
	const saves = [];
	await syncTheme("test-set", async (id) => saves.push(id));
	assert.deepEqual(saves, []);
	assert.equal(localStorage.getItem("chess_theme"), "test-set");
});

test("the device's stored theme goes to an account that differs", async () => {
	localStorage.setItem("chess_theme", "test-set");
	const saves = [];
	await syncTheme("classic", async (id) => saves.push(id));
	assert.deepEqual(saves, ["test-set"]);
});

test("a device that matches its account saves nothing", async () => {
	localStorage.setItem("chess_theme", "test-set");
	const saves = [];
	await syncTheme("test-set", async (id) => saves.push(id));
	assert.deepEqual(saves, []);
});

test("an account with no theme gets the device's", async () => {
	const saves = [];
	await syncTheme(null, async (id) => saves.push(id));
	assert.deepEqual(saves, ["classic"]);
});

test("an account theme this client doesn't list is left alone", async () => {
	for (const accountTheme of ["night-2", "../evil"]) {
		localStorage.removeItem("chess_theme");
		const saves = [];
		await syncTheme(accountTheme, async (id) => saves.push(id));
		assert.equal(localStorage.getItem("chess_theme"), null);
		assert.deepEqual(saves, []);
	}
});

test("themeUrl passes a missing url through", () => {
	assert.equal(themeUrl(undefined, "test-set"), undefined);
});

test("a tampered stored id counts as nothing stored", async () => {
	localStorage.setItem("chess_theme", "<img>");
	const saves = [];
	await syncTheme("test-set", async (id) => saves.push(id));
	assert.deepEqual(saves, []);
	assert.equal(localStorage.getItem("chess_theme"), "test-set");
});

test("a failed save does not reject", async () => {
	await syncTheme(null, async () => { throw new Error("down"); });
	await syncTheme(null, () => { throw new Error("sync throw"); });
});

test("blocked storage does not make the sync reject", async () => {
	globalThis.localStorage = blockedStorage();
	const saves = [];
	await syncTheme("test-set", async (id) => saves.push(id));
	assert.deepEqual(saves, []);
});

test("frameColor falls back to Classic's", () => {
	assert.equal(frameColor("nope"), 0x2E1B10);
	assert.equal(frameColor("test-set"), 0x111111);
});

test("applySiteTheme marks the page with a listed theme only", () => {
	const root = { dataset: {} };
	localStorage.setItem("chess_theme", "test-set"); applySiteTheme(root); assert.equal(root.dataset.theme, "test-set");
	localStorage.setItem("chess_theme", "classic"); applySiteTheme(root); assert.equal(root.dataset.theme, undefined);
	localStorage.setItem("chess_theme", "test-set"); applySiteTheme(root);
	localStorage.setItem("chess_theme", "../evil"); applySiteTheme(root); assert.equal(root.dataset.theme, undefined);
});

/**
 * @description A fake document with a theme-color meta, and a getComputedStyle whose --baize follows root.dataset.theme
 * @param {[boolean]} withMeta - false leaves the meta out
 * @param {[string]} content - the colour the page html ships
 * @return {[object]} meta, or null
 */
function fakePage(withMeta = true, content = "#0c2a1f") {
	const meta = withMeta ? { content, dataset: {} } : null;
	globalThis.document = { querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? meta : null) };
	globalThis.getComputedStyle = (el) => ({ getPropertyValue: (name) => (name === "--baize" ? (el.dataset.theme ? " #2a0b08" : " #0c2a1f") : "") });
	return meta;
}

test.afterEach(() => { delete globalThis.document; delete globalThis.getComputedStyle; });

test("applySiteTheme sets the browser bar colour to the theme's baize", () => {
	const meta = fakePage();
	const root = { dataset: {} };
	localStorage.setItem("chess_theme", "test-set"); applySiteTheme(root); assert.equal(meta.content, "#2a0b08");
	localStorage.setItem("chess_theme", "classic"); applySiteTheme(root); assert.equal(meta.content, "#0c2a1f");
});

test("Classic keeps the page's own browser bar colour and gets it back after a theme", () => {
	const meta = fakePage(true, "#220B00");
	const root = { dataset: {} };
	localStorage.setItem("chess_theme", "classic"); applySiteTheme(root); assert.equal(meta.content, "#220B00");
	localStorage.setItem("chess_theme", "test-set"); applySiteTheme(root); assert.equal(meta.content, "#2a0b08");
	localStorage.setItem("chess_theme", "classic"); applySiteTheme(root); assert.equal(meta.content, "#220B00");
});

test("applySiteTheme leaves the browser bar alone with no meta, no document or no baize", () => {
	fakePage(false);
	localStorage.setItem("chess_theme", "test-set");
	assert.doesNotThrow(() => applySiteTheme({ dataset: {} }));
	delete globalThis.document; delete globalThis.getComputedStyle;
	assert.doesNotThrow(() => applySiteTheme({ dataset: {} }));
	const meta = fakePage();
	globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
	applySiteTheme({ dataset: {} }); assert.equal(meta.content, "#0c2a1f");
});

test("the table behind the board is the theme's over Classic's", () => {
	assert.equal(tableBackground("A/images/board/table.webp", "classic"), 'url("A/images/board/table.webp")');
	assert.equal(tableBackground("A/images/board/table.webp", "test-set"), 'url("A/images/themes/test-set/board/table.webp"), url("A/images/board/table.webp")');
	assert.equal(tableBackground("A/images/board/table.webp", "../x"), 'url("A/images/board/table.webp")');
});

test("the four themes are listed with valid ids and frame colours", () => {
	const listed = THEMES.filter((theme) => theme.id !== "test-set");
	assert.deepEqual(listed.map((theme) => theme.id), ["classic", "olympus", "armory", "club"]);
	for (const theme of listed) {
		assert.match(theme.id, /^[a-z0-9-]{1,24}$/);
		assert.equal(typeof theme.frame3d, "number");
		assert.equal(typeof theme.label, "string");
	}
});
