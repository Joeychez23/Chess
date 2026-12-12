/*
 *  imageFallback.test.js  --  chess frontend tests
 *	The 2D image preloader (gameplay/images/) with a board & piece theme: a themed file that fails loads the Classic file in its
 *	place, the loading fill still reaches 1 (each image counted once) & Classic asks for today's urls (#153).
 *	images/index.js mixes require & export: a load hook turns its require lines into imports & a resolve hook swaps sprites/index.js
 *	for a short SPRITES. Each test imports a fresh copy (a ?query on its url), so images[] starts empty
 *
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { registerHooks } = require("node:module");
const { SRC } = require("../helpers/source.js");
const { memoryStorage } = require("../helpers/browserStubs.js");
const { THEMES, STORAGE_KEY } = require("../../src/js/gameplay/themes/index.js");

const target = pathToFileURL(path.join(SRC, "js/gameplay/images/index.js")).href;
const isImagesFile = (url) => url && url.split("?")[0] === target;
const SPRITES = Array.from({ length: 8 }, (_, n) => `https://cdn.test/images/white-pieces/piece-${n}.png`);
const SPRITES_STUB = "data:text/javascript," + encodeURIComponent(`export const SPRITES = ${JSON.stringify(SPRITES)};`);

registerHooks({
	resolve: (specifier, context, next) => {
		if (isImagesFile(context.parentURL) && specifier === "../sprites/index.js") return { url: SPRITES_STUB, shortCircuit: true };
		return next(specifier, context);
	},
	load: (url, context, next) => {
		if (!isImagesFile(url)) return next(url, context);
		const out = next(url, { ...context, format: "module" });
		const source = String(out.source).replace(/const (\{[^}]*\}) = require\(("[^"]+")\);/g, "import $1 from $2;");
		return { ...out, format: "module", source };
	},
});

/* ---- browser stubs ---- */

const store = {};
globalThis.localStorage = memoryStorage(store);
const requested = [];
let onloadCalls = 0;
globalThis.Image = class {
	constructor() { this.naturalWidth = 1; this.naturalHeight = 1; }
	get src() { return this._src; }
	set src(url) { // A THEMED FILE 404s, EVERY OTHER FILE LOADS
		this._src = url;
		requested.push(url);
		queueMicrotask(() => {
			if (url.includes("/themes/")) { if (this.onerror) this.onerror(); }
			else if (this.onload) { onloadCalls += 1; this.onload(); }
		});
	}
};
console.log = () => {}; // loadImage() LOGS EVERY LOAD

let copy = 0;
async function preload(theme) {
	for (const k of Object.keys(store)) delete store[k];
	if (theme) store[STORAGE_KEY] = theme;
	requested.length = 0;
	onloadCalls = 0;
	const mod = await import(target + "?copy=" + (copy += 1));
	mod.preloadImages();
	await new Promise((resolve) => setImmediate(resolve)); // EVERY MICROTASK (ERROR, FALLBACK, LOAD) HAS RUN
	return mod;
}

THEMES.push({ id: "test-set", label: "Test set", frame3d: 0 });

test("a missing theme file loads the Classic file instead", async () => {
	const { images } = await preload("test-set");
	assert.equal(requested[5], SPRITES[5].replace("/images/", "/images/themes/test-set/"));
	assert.equal(images[5].image.src, SPRITES[5]);
});

test("the loading fill reaches 1 once, even with fallbacks", async () => {
	const { images, imageProgress } = await preload("test-set");
	assert.equal(imageProgress(), 1);
	assert.equal(onloadCalls, images.length);
});

test("Classic asks for today's urls", async () => {
	const { images } = await preload(null);
	assert.deepEqual(requested, SPRITES);
	assert.equal(images.length, SPRITES.length);
});
