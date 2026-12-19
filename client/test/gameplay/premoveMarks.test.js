const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Chess } = require("chess.js");
const { premoveMarks } = require("../../src/js/gameplay/premove/marks.js");
const { premoveTargets } = require("../../src/js/gameplay/premove/rules.js");

const afterE4 = () => { const chess = new Chess(); chess.move("e4"); return chess; }; // BLACK TO MOVE, WHITE PREMOVES

test("a queued premove marks its two squares", () => {
	assert.deepEqual(premoveMarks({ chess: afterE4(), premove: { from: "g1", to: "f3" }, held: null, premoving: true }).premove, ["g1", "f3"]);
	assert.deepEqual(premoveMarks({ chess: afterE4(), premove: null, held: null, premoving: true }).premove, []);
});

test("a piece held for a premove shows its premove squares, not its legal moves", () => {
	const marks = premoveMarks({ chess: afterE4(), premove: null, held: "g1", player: "w", premoving: true });
	assert.deepEqual(marks.legal, premoveTargets({ type: "n", color: "w" }, "g1"));
	assert.deepEqual(marks.capture, []);
});

test("a held piece that isn't the player's shows no premove squares", () => {
	assert.deepEqual(premoveMarks({ chess: afterE4(), premove: null, held: "g8", player: "w", premoving: true }).legal, []);
	assert.deepEqual(premoveMarks({ chess: afterE4(), premove: null, held: "g1", player: "b", premoving: true }).legal, []);
});

test("a premove held onto the player's own piece still marks that square as a target", () => {
	const marks = premoveMarks({ chess: afterE4(), premove: null, held: "d1", player: "w", premoving: true }); // THE QUEEN'S LINES GO THROUGH d2 & e2
	assert.ok(marks.legal.includes("d2"));
	assert.ok(marks.legal.includes("h5"));
	assert.deepEqual(marks.capture, []);
});

test("on the player's own turn the held piece shows its legal moves and captures as before", () => {
	const chess = new Chess();
	["e4", "d5"].forEach((san) => chess.move(san));
	const marks = premoveMarks({ chess, premove: null, held: "e4", premoving: false });
	assert.deepEqual(marks.legal, ["e5"]);
	assert.deepEqual(marks.capture, ["d5"]);
});

test("nothing held marks no moves", () => {
	const marks = premoveMarks({ chess: afterE4(), premove: null, held: null, premoving: false });
	assert.deepEqual([marks.legal, marks.capture], [[], []]);
});
