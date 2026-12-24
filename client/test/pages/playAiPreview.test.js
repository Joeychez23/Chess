/*
 *  playAiPreview.test.js  --  client tests
 *	Play the AI (Home & guest) with no open game shows a new game's board: the start position, white at the bottom,
 *	& under it the level & color picked. An open game's board still takes its place
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, bracedBody, strictFunction } = require("../helpers/source.js");

const utilsSource = readSrc("js/pages/utils/index.js");

const START = { game_board: "start" };
const element = (props = {}) => ({ hidden: false, innerText: "", attrs: {}, dataset: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, ...props });
const select = (text) => { const s = { listeners: {}, selectedOptions: [{ text }], addEventListener(type, fn) { (s.listeners[type] ||= []).push(fn); } }; return s; };

/**
 * @description Play the AI's box as the page has it: its text, a hidden picture (canvas & caption) & a hidden Continue current game
 * @param  {[boolean]} gameOpen [true: showCurrentGame already showed a game, Continue is up]
 */
function soloBox(gameOpen = false) {
	const canvas = element({ attrs: { "aria-label": "The board of your current AI game" } });
	const caption = element();
	const picture = element({ hidden: true, querySelector: (sel) => ({ canvas, figcaption: caption })[sel] });
	const continueLink = element({ hidden: !gameOpen });
	const text = element();
	const box = { querySelector: (sel) => ({ ".boardPicture": picture, ".continueGame": continueLink, ".boxText": text })[sel] };
	return { box, canvas, caption, picture, text };
}

/**
 * @description Runs showNewGame on stubs
 * @param  {[object]} parts [soloBox()]
 * @param  {[boolean]} fails [true: an image doesn't load]
 * @return {[object]} run [{ drawn: the games drawn, level, color }]
 */
async function runShowNewGame(parts, fails = false) {
	const drawn = [];
	const level = select("Ada · ≈1300 Elo");
	const color = select("Alternate colors");
	const drawBoardPicture = async (canvas, game) => { if (fails) { throw new Error("404"); } drawn.push({ canvas, game }); };
	const run = strictFunction("box", "levelSelect", "colorSelect", "drawBoardPicture", "START_PICTURE_GAME", "t", "console", `return (async () => {${bracedBody(utilsSource, "showNewGame")}})();`);
	await run(parts.box, level, color, drawBoardPicture, START, (s) => s, { log() {} });
	return { drawn, level, color };
}

test("no open game: the start position, from white's side, with the level & color picked under it", async () => {
	const parts = soloBox();
	const { drawn } = await runShowNewGame(parts);
	assert.deepEqual(drawn, [{ canvas: parts.canvas, game: START }]);
	assert.equal(parts.picture.hidden, false);
	assert.equal(parts.caption.innerText, "Ada // ≈1300 Elo // Alternate colors");
	assert.equal(parts.canvas.attrs["aria-label"], "A new game's board: the start position, white at the bottom");
	assert.equal(parts.text.hidden, false); // The box's text stays, no game is open yet
});

test("the line under the board follows the level & color pickers", async () => {
	const parts = soloBox();
	const { level, color } = await runShowNewGame(parts);
	level.selectedOptions = [{ text: "Lena · ≈1900 Elo" }];
	level.listeners.change.forEach((fn) => fn());
	color.selectedOptions = [{ text: "Play black" }];
	color.listeners.change.forEach((fn) => fn());
	assert.equal(parts.caption.innerText, "Lena // ≈1900 Elo // Play black");
});

test("an open game keeps its own board & line", async () => {
	const parts = soloBox(true);
	parts.caption.innerText = "Ada // You play black // Your move";
	const { drawn } = await runShowNewGame(parts);
	assert.equal(drawn.length, 0);
	assert.equal(parts.caption.innerText, "Ada // You play black // Your move");
	assert.equal(parts.canvas.attrs["aria-label"], "The board of your current AI game");
});

test("an image that doesn't load leaves the box as it was", async () => {
	const parts = soloBox();
	await runShowNewGame(parts, true);
	assert.equal(parts.picture.hidden, true);
});

test("showing an open game puts back the canvas's label for it", () => {
	assert.match(bracedBody(utilsSource, "showCurrentGame"), /canvas\.dataset\.gameLabel/);
	assert.match(bracedBody(utilsSource, "showNewGame"), /dataset\.gameLabel \?\?= canvas\.getAttribute\("aria-label"\)/);
});

test("Home & guest show it once the levels are in & no game was shown", () => {
	const home = readSrc("js/pages/home/index.js");
	assert.match(bracedBody(home, "useSettings"), /showNewGame\(soloBox, aiLevelSelect, aiColorSelect\)/);
	const guest = readSrc("js/pages/guest/index.js");
	assert.match(guest, /showNewGame\(soloBox, aiLevelSelect, aiColorSelect\)/);
});

/**
 * @description Home's Play the AI box: a picture & Continue current game but no .boxText
 */
function homeSoloBox() {
	const parts = soloBox();
	const box = { querySelector: (sel) => (sel === ".boxText" ? null : parts.box.querySelector(sel)) };
	return { ...parts, box, continueLink: parts.box.querySelector(".continueGame") };
}

test("Home's box has no text: an open game still shows its board & Continue current game", async () => {
	const parts = homeSoloBox();
	const game = { game_board: "8/8/8/8/8/8/8/8 w - - 0 1", player_color: "w", ai: true, ai_level: 1 };
	const run = strictFunction("box", "game", "href", "drawBoardPicture", "aiOpponent", "colorText", "timeLeftText", "t", "console", `return (async () => {${bracedBody(utilsSource, "showCurrentGame")}})();`);
	await run(parts.box, game, "/play/g1", async () => {}, async () => "Ada", () => "You play white", () => "", (s) => s, { log() {} });
	assert.equal(parts.picture.hidden, false);
	assert.equal(parts.continueLink.hidden, false);
	assert.equal(parts.continueLink.href, "/play/g1");
});

test("Home's box has no text: hiding its game doesn't throw", () => {
	const parts = homeSoloBox();
	parts.picture.hidden = false;
	parts.continueLink.hidden = false;
	strictFunction("box", bracedBody(utilsSource, "hideCurrentGame"))(parts.box);
	assert.equal(parts.picture.hidden, true);
	assert.equal(parts.continueLink.hidden, true);
});
