// THE PROFILE PAGE'S WORDS FOR THE RECORD (AND ITS LINE), THE RATING & A GAME'S RESULT (client/src/js/pages/profile/text.js)

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordLine, resultWord, recordScore, recordCounts, ratingCaption, ratingTrend, trendLine, resultMark, formLabel } = require("../../src/js/pages/profile/text.js");

const points = (ratings) => ratings.map((rating, at) => ({ at, rating }));
const rising = points([1500, 1490, 1480, 1470, 1460, 1450, 1460, 1470, 1480, 1490, 1500, 1506]);
const falling = points([1500, 1484, 1483, 1484, 1460, 1445, 1431]);

test("a score counts a draw as half", () => {
	assert.equal(recordScore({ wins: 14, draws: 3, losses: 11 }), 55);
	assert.equal(recordScore({ wins: 19, draws: 4, losses: 21 }), 48);
	assert.equal(recordScore({}), null);
	assert.equal(recordScore(undefined), null);
});

test("the record counts read as words", () => {
	assert.deepEqual(recordCounts({ wins: 1, draws: 0, losses: 2 }), ["1 won", "0 drawn", "2 lost"]);
	assert.deepEqual(recordCounts(undefined), ["0 won", "0 drawn", "0 lost"]);
});

test("the rating caption says provisional until 10 games", () => {
	assert.equal(ratingCaption({ rating: 1431, provisional: true, rated_games: 6 }), "Provisional · 6 of 10 rated games");
	assert.equal(ratingCaption({ rating: 1487, provisional: false, rated_games: 34 }), "Rating · 34 rated games");
	assert.equal(ratingCaption({ rating: 1500, provisional: false, rated_games: 1 }), "Rating · 1 rated game");
});

test("the trend covers the last 10 games, or all of them when fewer", () => {
	assert.deepEqual(ratingTrend(rising), { change: 16, games: 10 });
	assert.deepEqual(ratingTrend(falling), { change: -69, games: 6 });
	assert.equal(ratingTrend(points([1500])), null);
	assert.equal(ratingTrend([]), null);
	assert.equal(ratingTrend(undefined), null);
});

test("the trend line signs the change and names the best", () => {
	assert.equal(trendLine(rising), "+16 in the last 10 games · best 1506");
	assert.equal(trendLine(falling), "−69 in the last 6 games · best 1500");
	assert.equal(trendLine(points([1500, 1500])), "±0 in 1 game · best 1500");
	assert.equal(trendLine(points([1500])), "");
	assert.equal(trendLine(rising, false), "+16 in the last 10 games"); // A PART HISTORY: ITS HIGHEST ISN'T THE BEST EVER
});

test("a result mark is a letter, aborted is a dash", () => {
	assert.deepEqual(resultMark({ winner: "w", player_color: "w", reason: "checkmate" }), { kind: "w", letter: "W" });
	assert.deepEqual(resultMark({ winner: "b", player_color: "w", reason: "resign" }), { kind: "l", letter: "L" });
	assert.deepEqual(resultMark({ winner: "draw", player_color: "b", reason: "stalemate" }), { kind: "d", letter: "D" });
	assert.deepEqual(resultMark({ winner: "draw", player_color: "b", reason: "abort" }), { kind: "a", letter: "–" });
});

test("the form strip is read out as counts", () => {
	const games = [{ winner: "w", player_color: "w" }, { winner: "w", player_color: "b" }, { winner: "draw", player_color: "w", reason: "abort" }];
	assert.equal(formLabel(games), "Last 3 games: 1 won, 0 drawn, 1 lost");
	assert.equal(formLabel([games[0]]), "Last 1 game: 1 won, 0 drawn, 0 lost");
});

/* ---------------------------------------------------------------- */
// the record line & the result word
/* ---------------------------------------------------------------- */

test("the record line", () => {
	assert.equal(recordLine({ wins: 3, losses: 1, draws: 2 }), "3 W // 1 L // 2 D");
	assert.equal(recordLine(undefined), "0 W // 0 L // 0 D");
});

test("the result is from the profile owner's side", () => {
	assert.equal(resultWord({ winner: "w", player_color: "w" }), "Won");
	assert.equal(resultWord({ winner: "w", player_color: "b" }), "Lost");
	assert.equal(resultWord({ winner: "draw", player_color: "b" }), "Draw");
});

test("an aborted game reads Aborted, not Draw", () => {
	assert.equal(resultWord({ winner: "draw", reason: "abort", player_color: "b" }), "Aborted");
});
