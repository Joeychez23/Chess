/*
 *  analysisBot.test.js  --  chess frontend tests
 *	The analysis board's "Play against" menu (play.html, panel.css, gameplay/freeboard/index.js): where it sits, its look's rules, what
 *	the bot is sent & that the pick is never saved. Those files only load in the browser, so the checks read the source. How the
 *	board asks the bot & plays its reply is in analysisBoard.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = path.join(__dirname, "../../src");
const read = (file) => fs.readFileSync(path.join(src, file), "utf8");
const html = read("js/pages/play/play.html");
const css = read("css/panel.css");
const page = read("js/gameplay/freeboard/index.js");

/** A CSS rule's declarations, by its exact selector */
function rule(selector) {
	const start = css.indexOf(`\n${selector} {`);
	assert.notEqual(start, -1, `${selector} is in panel.css`);
	return css.slice(start, css.indexOf("}", start));
}

test("the menu is in the analysis panel above the engine, with Off first", () => {
	const panel = html.slice(html.indexOf('<section id="analysisPanel"'), html.indexOf('<section id="puzzlePanel"'));
	assert.match(panel, /<div id="analysisBot" hidden>/, "hidden until the bots have loaded");
	assert.match(panel, /<label id="analysisBotLabel" for="analysisBotSelect">Play against<\/label>/);
	assert.match(panel, /<select id="analysisBotSelect"><option value="">Off<\/option><\/select>/);
	assert.match(panel, /<p id="analysisBotNote" role="status"><\/p>/);
	assert.ok(panel.indexOf('id="analysisBot"') < panel.indexOf('id="enginePanel"'));
});

test("the dropdown is 48px tall with 16px text, so a phone doesn't zoom in on it", () => {
	assert.match(rule("#analysisBotSelect"), /min-height: 48px;/);
	assert.match(rule("#analysisBotSelect"), /font-size: 16px;/);
	assert.match(css, /#analysisBot\[hidden\] \{ display: none; \}/);
});

test("the thinking dots only move when motion is allowed", () => {
	const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference) {\n\t#analysisBotNote"));
	assert.match(motion.slice(0, motion.indexOf("\n}")), /#analysisBotNote \.dots i \{ animation: /);
	assert.equal(css.match(/#analysisBotNote \.dots i[^{]*\{[^}]*animation/g).length, css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference) {\n\t#analysisBotNote")).match(/#analysisBotNote \.dots i[^{]*\{[^}]*animation/g).length, "no animation outside that block");
});

test("the menu's colours are the theme's", () => {
	const mine = css.slice(css.indexOf("/* Play Against"), css.indexOf("/* The Engine (gameplay/freeboard/enginePanel.js)"));
	assert.ok(mine.length > 200);
	assert.doesNotMatch(mine.replace(/rgba\(0, 0, 0, [\d.]+\)/g, ""), /#[0-9a-fA-F]{3,8}\b|rgba?\(/); // BLACK AT AN ALPHA IS THE WELL'S
});

test("the pick is never saved: every visit starts on Off", () => {
	assert.doesNotMatch(page, /localStorage|sessionStorage|history\.|location\.(search|assign|replace|href) =/);
	assert.doesNotMatch(page, /\.selected = true/);
});

test("the bot is sent only the position and the level, never what the engine shows", () => {
	assert.doesNotMatch(page, /enginePanel|\.\.\/engine\//);
	assert.match(page, /askBot: function \(fen, level\) \{ return botMove\(game\.GAME_URL, fen, level\); \}/);
});

test("a changed pick tells the board, which drops a reply on its way", () => {
	assert.match(page, /botSelect\.addEventListener\("change", botChanged\)/);
});

test("every bot line has a Spanish text", () => {
	const es = require("../../src/js/i18n/es/game.json");
	for (const text of ["Play against", "Off", "You move both sides.", "{name} replies to each move you make.", "{name} is thinking", "Your move.", "{name} couldn't move. Try again, or play its move yourself.", "{name} to move.", "Try again", "Move now"]) {
		assert.ok(es[text], text);
	}
});

test("a bot that couldn't move or is waiting on its turn gets a button that makes it move", () => {
	assert.match(html, /<button id="analysisBotMove" type="button" hidden><\/button>/);
	assert.match(page, /botMoveBtn\.addEventListener\("click", botMoveNow\)/);
	assert.match(page, /const act = botAct\(\{ kind \}, t\);/); // board.js botAct: A BUTTON ONLY WHEN THE BOT FAILED OR WAITS
	assert.match(page, /botMoveBtn\.hidden = !act;/);
	assert.match(rule("#analysisBotMove"), /min-height: 44px;/);
	assert.match(css, /#analysisBotMove\[hidden\] \{ display: none; \}/);
});
