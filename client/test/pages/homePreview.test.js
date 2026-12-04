// HOME'S PREVIEW COLUMN: TITLE, CAPTION, OPENING, ACTION & A BOARD PICTURE FOR THE LINE IN FOCUS. preview.js RUNS ON STUBS (AS
// boardPictureTheme.test.js DOES): A FAKE document WHOSE CANVASES RECORD WHAT IS COPIED ONTO THEM & AN INJECTED DRAW FUNCTION
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const START = { game_board: "start" };

function loadPreview() {
	const canvas = (id) => ({ id, width: 0, height: 0, attrs: {}, copied: [], getContext() { const c = this; return { drawImage(from) { c.copied.push(from); }, clearRect() { c.cleared = (c.cleared || 0) + 1; } }; }, setAttribute(k, v) { this.attrs[k] = v; } });
	const els = {
		pvTitle: { innerText: "" }, pvCaption: { innerText: "" }, pvOpening: { innerText: "", hidden: false },
		pvAction: { innerText: "", hidden: false, href: "" }, pvCanvas: canvas("pvCanvas"),
	};
	let made = 0;
	const document = { getElementById: (id) => els[id], createElement(tag) { assert.equal(tag, "canvas"); return canvas(`off${++made}`); } };
	const modules = { "../utils/boardPicture.js": { drawBoardPicture: () => { throw new Error("pass a draw stub"); }, START_PICTURE_GAME: START } };
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/preview.js"), "utf8").replace(/^export /gm, "");
	const { showPreview } = new Function("require", "document", `${source}\nreturn { showPreview };`)((name) => modules[name], document);
	return { showPreview, els };
}

// A draw stub that waits for release(), then "draws" by sizing the canvas it was given
function slowDraw() {
	const calls = [];
	const draw = (canvas, game) => new Promise((resolve) => calls.push({ canvas, game, release: () => { canvas.width = 880; canvas.height = 720; resolve(); } }));
	return { draw, calls };
}

test("the latest call wins when an earlier draw finishes last", async () => {
	const { showPreview, els } = loadPreview();
	const { draw, calls } = slowDraw();
	const first = showPreview({ title: "Play the AI", game: { game_board: "a" } }, draw);
	const second = showPreview({ title: "Game vs Ana", game: { game_board: "b" } }, draw);
	calls[1].release();
	await second;
	calls[0].release();
	await first;
	assert.equal(els.pvTitle.innerText, "Game vs Ana");
	assert.equal(els.pvCanvas.copied.length, 1, "exactly one picture copied onto the preview canvas");
	assert.equal(els.pvCanvas.copied[0], calls[1].canvas, "the second call's picture");
	assert.equal(els.pvCanvas.width, 880);
	assert.equal(els.pvCanvas.attrs["aria-label"], "Game vs Ana");
});

test("a failed draw does not reject and leaves the text and action in place", async () => {
	const { showPreview, els } = loadPreview();
	await assert.doesNotReject(showPreview({ title: "Resume", caption: "Your turn", action: { text: "Resume", href: "/play/g1" } }, async () => { throw new Error("404"); }));
	assert.equal(els.pvTitle.innerText, "Resume");
	assert.equal(els.pvCaption.innerText, "Your turn");
	assert.equal(els.pvAction.href, "/play/g1");
	assert.equal(els.pvAction.innerText, "Resume");
	assert.equal(els.pvAction.hidden, false);
	assert.equal(els.pvCanvas.copied.length, 0);
});

test("a failed newest draw blanks the board under the new title, a failed older draw does not", async () => {
	const { showPreview, els } = loadPreview();
	await showPreview({ title: "Game vs Ana" }, async (canvas) => { canvas.width = 880; canvas.height = 720; });
	await showPreview({ title: "Game vs Bo" }, async () => { throw new Error("404"); });
	assert.equal(els.pvCanvas.cleared, 1, "the old board is not left under the new title");
	assert.equal(els.pvCanvas.attrs["aria-label"], "Game vs Bo");
	let fail;
	const older = showPreview({ title: "Old" }, () => new Promise((resolve, reject) => { fail = reject; }));
	await showPreview({ title: "New" }, async () => {});
	fail(new Error("late"));
	await older;
	assert.equal(els.pvCanvas.cleared, 1, "a stale failure leaves the newer picture alone");
	assert.equal(els.pvCanvas.attrs["aria-label"], "New");
});

test("no game draws the start position", async () => {
	const { showPreview } = loadPreview();
	const games = [];
	await showPreview({ title: "Play the AI" }, async (canvas, game) => { games.push(game); });
	assert.equal(games[0], START);
});

test("no action hides the button and no opening hides the opening", async () => {
	const { showPreview, els } = loadPreview();
	await showPreview({ title: "Game", opening: "C20 King's Pawn Game", action: { text: "Resume", href: "/play/g1" } }, async () => {});
	assert.equal(els.pvOpening.hidden, false);
	assert.equal(els.pvOpening.innerText, "C20 King's Pawn Game");
	await showPreview({ title: "Puzzles" }, async () => {});
	assert.equal(els.pvAction.hidden, true);
	assert.equal(els.pvOpening.hidden, true);
	assert.equal(els.pvOpening.innerText, "");
});
