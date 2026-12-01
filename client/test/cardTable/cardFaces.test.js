const { test } = require("node:test");
const assert = require("node:assert/strict");
const { faceOf, rarityColor, RARITY_COLORS, drawPlayFace, drawBackFace } = require("../../src/js/gameplay/three/cardTable/cardFaces.js");
const { GOLD } = require("../../src/js/gameplay/three/cardLayout.js");

const catalog = {
	"fog-of-war-rare": { name: "Fog of War", kind: "active", text: "For 3 turns ...", skulls: 0, rarity: "rare" },
	"double-time": { name: "Double Time", kind: "active", text: "Move two different pieces this turn.", skulls: 3, rarity: "rare" },
	rust: { name: "Rust", kind: "curse", text: "Your next active card has no effect.", rarity: "uncommon" },
};

test("a move card shows its piece, the King card the king: Move, no skulls, the promotion cards' gold", () => {
	assert.deepEqual(faceOf({ id: "c1", key: "move", piece: "n" }, catalog), { name: "Knight", type: "Move", text: "", skulls: null, rarity: null, glyph: "n" }); // A PIECE TYPE'S OWN FACE (NO SUCH MOVE CARD IS DRAWN SINCE TASK 20c)
	assert.deepEqual(faceOf({ id: "c1", key: "move", piece: "m" }, catalog), { name: "Knight / Bishop", type: "Move", text: "", skulls: null, rarity: null, glyph: "m" });
	assert.deepEqual(faceOf({ id: "king" }, catalog), { name: "King", type: "Move", text: "", skulls: null, rarity: null, glyph: "k" });
	assert.equal(rarityColor(null), "#C9A227");
});

test("an active, passive or curse shows the catalog's name, type, text and rarity; skulls only on actives and passives", () => {
	assert.deepEqual(faceOf({ id: "c9", key: "double-time" }, catalog), { name: "Double Time", type: "Active", text: "Move two different pieces this turn.", skulls: 3, rarity: "rare", glyph: null });
	assert.equal(faceOf({ id: "c9", key: "fog-of-war-rare" }, catalog).name, "Fog of War"); // A VERSION: ITS BASE CARD'S NAME, IN ITS OWN RARITY'S FRAME
	assert.equal(rarityColor(faceOf({ id: "c9", key: "fog-of-war-rare" }, catalog).rarity), RARITY_COLORS.rare);
	assert.deepEqual(faceOf({ id: "c12", key: "rust" }, catalog), { name: "Rust", type: "Curse", text: "Your next active card has no effect.", skulls: null, rarity: "uncommon", glyph: null });
});

test("five rarity frames, each its own colour", () => {
	assert.deepEqual(Object.keys(RARITY_COLORS), ["common", "uncommon", "rare", "epic", "legendary"]);
	assert.equal(new Set(Object.values(RARITY_COLORS)).size, 5);
});

test("a card the catalog doesn't know, or with fields the face doesn't know, never throws: it shows its key as an Effect", () => {
	assert.deepEqual(faceOf({ id: "c40", key: "new-card" }, catalog), { name: "new-card", type: "Effect", text: "", skulls: null, rarity: null, glyph: null });
	assert.deepEqual(faceOf({ id: "c9", key: "double-time", denied: ["w3"], stopping: true }, catalog), faceOf({ id: "c9", key: "double-time" }, catalog));
	assert.doesNotThrow(() => faceOf({ id: "c41" }));
});

/**
 * @description A 2D context that records what is drawn: { text: [[glyph, x, y], ...] (fillText), lines: [[x1, y1, x2, y2], ...] (moveTo then lineTo) }.
 */
function recorder() {
	const seen = { text: [], lines: [] };
	let at = null;
	const ctx = new Proxy({ measureText: (t) => ({ width: String(t).length }), fillText: (t, x, y) => seen.text.push([t, x, y]), moveTo: (x, y) => { at = [x, y]; }, lineTo: (x, y) => seen.lines.push([...at, x, y]) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
	return { ctx, seen };
}

test("the Knight / Bishop card's face: the knight upper left, the bishop lower right, one diagonal line between them", () => {
	const { ctx, seen } = recorder(), w = 300, h = 420;
	drawPlayFace(ctx, faceOf({ id: "c1", key: "move", piece: "m" }), "b", w, h);
	const knight = seen.text.find((t) => t[0] === "♞"), bishop = seen.text.find((t) => t[0] === "♝");
	assert.ok(knight && bishop, "both symbols are drawn");
	assert.ok(knight[1] < w / 2 && bishop[1] > w / 2 && knight[2] < bishop[2], "the knight is upper left of the bishop");
	assert.equal(seen.lines.length, 1);
	const [x1, y1, x2, y2] = seen.lines[0];
	assert.ok((x2 - x1) * (y2 - y1) < 0, "the line is a slash: it rises to the right, between the two");
	assert.ok(seen.text.some((t) => t[0] === "Knight / Bishop"), "the name bar");
	const plain = recorder();
	drawPlayFace(plain.ctx, faceOf({ id: "c1", key: "move", piece: "r" }), "b", w, h);
	assert.deepEqual([plain.seen.text.filter((t) => t[0] === "♜").length, plain.seen.lines.length], [1, 0]); // THE OTHER MOVE CARDS ARE AS THEY WERE
});

test("a hidden card of the discard list: its back & an empty gold name bar where drawPlayFace puts the bar, along the top or the bottom, nothing else", () => {
	const drawn = (draw) => { const seen = [], ctx = new Proxy({ fillRect: (...r) => seen.push([ctx.fillStyle, ...r]), fillText: (t) => seen.push(["text", t]), measureText: (t) => ({ width: String(t).length }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } }); draw(ctx); return seen; };
	for (const barBottom of [false, true]) {
		const bar = drawn((ctx) => drawPlayFace(ctx, faceOf({ id: "c1", key: "move", piece: "n" }), "w", 300, 420, barBottom)).find((r) => r[0] === GOLD); // A MOVE CARD'S NAME BAR IS GOLD
		assert.equal(bar[2] > 210, barBottom);
		assert.deepEqual(drawn((ctx) => drawBackFace(ctx, "#38080a", 300, 420, barBottom)), [["#38080a", 0, 0, 300, 420], bar]); // NO NAME, NO TEXT: NOTHING TELLS THE CARD
	}
});

test("the longest Spanish name and rules text still fit a card face", () => {
	const { FACE_W: w, FACE_H: h } = require("../../src/js/gameplay/three/cardTable/promotionCards.js");
	const SPANISH = require("../../src/js/i18n/es/cards.json");
	const longest = (field) => Object.keys(SPANISH).filter((k) => SPANISH[k][field]).reduce((a, b) => (SPANISH[b][field].length > SPANISH[a][field].length ? b : a));
	// The face's own boxes (drawPlayFace): the name bar's text width, the rules box under the type line and above the skulls
	const inset = w * 0.04, line = w * 0.02, left = inset + line, right = w - inset - line, nameW = (right - left) * 0.9;
	const boxW = (right - left) * 0.88, boxTop = inset + line + h * 0.12 + h * 0.045 + h * 0.05, boxH = h - inset - line - h * 0.09 - boxTop - h * 0.02;
	// The existing stub (a character a pixel), and one that grows with the font as Georgia does (about half an em a character)
	const stubs = { char: (text) => String(text).length, font: (text, px) => String(text).length * px * 0.55 };
	for (const [stub, measure] of Object.entries(stubs)) {
		const fit = (key) => {
			const drawn = [], state = { font: "" };
			const ctx = new Proxy({ measureText: (text) => ({ width: measure(text, parseFloat(state.font.replace(/^bold /, ""))) }), fillText: (text) => drawn.push([text, parseFloat(state.font.replace(/^bold /, ""))]) }, { get: (o, k) => (k in o ? o[k] : k === "font" ? state.font : () => {}), set: (o, k, v) => { if (k === "font") { state.font = v; } return true; } });
			const face = faceOf({ id: "c1", key }, { [key]: { name: SPANISH[key].name || SPANISH[key.replace(/-[a-z]+$/, "")].name, kind: "active", text: SPANISH[key].text, skulls: 1, rarity: "rare" } });
			drawPlayFace(ctx, face, "w", w, h);
			const name = drawn.find(([text]) => text === face.name);
			const rules = drawn.filter(([text]) => face.text.includes(text) && text !== face.name && !text.includes("·") && text !== "☠");
			return { name, rules };
		};
		const named = fit(longest("name")).name;
		assert.ok(named[1] >= 12 && measure(named[0], named[1]) <= nameW, `${stub}: the name "${named[0]}" fits its bar at ${named[1]} px`);
		const { rules } = fit(longest("text")), px = rules[0][1];
		assert.ok(px >= 9, `${stub}: the rules fit at ${px} px, at or above the 9 px floor`);
		assert.ok(rules.every(([text]) => measure(text, px) <= boxW), `${stub}: no rules line is wider than the box`);
		assert.ok(rules.length * px * 1.2 <= boxH, `${stub}: the ${rules.length} lines fit the box's height at ${px} px`);
		assert.equal(rules.map(([text]) => text).join(" "), SPANISH[longest("text")].text, `${stub}: every word is drawn`);
	}
});
