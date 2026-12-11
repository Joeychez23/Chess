/*
 *  premoveRules.test.js  --  chess frontend tests
 *	Premoves (gameplay/premove/rules.js): when one can be queued, where a piece can be premoved & whether it plays in the position that arrived
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { premoveOpen, premoveTargets, premoveNow } = require("../../src/js/gameplay/premove/rules.js");

/** The FEN after these moves from the start */
function after(...moves) {
	const chess = new Chess();
	for (const move of moves) { chess.move(move); }
	return chess.fen();
}
const targets = (type, color, square) => premoveTargets({ type, color }, square).sort();

test("a premove can be queued on the opponent's turn of a game that's going", () => {
	assert.equal(premoveOpen({ turn: "b", playerColor: "w" }), true);
});

test("not on your own turn, after the game, on a read-only board, in a card game, while a board loads or while your own piece slides", () => {
	const open = { turn: "b", playerColor: "w" };
	assert.equal(premoveOpen({ ...open, turn: "w" }), false);
	for (const key of ["over", "readOnly", "cards", "loading", "playerSliding"]) {
		assert.equal(premoveOpen({ ...open, [key]: true }), false, key);
	}
});

test("a knight premoves to its jumps", () => {
	assert.deepEqual(targets("n", "w", "g1"), ["e2", "f3", "h3"]);
});

test("a rook premoves along its lines through anything", () => {
	const rook = targets("r", "w", "a1");
	assert.equal(rook.length, 14);
	assert.ok(rook.includes("a8") && rook.includes("h1"));
	assert.ok(!rook.includes("b2"));
});

test("a bishop has its diagonals, a queen both", () => {
	const bishop = targets("b", "w", "c1");
	assert.equal(bishop.length, 7);
	assert.ok(bishop.includes("h6") && bishop.includes("a3"));
	assert.equal(targets("q", "w", "d1").length, 21);
});

test("a king has the squares around it and, from its home square, the castling squares", () => {
	assert.deepEqual(targets("k", "w", "e1"), ["c1", "d1", "d2", "e2", "f1", "f2", "g1"]);
	const centre = targets("k", "w", "e4");
	assert.equal(centre.length, 8);
	assert.ok(!centre.includes("g4"));
	const black = targets("k", "b", "e8");
	assert.ok(black.includes("g8") && black.includes("c8"));
	assert.ok(!targets("k", "b", "e1").includes("g1")); // NOT ITS HOME SQUARE
});

test("a white pawn goes up, a black pawn down", () => {
	assert.deepEqual(targets("p", "w", "e2"), ["d3", "e3", "e4", "f3"]);
	assert.deepEqual(targets("p", "w", "e3"), ["d4", "e4", "f4"]);
	assert.deepEqual(targets("p", "b", "e7"), ["d6", "e5", "e6", "f6"]);
	assert.deepEqual(targets("p", "w", "a7"), ["a8", "b8"]);
});

test("no piece targets its own square or leaves the board", () => {
	for (const type of ["p", "n", "b", "r", "q", "k"]) {
		for (const color of ["w", "b"]) {
			for (const file of "abcdefgh") {
				for (const rank of "12345678") {
					const square = file + rank;
					for (const target of premoveTargets({ type, color }, square)) {
						assert.match(target, /^[a-h][1-8]$/, `${color}${type} ${square}`);
						assert.notEqual(target, square);
					}
				}
			}
		}
	}
});

test("a premove that is legal when it fires is played", () => {
	assert.deepEqual(premoveNow(after("e4", "e5"), { from: "g1", to: "f3" }), { from: "g1", to: "f3" });
});

test("a recapture queued onto your own piece plays once that piece was taken", () => {
	assert.deepEqual(premoveNow(after("e4", "d5", "exd5"), { from: "d8", to: "d5" }), { from: "d8", to: "d5" });
});

test("a premove the new position doesn't allow is nothing", () => {
	assert.equal(premoveNow(after("e4", "e5"), { from: "a1", to: "a4" }), null); // BLOCKED ROOK
	assert.equal(premoveNow(after("e4", "e5"), { from: "e4", to: "d5" }), null); // A PAWN'S DIAGONAL WITH NOTHING TO TAKE
	assert.equal(premoveNow(after("e4", "e5"), { from: "e2", to: "e3" }), null); // NO PIECE THERE ANY MORE
	assert.equal(premoveNow("4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1", { from: "e2", to: "a2" }), null); // LEAVES THE KING IN CHECK (THE ROOK IS PINNED)
	assert.deepEqual(premoveNow("4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1", { from: "e2", to: "e8" }), { from: "e2", to: "e8" }); // ALONG THE PIN IS FINE
	assert.equal(premoveNow("not a fen", { from: "e2", to: "e4" }), null);
	assert.equal(premoveNow(after("e4"), null), null);
});

test("a promotion keeps its piece", () => {
	const fen = "8/P7/8/8/8/8/8/k6K w - - 0 1";
	assert.deepEqual(premoveNow(fen, { from: "a7", to: "a8", promotion: "r" }), { from: "a7", to: "a8", promotion: "r" });
	assert.equal(premoveNow(fen, { from: "a7", to: "a8" }), null);
});
