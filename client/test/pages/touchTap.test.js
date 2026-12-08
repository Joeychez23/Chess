/*
 *  touchTap.test.js  --  chess frontend tests
 *	A finger's tap on a piece (gameplay/input touch handlers, gameplay/draw): it picks the piece up without a blink, & a finger that
 *	wobbles inside the square is still a tap
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const gameplay = path.join(__dirname, "../../src/js/gameplay");

/** The source of one function in a gameplay file */
function body(file, name) {
	const source = fs.readFileSync(path.join(gameplay, file), "utf8");
	const start = source.search(new RegExp(`function ${name}\\(`));
	assert.notEqual(start, -1, `${name} is in ${file}`);
	return source.slice(start, source.indexOf("\n}", start));
}

test("a piece held on its own square is drawn solid, like one picked up there", () => {
	assert.match(body("draw/index.js", "drawSquarePiece"), /const opacity = !\(\(tile\.isClicked \|\| tile\.isMousedown\) && \(tile\.x == tile\.originX && tile\.y == tile\.originY\)\)/);
});

test("a touch is a drag only once the finger leaves the square it started on", () => {
	assert.match(body("input/index.js", "handleTouchStart"), /tileX: game\.tileX, tileY: game\.tileY/);
	const move = body("input/index.js", "handleTouchMove");
	assert.match(move, /if \(!touchState\.dragging && tile\.x == touchState\.tileX && tile\.y == touchState\.tileY\) \{ return; \}/);
	assert.doesNotMatch(move, /TOUCH_DRAG_THRESHOLD/); // NOT A PIXEL COUNT: A THUMB ROLLS FURTHER THAN THAT INSIDE ONE SQUARE
});
