/*
 *  puzzleRules.test.js  --  data service tests
 *	Puzzle Rows (utils/puzzleData.js)
 *  A Lichess puzzle CSV row to a puzzle, its rating band, which puzzles a band keeps, and the puzzle_db items the import writes
 *
 */

require("../helpers/env.js");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseRow, rangeBands, validRange, bandOf, pickHash, pickKey, pickKeyAfter, puzzleItems, keepBest, finish, nextSendAt } = require("../../utils/puzzleData.js");
const { writeRequests } = require("../../scripts/importPuzzles.js");

const SAME_HEX = ["pz02gt", "pz1ehe"]; // THEIR SHA256 BOTH START c489b059

const ROW = "00sHx,q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17,e8d7 a2e6 d7d8 f7f8,1760,80,83,72,mate mateIn2 middlegame short,https://lichess.org/yyznGmXs/black#34,Italian_Game";
test("a row becomes a puzzle with only the known themes", () => {
	assert.deepEqual(parseRow(ROW), { id: "00sHx", fen: "q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17",
		moves: ["e8d7", "a2e6", "d7d8", "f7f8"], rating: 1760, rd: 80, popularity: 83, plays: 72,
		themes: ["mateIn2", "middlegame"], url: "https://lichess.org/yyznGmXs/black#34" });
});
test("a row with columns Lichess added at the end is still read", () => {
	assert.equal(parseRow(`${ROW},`).id, "00sHx"); // ...,OpeningTags,DailyDate
});
test("rows that can't be used are null", () => {
	assert.equal(parseRow("PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags"), null);
	assert.equal(parseRow(ROW.replace("e8d7 a2e6 d7d8 f7f8", "e8d7 a2e6 d7d8")), null); // ODD
	assert.equal(parseRow(ROW.replace("a2e6", "a2e9")), null);
	assert.equal(parseRow(ROW.replace("q3k1nr", "q3k1nrr")), null);
	assert.equal(parseRow(ROW.replace("https://lichess.org", "https://evil.example")), null);
	assert.equal(parseRow("a,b"), null);
});
test("bands are 50 wide and clamped", () => {
	assert.deepEqual([399, 600, 1760, 1799, 3300].map(bandOf), [600, 600, 1750, 1750, 2800]);
});
test("a puzzle is one puzzle item and a band item per theme plus one", () => {
	const items = puzzleItems(parseRow(ROW));
	assert.deepEqual(items.map((i) => i.pk.S), ["p#00sHx", "b#1750", "b#1750#mateIn2", "b#1750#middlegame"]);
	assert.match(items[1].sk.S, /^[0-9a-f]{8}#00sHx$/);
	assert.equal(items[1].sk.S, pickKey("00sHx"));
	assert.equal(items[0].moves.S, "e8d7 a2e6 d7d8 f7f8");
});
test("two puzzles whose hashes start with the same 8 hex characters get different pick keys", () => {
	const [a, b] = SAME_HEX.map(pickKey);
	assert.equal(a, "c489b059#pz02gt");
	assert.equal(b, "c489b059#pz1ehe");
	assert.equal(pickHash("pz02gt"), "c489b059");
	assert.equal(pickKeyAfter("pz02gt"), "c489b059#pz02gt#");
	assert.ok(pickKey("pz02gt") < pickKeyAfter("pz02gt") && pickKeyAfter("pz02gt") < "c489b059#pz02gt0", "before any longer id under the same 8 hex");
});

test("the import deletes each old 8 hex pick key once, right after its puzzle's new pick item", () => {
	const puzzles = SAME_HEX.map((id) => ({ id, fen: "8/8/8/8/8/8/8/8 w - - 0 1", moves: ["a1a2", "a2a3"], rating: 1400, rd: 80, themes: [], url: "https://lichess.org/x" }));
	const requests = writeRequests(puzzles);
	const keys = requests.map((r) => r.PutRequest ? `put ${r.PutRequest.Item.pk.S} ${r.PutRequest.Item.sk.S}` : `delete ${r.DeleteRequest.Key.pk.S} ${r.DeleteRequest.Key.sk.S}`);
	assert.deepEqual(keys, ["put p#pz02gt p", "put b#1400 c489b059#pz02gt", "delete b#1400 c489b059", "put p#pz1ehe p", "put b#1400 c489b059#pz1ehe"]);
});

test("each band keeps its most popular", () => {
	const kept = new Map();
	for (let i = 0; i < 50; i++) { keepBest(kept, { id: `p${i}`, rating: 1500, popularity: i, plays: 1 }, 5); }
	assert.deepEqual(finish(kept, 5).map((p) => p.id), ["p49", "p48", "p47", "p46", "p45"]);
});
test("a number column must be digits only, and the rating above 0", () => {
	const swap = (column, value) => { const columns = ROW.split(","); columns[column] = value; return parseRow(columns.join(",")); };
	for (const column of [3, 4, 5, 6]) {
		for (const value of ["1e3", "0x10", "", " 5", "-5", "1.5"]) { assert.equal(swap(column, value), null, `column ${column} "${value}"`); }
	}
	assert.equal(swap(3, "0"), null);
	assert.equal(swap(4, "0").rd, 0);
});
test("a theme repeated in a row is kept once, so a batch never holds the same key twice", () => {
	const puzzle = parseRow(ROW.replace("mate mateIn2 middlegame", "mateIn2 middlegame mateIn2 middlegame"));
	assert.deepEqual(puzzle.themes, ["mateIn2", "middlegame"]);
	assert.deepEqual(puzzleItems(puzzle).map((i) => i.pk.S), ["p#00sHx", "b#1750", "b#1750#mateIn2", "b#1750#middlegame"]);
});
// Runs a writer that paces with nextSendAt, with stalls, and returns the most items any 1 s window held
function busiestSecond(rate, counts, stallAt) {
	let now = 0;
	let recent = [];
	const sends = [];
	counts.forEach((count, k) => {
		if (stallAt.includes(k)) { now += 3000; }
		const at = nextSendAt(recent, count, rate, now);
		assert.ok(at >= now);
		recent = [...recent, { at, count }].filter((send) => send.at > at - 1000);
		sends.push({ at, count });
		now = at + 5; // each call takes 5 ms
	});
	return Math.max(...sends.map(({ at }) => sends.filter((send) => send.at >= at && send.at < at + 1000).reduce((sum, send) => sum + send.count, 0)));
}
test("pacing never sends more than the rate in any second, also after a stall", () => {
	const counts = Array.from({ length: 300 }, (_, k) => (k % 7 == 3 ? 9 : 25)); // some resends of part of a batch
	assert.ok(busiestSecond(500, counts, [40, 41, 120, 200]) <= 500);
	assert.ok(busiestSecond(60, counts.slice(0, 40), [10]) <= 60);
	assert.equal(busiestSecond(500, Array(20).fill(25), []), 500); // the cap is reached, not undershot
});
test("the first send after a stall goes at once", () => {
	assert.equal(nextSendAt([{ at: 0, count: 25 }], 25, 500, 3000), 3000);
	assert.equal(nextSendAt([], 25, 500, 7), 7);
	assert.equal(nextSendAt([{ at: 100, count: 400 }, { at: 200, count: 100 }], 25, 500, 300), 1100);
});

test("a range reads its four 50 point bands, the top range only its own", () => {
	assert.deepEqual(rangeBands(1400), [1400, 1450, 1500, 1550]);
	assert.deepEqual(rangeBands(600), [600, 650, 700, 750]);
	assert.deepEqual(rangeBands(2800), [2800]);
	assert.equal(validRange(1400, 1500), false);
});
