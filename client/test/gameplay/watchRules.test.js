// THE SPECTATOR BOARD'S RULES (client/src/js/gameplay/watch/rules.js): WHETHER A REFETCHED GAME SLIDES ONE MOVE IN, IS SET AT ONCE OR CHANGES
// NOTHING, & THE WATCHER COUNT'S & THE TITLE'S TEXTS

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess, DEFAULT_POSITION } = require("chess.js");
const { watchStep, watcherText, watchTitle, offerText, watchClockNames, othersEvent, refetchOutcome, catchesUpOnJoin, slideStarted, SLIDE_LIMIT_MS } = require("../../src/js/gameplay/watch/rules.js");

const START = DEFAULT_POSITION;

/**
 * @description The board after some moves from a start position
 */
function board(moves, fen = START) {
	const chess = new Chess(fen);
	for (const san of moves) { chess.move(san); }
	return chess.fen();
}

test("nothing new is nothing", () => {
	const B1 = board(["e4"]);
	assert.equal(watchStep({ moves: ["e4"], board: B1, state: "OPEN" }, { moves: ["e4"], game_board: B1, state: "OPEN" }).kind, "none");
});

test("one new move slides", () => {
	const step = watchStep({ moves: ["e4"], board: board(["e4"]), state: "OPEN" }, { moves: ["e4", "e5"], game_board: board(["e4", "e5"]), state: "OPEN" });
	assert.equal(step.kind, "slide");
	assert.equal(step.move.from, "e7");
	assert.equal(step.move.to, "e5");
});

test("a promotion slides with its piece", () => {
	const fen = "8/P6k/8/8/8/8/8/K7 w - - 0 1";
	const step = watchStep({ moves: [], board: fen, state: "OPEN" }, { moves: ["a8=Q"], game_board: board(["a8=Q"], fen), state: "OPEN", start_params: { fen } });
	assert.equal(step.kind, "slide");
	assert.equal(step.move.from, "a7");
	assert.equal(step.move.to, "a8");
	assert.equal(step.move.promotion, "q");
});

test("two new moves jump", () => {
	const step = watchStep({ moves: ["e4"], board: board(["e4"]), state: "OPEN" }, { moves: ["e4", "e5", "Nf3"], game_board: board(["e4", "e5", "Nf3"]), state: "OPEN" });
	assert.equal(step.kind, "jump");
});

test("a takeback jumps", () => {
	const step = watchStep({ moves: ["e4", "e5"], board: board(["e4", "e5"]), state: "OPEN" }, { moves: ["e4"], game_board: board(["e4"]), state: "OPEN" });
	assert.equal(step.kind, "jump");
});

test("a different line jumps", () => {
	const step = watchStep({ moves: ["e4"], board: board(["e4"]), state: "OPEN" }, { moves: ["d4", "d5"], game_board: board(["d4", "d5"]), state: "OPEN" });
	assert.equal(step.kind, "jump");
});

test("a result without a move is set at once", () => {
	const B1 = board(["e4"]);
	assert.equal(watchStep({ moves: ["e4"], board: B1, state: "OPEN" }, { moves: ["e4"], game_board: B1, state: "CLOSED" }).kind, "jump");
});

test("moves that can't be replayed jump instead of throwing", () => {
	const step = watchStep({ moves: ["e4"], board: board(["e4"]), state: "OPEN" }, { moves: ["e4", "Qh7"], game_board: board(["e4"]), state: "OPEN" });
	assert.equal(step.kind, "jump");
});

test("the watcher count is hidden at none and counts otherwise", () => {
	assert.equal(watcherText(0), "");
	assert.equal(watcherText(1), "1 watching");
	assert.equal(watcherText(12), "12 watching");
	assert.equal(watcherText(undefined), "");
});

test("the title names both players, a missing name is Player", () => {
	assert.equal(watchTitle("alice", "bob"), "alice vs bob");
	assert.equal(watchTitle(null, "bob"), "Player vs bob");
});

test("a player skips only their own room events, a spectator hears them all", () => {
	assert.equal(othersEvent({ game_id: "1", player_id: "me" }, "me"), false);
	assert.equal(othersEvent({ game_id: "1", player_id: "them" }, "me"), true);
	assert.equal(othersEvent({ game_id: "1" }, "me"), true); // A TIMEOUT'S game-over
	assert.equal(othersEvent({ game_id: "1", player_id: "them" }, null), true);
	assert.equal(othersEvent({ game_id: "1" }, null), true);
});

test("a spectator fetches the game again after its first join", () => {
	assert.equal(catchesUpOnJoin("watch-game", false), true);
	assert.equal(catchesUpOnJoin("join-game", false), false);
	assert.equal(catchesUpOnJoin("join-game", true), true);
	assert.equal(catchesUpOnJoin("watch-game", true), true);
});

test("a refetch with no answer tries again, a refusal stops", () => {
	assert.equal(refetchOutcome({ status: 200 }), "ok");
	assert.equal(refetchOutcome(undefined), "retry");
	assert.equal(refetchOutcome({ status: 502, serverError: true }), "retry");
	assert.equal(refetchOutcome({ status: 403 }), "stop");
	assert.equal(refetchOutcome({ status: 404 }), "stop");
});

test("a slide started when a tile on the from square is sliding", () => {
	assert.equal(slideStarted([{ square: "e2", isSliding: true }, { square: "e4" }], "e2"), true);
});
test("no tile on the from square, or none sliding, means it never started", () => {
	assert.equal(slideStarted([{ square: "e4", isSliding: true }], "e2"), false);
	assert.equal(slideStarted([{ square: "e2", isSliding: false }], "e2"), false);
	assert.equal(slideStarted([], "e2"), false);
});
test("the slide time limit is longer than the longest slide", () => {
	assert.ok(SLIDE_LIMIT_MS > 7 * 263 + 100);
});

test("a standing draw offer & takeback request name who made them, and nothing standing says nothing", () => {
	const names = { white_name: "Alice", black_name: "Bob" };
	assert.equal(offerText({ ...names, draw_offer: "b", takeback_request: null }), "Bob offers a draw");
	assert.equal(offerText({ ...names, draw_offer: null, takeback_request: "w" }), "Alice asks for a takeback");
	assert.equal(offerText({ ...names, draw_offer: "w", takeback_request: "b" }), "Alice offers a draw. Bob asks for a takeback");
	assert.equal(offerText({ draw_offer: "w", takeback_request: null }), "Player offers a draw");
	assert.equal(offerText({ ...names, draw_offer: null, takeback_request: null }), "");
});

test("a spectator's clock captions put black by the top clock, with a ? while a rating is provisional", () => {
	const fetched = { white_name: "Alice", black_name: "Bob", white_rating: { rating: 1520, provisional: false }, black_rating: { rating: 1480, provisional: true } };
	assert.deepEqual(watchClockNames(fetched), { top: "Bob 1480?", bottom: "Alice 1520" });
	assert.deepEqual(watchClockNames({}), { top: "Player", bottom: "Player" });
});

test("the same moves and state on a different board jump", () => {
	const B1 = board(["e4"]);
	assert.equal(watchStep({ moves: ["e4"], board: B1, state: "OPEN" }, { moves: ["e4"], game_board: board(["d4"]), state: "OPEN" }).kind, "jump");
});
