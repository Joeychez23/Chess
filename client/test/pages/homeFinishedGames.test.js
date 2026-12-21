// HOME'S FINISHED-GAMES REASON, PLAY AI'S 503 & A CHESS CARDS GAME SEEN FROM HOME (IT LIVES ON /experimental).
// HOME NEEDS ITS DOM AS IT LOADS, SO EACH FUNCTION'S SOURCE IS RUN ON STUBS (AS settingsUx.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, functionBody } = require("../helpers/source.js");
const { t, tm } = require("../../src/js/i18n/index.js"); // THE PAGE'S t & tm, ENGLISH IN NODE
const { resultWord, reasonTail } = require("../../src/js/pages/utils/gameText.js"); // MOVED OUT OF HOME (SHARED WITH THE PROFILE)
const { reviewable } = require("../../src/js/gameplay/review/reviewable.js");

const source = readSrc("js/pages/home/index.js");
const body = (name) => functionBody(source, name);
const NOT_CLOSED = "Your other game couldn't be closed. Try again.";
const markOpenGame = (btn) => new Function("btn", "t", functionBody(readSrc("js/pages/utils/index.js"), "markOpenGame"))(btn, t); // utils/index.js, SHARED WITH /experimental & GUEST

const reasonText = (r) => new Function("reason", "t", "reasonTail", body("reasonText"))(r, t, reasonTail);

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
	new Function("gameData", "levels", "document", "finishedList", "noFinished", "opponentText", "reasonText", "colorText", "t", "fitRecentRows", "resultWord", "reviewable", body("listFinishedGames"))(
		{ closed_game_list: [{ game_id: "g1", winner: "draw", reason: "abort", player_color: "w" }] }, {}, document, finishedList, {}, () => "vs Bob", reasonText, () => "You play white", t, () => {}, resultWord, reviewable);
	const link = finishedList.rows[0].child;
	assert.equal(link.parts[".label"].innerText, "Aborted");
	assert.equal(link.parts[".gameInfo"].innerText, "vs Bob // You play white");
});

test("a finished game gets a Review link only with 1 to 400 moves, or with no count from an older data service", () => {
	const listed = (moveCount) => {
		const node = () => ({ set innerHTML(v) {}, querySelector: () => ({}), setAttribute() {} });
		const finishedList = { replaceChildren(...rows) { this.rows = rows; } };
		const document = { createElement: () => ({ ...node(), children: [], append(child) { this.children.push(child); } }) };
		new Function("gameData", "levels", "document", "finishedList", "noFinished", "opponentText", "reasonText", "colorText", "t", "fitRecentRows", "resultWord", "reviewable", body("listFinishedGames"))(
			{ closed_game_list: [{ game_id: "g1", winner: "w", reason: "forfeit", player_color: "w", move_count: moveCount }] }, {}, document, finishedList, {}, () => "vs Bob", reasonText, () => "You play white", t, () => {}, resultWord, reviewable);
		return finishedList.rows[0].children.length; // THE GAME'S LINK, & ITS REVIEW LINK WHEN THERE IS ONE
	};
	assert.equal(listed(0), 1);
	assert.equal(listed(401), 1);
	assert.equal(listed(30), 2);
	assert.equal(listed(null), 2);
	assert.equal(listed(undefined), 2);
});

test("Play AI's 503 has the same two lines under its own box, as Chess Cards' does on /experimental", () => {
	const line = source.split("\n").find((l) => l.includes("status == 503") && l.includes("soloNote"));
	assert.ok(line && line.includes(NOT_CLOSED) && line.includes("A new game couldn't be started. Try again.") && line.includes("confirmNewGame ?"));
});

test("an open card game isn't drawn in Play the AI: New game, and a line that says starting one forfeits it", async () => {
	const btn = { innerText: "Play AI", classList: { replace() {} } }, note = { innerText: "" }, shown = [];
	const run = new Function("fetchOpenGame", "CHESS_URL", "PLAYER_ID", "t", "markOpenGame", "optNewSoloBtn", "soloNote", "showCurrentGame", "soloBox", "encodeURIComponent",
		`let CURRENT_GAME_ID = null; return (async (gameId) => {${body("loadCurrentGame")}\n})("c1").then(() => CURRENT_GAME_ID);`);
	const current = await run(async () => ({ mode: "cards" }), "/api/chess", "p1", t, markOpenGame, btn, note, async (box, game, href) => shown.push(href), {}, encodeURIComponent);
	assert.equal(current, "c1", "the first press still warns before the forfeit");
	assert.equal(btn.innerText, "New game");
	assert.equal(note.innerText, "Your Chess Cards game is open. A new game here forfeits it.");
	assert.deepEqual(shown, []);
	assert.doesNotMatch(source, /cardsBox|optNewCards|newCardsGame/, "Home has no Chess Cards box any more");
});
