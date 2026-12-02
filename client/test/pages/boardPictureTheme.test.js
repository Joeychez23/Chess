/*
 *  boardPictureTheme.test.js  --  chess frontend
 *	Board pictures follow the theme
 *	Home's board pictures ask for the chosen theme's images, fall back to Classic's, & the homepage picture is redrawn for a theme, with no browser
 *
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../src/js");
const themes = require(path.join(SRC, "gameplay/themes/index.js"));
themes.THEMES.push({ id: "test-set", label: "Test", frame3d: 0x111111 });
const SPRITES = Array.from({ length: 88 }, (_, n) => `https://cdn.test/images/white-pieces/${n}.png`); // CLASSIC URLS BY IMAGE NUMBER

/**
 * @description Runs boardPicture.js on stubs: a fake SPRITES, an Image that loads or fails by url, a canvas that records draws
 * @param  {[function]} fails [(url) -> true when that url should 404]
 * @return {[object]} picture [{ drawBoardPicture, START_PICTURE_GAME, drawStartPicture, requested, created }]
 */
function loadPicture(fails = () => false) {
	const requested = [];
	const created = [];
	class Image {
		set src(url) {
			requested.push(url);
			this.naturalWidth = 100;
			this.naturalHeight = 100;
			queueMicrotask(() => (fails(url) ? this.onerror() : this.onload()));
		}
	}
	const canvas = () => ({ draws: 0, attrs: {}, getContext() { const c = this; return { drawImage() { c.draws++; } }; }, setAttribute(k, v) { this.attrs[k] = v; } });
	const document = { createElement(tag) { assert.equal(tag, "canvas"); const c = canvas(); created.push(c); return c; } };
	const modules = {
		"chess.js": require("chess.js"),
		"../../gameplay/sprites/index.js": { SPRITES },
		"../../gameplay/draw/facing.js": require(path.join(SRC, "gameplay/draw/facing.js")),
		"../../gameplay/themes/index.js": themes,
	};
	const source = fs.readFileSync(path.join(SRC, "pages/utils/boardPicture.js"), "utf8").replace(/^export /gm, "");
	const exported = new Function("require", "Image", "document", `${source}\nreturn { drawBoardPicture, START_PICTURE_GAME, drawStartPicture };`)((name) => modules[name], Image, document);
	return { ...exported, requested, created, canvas };
}

test("a themed picture asks for the theme's urls", async () => {
	const picture = loadPicture();
	await picture.drawBoardPicture(picture.canvas(), picture.START_PICTURE_GAME, "test-set");
	assert.ok(picture.requested.some((url) => url.includes("/images/themes/test-set/white-pieces/")));
});

test("a missing themed file falls back to Classic", async () => {
	const picture = loadPicture((url) => url.includes("/themes/"));
	const canvas = picture.canvas();
	await picture.drawBoardPicture(canvas, picture.START_PICTURE_GAME, "test-set");
	assert.ok(canvas.draws > 0);
	assert.ok(picture.requested.includes(SPRITES[58]), "Classic's white king (seen from behind) was asked for in its place");
	assert.equal(picture.requested.filter((url) => url == SPRITES[58]).length, 1, "each Classic file once");
});

test("a picture whose Classic file is missing too still rejects", async () => {
	const picture = loadPicture((url) => url.endsWith("/0.png"));
	await assert.rejects(picture.drawBoardPicture(picture.canvas(), picture.START_PICTURE_GAME, "test-set"));
});

test("the start picture is the start position, white at the bottom, every piece unmoved", () => {
	const { START_PICTURE_GAME } = loadPicture();
	assert.equal(START_PICTURE_GAME.game_board, "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
	assert.equal(START_PICTURE_GAME.player_color, "w");
	const unmoved = (squares) => squares.map((to) => ({ from: null, to }));
	assert.deepEqual(JSON.parse(START_PICTURE_GAME.w_knight), unmoved(["b1", "g1"]));
	assert.deepEqual(JSON.parse(START_PICTURE_GAME.b_knight), unmoved(["b8", "g8"]));
	assert.deepEqual(JSON.parse(START_PICTURE_GAME.w_piece), unmoved(["a1", "c1", "d1", "e1", "f1", "h1"]));
	assert.deepEqual(JSON.parse(START_PICTURE_GAME.b_piece), unmoved(["a8", "c8", "d8", "e8", "f8", "h8"]));
});

/**
 * @description The homepage's <img>, recording what replaced it
 * @return {[object]} img
 */
function heroImg() {
	return { className: "heroBoard", alt: "A chess board", replacedWith: null, replaceWith(node) { this.replacedWith = node; } };
}

test("Classic keeps the homepage picture", async () => {
	const picture = loadPicture();
	const img = heroImg();
	assert.equal(await picture.drawStartPicture(img, "classic"), false);
	assert.equal(picture.requested.length, 0);
	assert.equal(picture.created.length, 0);
	assert.equal(img.replacedWith, null);
});

test("a themed homepage picture is a labelled canvas", async () => {
	const picture = loadPicture();
	const img = heroImg();
	assert.equal(await picture.drawStartPicture(img, "test-set"), true);
	const canvas = img.replacedWith;
	assert.equal(canvas, picture.created[0]);
	assert.equal(canvas.className, "heroBoard");
	assert.equal(canvas.attrs.role, "img");
	assert.equal(canvas.attrs["aria-label"], "A chess board");
	assert.ok(canvas.draws > 0);
});

test("a homepage picture that can't be drawn keeps the image", async () => {
	const picture = loadPicture((url) => url.endsWith("/0.png"));
	const img = heroImg();
	assert.equal(await picture.drawStartPicture(img, "test-set"), false);
	assert.equal(img.replacedWith, null);
});
