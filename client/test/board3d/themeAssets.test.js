// THE 3D VIEW'S THEMED FILES (three/board/themeAssets.js): THE MODEL & ITS SIX TEXTURES COME FROM ONE THEME OR ALL FROM CLASSIC,
// NEVER MIXED; board.jpg FALLS BACK ON ITS OWN
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { THEMES } = require("../../src/js/gameplay/themes/index.js");

THEMES.push({ id: "test-set", label: "Test", frame3d: 0x123456 });
const BASE = "https://cdn.example/images/3d";
const C = {
	model: `${BASE}/blend/pieces.glb`,
	atlases: ["w", "b", "rm-w", "rm-b", "n", "l"].map((name) => `${BASE}/pieces-${name}.webp`),
};
const B = `${BASE}/board.jpg`;
const themed = (url) => url.includes("/images/themes/");
const load = () => import("../../src/js/gameplay/three/board/themeAssets.js");

test("Classic loads one set", async () => {
	const { pieceSets } = await load();
	assert.deepEqual(pieceSets("classic", C), [C]);
});

test("an unlisted theme loads only Classic's set", async () => {
	const { pieceSets } = await load();
	assert.deepEqual(pieceSets("../x", C), [C]);
});

test("a theme tries its own set, then Classic's", async () => {
	const { pieceSets } = await load();
	const sets = pieceSets("test-set", C);
	assert.equal(sets.length, 2);
	assert.ok(sets[0].model.endsWith("/images/themes/test-set/3d/blend/pieces.glb"));
	assert.equal(sets[0].atlases.length, 6);
	sets[0].atlases.forEach((url, i) => assert.equal(url, C.atlases[i].replace("/images/", "/images/themes/test-set/")));
	assert.equal(sets[1], C);
});

test("one missing texture drops the whole theme set", async () => {
	const { pieceSets, loadFirst } = await load();
	const tried = [];
	// THE THEME'S MODEL LOADS, ONE OF ITS TEXTURES 404s
	const loadSet = async (set) => {
		tried.push(set);
		const results = [set.model, ...set.atlases].map((url) => (url.endsWith("pieces-n.webp") && themed(url) ? null : url));
		if (results.includes(null)) { throw new Error("404"); }
		return results;
	};
	const loaded = await loadFirst(pieceSets("test-set", C), loadSet);
	assert.deepEqual(loaded, [C.model, ...C.atlases]);
	assert.ok(loaded.every((url) => !themed(url)), "no themed file in the loaded set");
	assert.equal(tried.length, 2);
});

test("all sets failing rejects", async () => {
	const { pieceSets, loadFirst } = await load();
	let n = 0;
	await assert.rejects(loadFirst(pieceSets("test-set", C), async () => { throw new Error(`fail ${++n}`); }), /fail 2/);
});

test("the board image falls back alone", async () => {
	const { boardImages } = await load();
	assert.deepEqual(boardImages("test-set", B), [`https://cdn.example/images/themes/test-set/3d/board.jpg`, B]);
	assert.deepEqual(boardImages("classic", B), [B]);
});
