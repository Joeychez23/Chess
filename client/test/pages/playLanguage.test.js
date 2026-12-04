/*
 *  playLanguage.test.js  --  chess frontend tests
 *	The game screen in the reader's language: the play page starts its language before it writes text, a quick chat message reads in
 *	the reader's language while a typed one stays as typed, a bot's lines go through localBot & the one-line result titles stay short
 *
 */

globalThis.CHESS_SPANISH = true; // SPANISH IS OFF IN THE APP UNTIL IT IS FINISHED; THESE TESTS KEEP IT WORKING
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");
const { QUICK_MESSAGES, messageText } = require("../../src/js/gameplay/chat/rules.js");

const SRC = path.join(__dirname, "../../src/js");
const game = require("../../src/js/i18n/es/game.json");
const spanish = makeI18n({ lang: "es", words: game });

test("the page starts its language before it writes text", () => {
	const source = fs.readFileSync(path.join(SRC, "pages/play/index.js"), "utf8");
	const start = source.indexOf("startLanguage()");
	assert.notEqual(start, -1, "pages/play/index.js calls startLanguage()");
	const firstWrite = source.search(/\.(innerText|textContent|innerHTML)\s*=/);
	assert.ok(start < firstWrite, "startLanguage() comes before the first text the page writes");
	assert.ok(start < source.indexOf("require(\"../../gameplay/index.js\")"), "and before the game's modules load (some set their words on load)");
	const draw = source.indexOf("renderSiteNav({");
	assert.ok(draw != -1 && draw < start, "the menu's #langBtn (siteNav.js, translate=no) is drawn before startLanguage() fills it");
});

test("a quick message is shown in the reader's language and a typed one as typed", () => {
	assert.equal(messageText("Good game", spanish.t), "Buena partida");
	assert.equal(messageText("Good game!", spanish.t), "Good game!");
	assert.equal(messageText("Draw", spanish.t), "Draw", "a typed word that is also a dictionary key stays as typed");
	for (const text of QUICK_MESSAGES) {
		assert.notEqual(messageText(text, spanish.t), text, `${text} has Spanish`);
		assert.equal(messageText(text, makeI18n({ lang: "en" }).t), text, `${text} in English`);
	}
});

test("the chat's notes, which rules.js keeps in English, all have Spanish", () => {
	const { canSend } = require("../../src/js/gameplay/chat/rules.js");
	for (const [mine, theirs] of [["off", "on"], ["on", "off"], ["quick", "on"], ["on", "quick"]]) {
		const note = canSend(mine, theirs).note;
		assert.ok(game[note], note);
		assert.equal(spanish.t(note, { name: "Bob" }).includes("Bob"), note.includes("{name}"), note);
	}
});

test("the result titles are Spanish and fit one line", () => {
	assert.equal(spanish.t("White Wins!"), "¡Ganan blancas!");
	assert.equal(spanish.t("Black Wins!"), "¡Ganan negras!");
	assert.equal(spanish.t("Draw", {}, "result"), "Tablas");
	assert.notEqual(spanish.t("Draw", {}, "result"), spanish.t("Offer Draw"));
	assert.equal(spanish.t("White Forfeits"), "Abandonan blancas"); // ONE WHOLE KEY PER SIDE, AGREEING LIKE "¡Ganan blancas!"
	assert.equal(spanish.t("Black Forfeits"), "Abandonan negras");
	const source = fs.readFileSync(path.join(SRC, "gameplay/menu/endGame.js"), "utf8");
	assert.match(source, /t\("Black Forfeits"\) : t\("White Forfeits"\)/, "the winner's colour picks the whole title");
	assert.ok(!("{name} Forfeits" in game), "no title is joined from a translated colour");
});

test("the monitor's fallback words read in the reader's language", () => {
	const i18nPath = require.resolve("../../src/js/i18n/index.js");
	const dataPath = require.resolve("../../src/js/gameplay/monitor/data.js");
	const saved = globalThis.localStorage;
	globalThis.localStorage = { getItem: () => "es" };
	delete require.cache[i18nPath];
	delete require.cache[dataPath];
	try {
		const { whoFrom, materialText } = require(dataPath);
		assert.equal(whoFrom(null), "INVITADO");
		assert.equal(whoFrom("Joe"), "Joe", "a name is drawn as typed");
		assert.equal(materialText(3), "BLANCAS +3");
		assert.equal(materialText(-2), "NEGRAS +2");
	} finally {
		globalThis.localStorage = saved;
		delete require.cache[i18nPath];
		delete require.cache[dataPath];
	}
	const source = fs.readFileSync(path.join(SRC, "gameplay/monitor/index.js"), "utf8");
	for (const word of ["Computer", "Opponent", "Player"]) {
		assert.ok(!source.includes(`|| "${word}"`), `${word} is not left in English`);
		assert.ok(source.includes(`|| t("${word}")`), `${word} goes through t`);
	}
	assert.equal(spanish.t("Computer"), "Computadora");
	assert.equal(spanish.t("Opponent"), "Rival");
	assert.equal(spanish.t("Player"), "Jugador");
});

test("the chat's own connection errors read in Spanish", () => {
	assert.equal(spanish.tm("Not connected"), "No conectado");
	assert.equal(spanish.tm("Not sent. Check your connection"), "No enviado. Revisa tu conexión");
});

test("the game screen's Spanish uses the agreed chess and offer terms", () => {
	for (const [key, es] of [
		["Evaluation: White's win chance is {chance}%", "Evaluación: las blancas tienen un {chance}% de probabilidad de ganar"],
		["Takeback Asked", "Petición enviada"],
		["This forfeits your other open game. Press Restart again to start a new one.", "Esto hará que abandones tu otra partida abierta. Pulsa Reiniciar otra vez para empezar una nueva."],
		["The server isn't answering. The board was reset. Try your move again.", "El servidor no responde. Se restableció el tablero; vuelve a intentar tu jugada."],
	]) { assert.equal(game[key], es, key); }
});

test("a bot's lines are read through localBot before one is picked", () => {
	const botsPath = require.resolve("../../src/js/i18n/bots.js");
	const indexPath = require.resolve("../../src/js/gameplay/bots/index.js");
	const saved = [require.cache[botsPath], require.cache[indexPath]];
	const seen = [];
	require.cache[botsPath] = { id: botsPath, filename: botsPath, loaded: true, exports: { localBot: (level, bot) => { seen.push(level); return { ...bot, lines: { start: ["Hola"] } }; } } };
	delete require.cache[indexPath];
	try {
		const { pickLine } = require(indexPath);
		assert.equal(pickLine({ level: 600, name: "Ada", lines: { start: ["Hello"] } }, "start", () => 0), "Hola");
		assert.deepEqual(seen, [600]);
	} finally {
		require.cache[botsPath] = saved[0];
		require.cache[indexPath] = saved[1];
		if (!saved[0]) { delete require.cache[botsPath]; }
		if (!saved[1]) { delete require.cache[indexPath]; }
	}
});

test("an aborted game's reason reads \"Game aborted\", in Spanish too", () => {
	const { reasonLine } = require("../../src/js/pages/utils/resultReasons.js");
	assert.equal(reasonLine("abort"), "Game aborted");
	assert.equal(spanish.t("Game aborted"), "Partida anulada");
	assert.equal(require("../../src/js/i18n/es/home.json")["Game aborted"], "Partida anulada", "Home's finished games");
	assert.ok(game["Make your first move within 30 seconds or the game is aborted."], "the first-move warning has Spanish");
});

test("the result for an aborted game is \"Game aborted\" with no Draw beside it", () => {
	const source = fs.readFileSync(path.join(SRC, "gameplay/menu/endGame.js"), "utf8");
	const body = /export function showResult\(result\) \{([\s\S]*?)\n\}/.exec(source)[1];
	const { reasonLine } = require("../../src/js/pages/utils/resultReasons.js");
	const resultDisplay = {};
	const resultReason = {};
	new Function("result", "resultDisplay", "resultReason", "t", "reasonLine", body)({ winner: "draw", reason: "abort" }, resultDisplay, resultReason, makeI18n({ lang: "en" }).t, reasonLine);
	assert.equal(resultDisplay.innerText, "Game aborted");
	assert.ok(!`${resultDisplay.innerText} ${resultReason.innerText}`.includes("Draw"));
	assert.equal(resultReason.hidden, true, "no line under the title");
	new Function("result", "resultDisplay", "resultReason", "t", "reasonLine", body)({ winner: "draw", reason: "agreement" }, resultDisplay, resultReason, makeI18n({ lang: "en" }).t, reasonLine);
	assert.equal(resultDisplay.innerText, "Draw", "another draw still reads Draw");
});
