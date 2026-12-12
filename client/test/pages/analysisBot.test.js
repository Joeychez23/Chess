/*
 *  analysisBot.test.js  --  chess frontend tests
 *	The analysis board's "Play against" & "You play" menus (play.html, panel.css, gameplay/freeboard/index.js): where they sit, their look's
 *	rules, what the bot is sent & that the pick is never saved. Those files only load in the browser, so the checks read the source. How the
 *	board asks the bot & plays its reply is in analysisBoard.test.js
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc } = require("../helpers/source.js");

const read = readSrc;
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
	assert.match(page, /sideSelect\.value = game\.viewColor/, "You play starts on the side at the bottom, read from the board, not a store");
});

test("You play sits beside Play against, hidden until a bot is picked, White then Black", () => {
	const box = html.slice(html.indexOf('<div id="analysisBot" hidden>'), html.indexOf('<p id="analysisBotNote"'));
	assert.match(box, /<div id="analysisBotFields">/);
	assert.equal(box.match(/<div class="botField"/g).length, 2);
	assert.match(box, /<div class="botField">\s*<label id="analysisBotLabel" for="analysisBotSelect">Play against<\/label>/);
	assert.match(box, /<div class="botField" id="analysisSideField" hidden>/);
	assert.match(box, /<label id="analysisSideLabel" for="analysisSideSelect">You play<\/label>/);
	assert.match(box, /<select id="analysisSideSelect"><option value="w">White<\/option><option value="b">Black<\/option><\/select>/);
	assert.ok(box.indexOf('id="analysisBotSelect"') < box.indexOf('id="analysisSideField"'), "Play against first");
});

test("You play is 48px tall with 16px text", () => {
	assert.match(css, /\n#analysisSideSelect,\n#analysisBotSelect \{/, "the same well as Play against: its 48px & 16px (checked above)");
	assert.doesNotMatch(rule("#analysisSideSelect"), /min-height|font-size/, "its own rule changes neither");
	assert.match(css, /\.botField\[hidden\] \{ display: none; \}/);
});

test("You play only slides in when motion is allowed", () => {
	const at = css.indexOf("@media (prefers-reduced-motion: no-preference) {\n\t#analysisBotNote");
	const motion = css.slice(at, css.indexOf("\n}", at));
	assert.match(motion, /#analysisSideField \{ animation: sideIn /);
	assert.match(motion, /@keyframes sideIn/);
	assert.equal(css.match(/#analysisSideField[^{]*\{[^}]*animation/g).length, motion.match(/#analysisSideField[^{]*\{[^}]*animation/g).length, "no animation outside that block");
	assert.equal(css.match(/@keyframes sideIn/g).length, 1);
});

test("picking a bot from Off starts You play on the side at the bottom; Flip Board doesn't change it", () => {
	assert.match(page, /if \(botSelect\.value && sideField\.hidden\) \{ sideSelect\.value = game\.viewColor; \}/);
	assert.equal(page.match(/sideSelect\.value =(?!=)/g).length, 1, "set only on the move from Off to a bot");
});

test("changing You play tells the board", () => {
	assert.match(page, /sideSelect\.addEventListener\("change", botChanged\)/);
	assert.match(page, /userSide: function \(\) \{ return sideSelect\.value; \}|userSide: \(\) => sideSelect\.value/);
});

test("the engine panel learns whose turn it is from the page", () => {
	const exported = page.slice(page.indexOf("module.exports = {"));
	assert.match(exported, /\bbotTurn\b/);
	assert.match(exported, /\bonBotChange\b/);
});

test("the bot is sent only the position and the level, never what the engine shows", () => {
	assert.doesNotMatch(page, /enginePanel|\.\.\/engine\//);
	assert.match(page, /askBot: function \(fen, level\) \{ return botMove\(game\.GAME_URL, fen, level\); \}/);
});

test("a changed pick tells the board, which drops a reply on its way", () => {
	assert.match(page, /botSelect\.addEventListener\("change", pickChanged\)/);
	assert.match(page, /function pickChanged\(\) \{[\s\S]*?botChanged\(\);\n\}/);
});

test("every bot line has a Spanish text", () => {
	const es = require("../../src/js/i18n/es/game.json");
	for (const text of ["Play against", "Off", "You play", "White", "Black", "You move both sides.", "{name} plays White and replies to each of your moves.", "{name} plays Black and replies to each of your moves.", "{name} is thinking", "Your move.", "{name} couldn't move. Try again.", "{name} to move.", "Try again", "Move now", "Lines are hidden while {name} moves."]) {
		assert.ok(es[text], text);
	}
	for (const gone of ["{name} replies to each move you make.", "{name} couldn't move. Try again, or play its move yourself."]) {
		assert.ok(!(gone in es), `${gone} is no longer said`);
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

test("on the bot's turn the engine lines' box keeps its room and says why it is empty", () => {
	assert.match(rule("#engineLines.sealed"), /min-height: 136px;/); // THREE 44PX ROWS & THEIR GAPS: NOTHING BELOW JUMPS EACH MOVE
	assert.match(css, /#engineLines\.sealed li \{ display: none; \}/);
	assert.match(rule("#engineLines.sealed::before"), /content: attr\(data-sealed\);/); // THE SENTENCE enginePanel.js SETS
});
