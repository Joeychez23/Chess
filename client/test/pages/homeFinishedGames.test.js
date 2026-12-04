// HOME'S FINISHED-GAMES REASON (D16), PLAY AI'S 503 & A CHESS CARDS GAME SEEN FROM HOME (IT LIVES ON /experimental).
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS settingsUx.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { t, tm } = require("../../src/js/i18n/index.js"); // THE PAGE'S t & tm, ENGLISH IN NODE

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
const body = (name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const NOT_CLOSED = "Your other game couldn't be closed. Try again.";

const reasonLine = (r) => ({ king: "by taking the King", checkmate: "by Checkmate", timeout: "on time" })[r] || "";
const reasonText = (r) => new Function("reasonLine", "reason", "t", body("reasonText"))(reasonLine, r, t);

test("the finished-games reason uses reasonLine, first letter upper case; the raw word only with no line", () => {
	assert.equal(reasonText("king"), " // By taking the King");
	assert.equal(reasonText("checkmate"), " // By Checkmate");
	assert.equal(reasonText("timeout"), " // On time");
	assert.equal(reasonText("forfeit"), " // Forfeit"); // NO LINE: TODAY'S RAW WORD
	assert.equal(reasonText(null), "");
	assert.equal(reasonText(""), "");
	assert.match(body("listFinishedGames"), /reasonText\(game\.reason\)/);
});

test("an aborted finished game reads Aborted once, with no Draw and no repeated reason", () => {
	const node = () => { const parts = {}; return { set innerHTML(v) {}, querySelector: (q) => (parts[q] ||= {}), parts }; };
	const finishedList = { replaceChildren(...rows) { this.rows = rows; } };
	const document = { createElement: () => ({ ...node(), append(child) { this.child = child; } }) };
	const abortLine = (r) => (r == "abort" ? "Game aborted" : reasonLine(r));
	const reasonTextOf = (r) => new Function("reasonLine", "reason", "t", body("reasonText"))(abortLine, r, t);
	new Function("gameData", "levels", "document", "finishedList", "noFinished", "opponentText", "reasonText", "colorText", "t", "showRecentRows", "recentExpanded", body("listFinishedGames"))(
		{ closed_game_list: [{ game_id: "g1", winner: "draw", reason: "abort", player_color: "w" }] }, {}, document, finishedList, {}, () => "vs Bob", reasonTextOf, () => "You play white", t, () => {}, false);
	const link = finishedList.rows[0].child;
	assert.equal(link.parts[".label"].innerText, "Aborted");
	assert.equal(link.parts[".gameInfo"].innerText, "vs Bob // You play white");
});

test("Play AI's 503 has the same two lines under its own box, as Chess Cards' does on /experimental", () => {
	const line = source.split("\n").find((l) => l.includes("status == 503") && l.includes("soloNote"));
	assert.ok(line && line.includes(NOT_CLOSED) && line.includes("A new game couldn't be started. Try again.") && line.includes("confirmNewGame ?"));
});

test("an open card game isn't drawn in Play the AI: New game, and a line that says starting one forfeits it", async () => {
	const btn = { innerText: "Play AI", classList: { replace() {} } }, note = { innerText: "" }, shown = [];
	const run = new Function("openGame", "t", "optNewSoloBtn", "soloNote", "showCurrentGame", "soloBox", "encodeURIComponent",
		`let CURRENT_GAME_ID = null; return (async (gameId) => {${body("loadCurrentGame")}\n})("c1").then(() => CURRENT_GAME_ID);`);
	const current = await run(async () => ({ mode: "cards" }), t, btn, note, async (box, game, href) => shown.push(href), {}, encodeURIComponent);
	assert.equal(current, "c1", "the first press still warns before the forfeit");
	assert.equal(btn.innerText, "New game");
	assert.equal(note.innerText, "Your Chess Cards game is open. A new game here forfeits it.");
	assert.deepEqual(shown, []);
	assert.doesNotMatch(source, /cardsBox|optNewCards|newCardsGame/, "Home has no Chess Cards box any more");
});
