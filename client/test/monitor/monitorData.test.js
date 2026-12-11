/*
 *  monitorData.test.js  --  chess frontend tests
 *	The monitor's game data (client/src/js/gameplay/monitor/data.js): actions, result & material text, scores, plies, names & offers.
 *	Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { actionsFrom, resultText, materialText, trimScores, plyOf, startPlyFor, whoFrom, offerFrom } = require("../../src/js/gameplay/monitor/data.js");

describe("monitorData", () => {
	describe("the monitor's data", () => {
		test("the material lead reads WHITE +3 / BLACK +2, nothing when even", () => {
			assert.equal(materialText(3), "WHITE +3");
			assert.equal(materialText(-2), "BLACK +2");
			assert.equal(materialText(0), "");
		});
		test("an action is enabled exactly when its menu item isn't hidden or unavailable", () => {
			const items = { hint: { hidden: false, unavailable: false, text: "Hint" }, takeback: { hidden: false, unavailable: true, text: "Takeback Asked" }, draw: { hidden: true, unavailable: false, text: "Offer Draw" }, restart: { hidden: false, unavailable: false, text: "Forfeit" }, pgn: { hidden: true, unavailable: false, text: "Download PGN" } };
			assert.deepEqual(actionsFrom(items), [
				{ id: "hint", label: "HINT", shown: true, enabled: true },
				{ id: "takeback", label: "TAKEBACK ASKED", shown: true, enabled: false },
				{ id: "draw", label: "OFFER DRAW", shown: false, enabled: false },
				{ id: "restart", label: "FORFEIT", shown: true, enabled: true },
				{ id: "pgn", label: "DOWNLOAD PGN", shown: false, enabled: false },
			]);
		});
		test("the result reads as the menu's title and reason", () => {
			assert.equal(resultText("White Wins!", "by Checkmate"), "WHITE WINS! BY CHECKMATE");
			assert.equal(resultText("Draw", ""), "DRAW");
		});
		test("scores past the last ply are dropped, missing ones are null", () => {
			assert.deepEqual(trimScores([50, 54, 61, 70], 2), [50, 54, 61]);
			assert.deepEqual(trimScores([50], 3), [50, null, null, null]);
		});
		test("a missing menu item is a hidden action", () => {
			assert.deepEqual(actionsFrom({}).map((a) => [a.id, a.shown, a.enabled]), [["hint", false, false], ["takeback", false, false], ["draw", false, false], ["restart", false, false], ["pgn", false, false]]);
		});
		test("a board's ply counts the moves from the standard start", () => {
			assert.equal(plyOf("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"), 0);
			assert.equal(plyOf("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"), 1);
			assert.equal(plyOf("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3"), 4);
			assert.equal(plyOf(""), 0);
		});
		test("the start ply comes only from a game with start_params, a move's answer keeps it", () => {
			const setUp = { start_params: { fen: "8/8/8/8/8/8/4k3/4K2R w K - 0 10" } };
			assert.equal(startPlyFor(0, setUp), 18);
			assert.equal(startPlyFor(18, { game_board: "8/8/8/8/8/8/4k3/4K1R1 b - - 1 10" }), 18);
			assert.equal(startPlyFor(18, { start_params: {} }), 0);
			assert.equal(startPlyFor(5, null), 5);
		});
		test("no username reads GUEST", () => {
			assert.equal(whoFrom(null), "GUEST");
			assert.equal(whoFrom(""), "GUEST");
			assert.equal(whoFrom(undefined), "GUEST");
			assert.equal(whoFrom(42), "GUEST");
		});
		test("a username the font draws is kept as it is, case and all", () => {
			assert.equal(whoFrom("joe_s-1"), "joe_s-1");
			assert.equal(whoFrom("abcdefghijklmnopqrst"), "abcdefghijklmnopqrst"); // 20 LETTERS, NOT CUT HERE
			assert.equal(whoFrom("\u25C0joe\u2026"), "joe"); // THE SCREEN'S ARROWS & ELLIPSIS ARE NOT A NAME'S
			assert.equal(whoFrom("Joe"), "Joe");
		});
		test("a username's accents are dropped, its letters kept", () => {
			assert.equal(whoFrom("Zoë"), "Zoe");
			assert.equal(whoFrom("Ångström"), "Angstrom");
		});
		test("letters the font cannot draw are removed, and a name left empty reads GUEST", () => {
			assert.equal(whoFrom("joe😀"), "joe");
			assert.equal(whoFrom("  ann@home  "), "annhome");
			assert.equal(whoFrom("😀😀"), "GUEST");
			assert.equal(whoFrom("   "), "GUEST");
		});
		test("an incoming offer outranks a sent one", () => {
			assert.equal(offerFrom(false, true), "incoming");
			assert.equal(offerFrom(true, false), "sent");
			assert.equal(offerFrom(true, true), "incoming");
			assert.equal(offerFrom(false, false), null);
		});
	});
});
