/*
 *  terminal-kit.test.js  --  chess frontend tests
 *	The terminal's drawing: the kit & the themes.
 *	One describe per source file. Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { testTheme, fakeCtx, inside, whole, overlaps, same } = require("../helpers/monitorCanvas.js");

// /
describe("kit", () => {
	const kit = require("../../src/js/gameplay/three/monitor/kit.js");
	const { textCells, textWidth, HEIGHT } = require("../../src/js/gameplay/three/pixelFont.js");

	const { W, H, LINE, BAR, FOOT, px, drawText, box, wall, station, footer, btn, meter, lamp, drawPointer, sentence, chrome } = kit;
	const { TABBED, TITLES } = require("../../src/js/gameplay/three/monitor/windows.js");
	const { win, closeBox } = require("../../src/js/gameplay/three/monitor/boot.js");

	const T = testTheme();
	const SESSION = { x: 93, y: 38, w: 252, h: 172 }; // THE SESSION WINDOW'S START RECT (windows.js START), THE BOOT FRAME'S TOO


	// A WINDOW'S PARTS, AS windows.js parts() GIVES THEM
	const P = { frame: { x: 93, y: 38, w: 252, h: 172 }, title: { x: 93, y: 38, w: 252, h: 13 }, close: { x: 332, y: 40, w: 10, h: 10 }, view: { x: 94, y: 51, w: 243, h: 151 }, grip: { x: 337, y: 202, w: 7, h: 7 }, vbar: { x: 337, y: 51, w: 7, h: 151 }, hbar: { x: 94, y: 202, w: 243, h: 7 }, vthumb: { x: 337, y: 51, w: 7, h: 40 }, hthumb: { x: 94, y: 202, w: 80, h: 7 } };
	// THE SAME LAYOUT FOR ANY FRAME (THE SMALLEST WINDOW IS 60 x 40)
	function partsOf(x, y, w, h) {
		return { frame: { x, y, w, h }, title: { x, y, w, h: 13 }, close: { x: x + w - 13, y: y + 2, w: 10, h: 10 }, view: { x: x + 1, y: y + 13, w: w - 9, h: h - 21 }, grip: { x: x + w - 8, y: y + h - 8, w: 7, h: 7 }, vbar: { x: x + w - 8, y: y + 13, w: 7, h: h - 21 }, hbar: { x: x + 1, y: y + h - 8, w: w - 9, h: 7 }, vthumb: { x: x + w - 8, y: y + 13, w: 7, h: 8 }, hthumb: { x: x + 1, y: y + h - 8, w: 20, h: 7 } };
	}
	// THE TITLE'S TEXT CELLS: 1 x 1 FILLS IN THE TITLE BAR LEFT OF THE CLOSE BOX, INSIDE THE BORDER
	const titleCells = (ctx, p) => ctx.calls.filter((c) => c.w === 1 && c.h === 1 && inside(c, { x: p.title.x + 1, y: p.title.y + 1, w: p.close.x - p.title.x - 1, h: p.title.h - 2 }));

	describe("wrapText", () => {
		test("breaks between words so every line fits the width", () => {
			const lines = kit.wrapText("Find the best move for White. One wrong move turns this box red.", 100);
			assert.ok(lines.length > 1);
			for (const line of lines) { assert.ok(textWidth(line) <= 100, line); }
			assert.equal(lines.join(" "), "Find the best move for White. One wrong move turns this box red.");
		});
		test("empty or missing text gives no lines, and a word wider than the width is cut to fit", () => {
			assert.deepEqual(kit.wrapText("", 100), []);
			assert.deepEqual(kit.wrapText(null, 100), []);
			const [line] = kit.wrapText("W".repeat(60), 50);
			assert.ok(textWidth(line) <= 50);
		});
	});

	describe("drawing kit", () => {
		test("the grid, the line pitch and the layout match the brief", () => {
			assert.deepEqual([W, H, LINE], [426, 240, 9]);
			assert.deepEqual(BAR, { x: 16, y: 4, w: 394, h: 11 });
			assert.deepEqual(FOOT, { x: 16, y: 219, tabW: 55, pitch: 56, h: 12, brand: { x: 350, y: 219, w: 60, h: 12 } });
			assert.deepEqual(TABBED.map((id) => TITLES[id]), ["SESSION", "LOG", "MAIL", "SYSTEMS"]);
		});

		test("px rounds to whole pixels and sets the colour", () => {
			const ctx = fakeCtx();
			px(ctx, 1.4, 2.6, 3, 1, "#fff");
			assert.deepEqual(ctx.calls, [{ x: 1, y: 3, w: 3, h: 1, color: "#fff" }]);
		});

		test("drawText starts on a whole pixel for every align and size", () => {
			for (const align of [-1, 0, 1]) {
				for (const size of [1, 2, 3]) {
					const ctx = fakeCtx();
					drawText(ctx, "Ab/", 10.5, 4.5, "#123456", align, size);
					assert.ok(ctx.calls.length > 0);
					assert.ok(ctx.calls.every(whole), `align ${align} size ${size}`);
					assert.ok(ctx.calls.every((c) => c.color === "#123456"));
				}
			}
		});

		test("drawText lays out the font's cells from x by align", () => {
			const ctx = fakeCtx();
			drawText(ctx, "MERIDIAN", 100, 20, "#fff", 1, 2);
			const cells = textCells("MERIDIAN", 2);
			assert.equal(ctx.calls.length, cells.length);
			const minX = Math.min(...ctx.calls.map((c) => c.x)), maxX = Math.max(...ctx.calls.map((c) => c.x + c.w));
			assert.equal(maxX, 100); // align 1 ENDS AT x
			assert.ok(minX >= 100 - textWidth("MERIDIAN") * 2);
			const left = fakeCtx(); drawText(left, "A", 7, 3, "#fff");
			assert.equal(Math.min(...left.calls.map((c) => c.x)), 7);
			assert.equal(Math.min(...left.calls.map((c) => c.y)), 3);
		});

		test("box draws a one pixel frame inside its rectangle", () => {
			const ctx = fakeCtx();
			box(ctx, 5, 6, 10, 8, "#abc");
			assert.ok(ctx.calls.every((c) => inside(c, { x: 5, y: 6, w: 10, h: 8 }) && c.color === "#abc"));
			const lit = new Set(); for (const c of ctx.calls) { for (let i = 0; i < c.w; i++) { for (let j = 0; j < c.h; j++) { lit.add(`${c.x + i},${c.y + j}`); } } }
			assert.equal(lit.size, 2 * 10 + 2 * 6);
			assert.ok(!lit.has("6,7"));
		});

		test("closeBox sits in a window's top right corner", () => {
			assert.deepEqual(closeBox(SESSION), { x: 332, y: 40, w: 10, h: 10 });
		});

		test("drawPointer uses only pure white and pure black and stays inside 10 x 10", () => {
			const ctx = fakeCtx();
			drawPointer(ctx, 50, 60);
			assert.ok(ctx.calls.length > 0);
			assert.ok(ctx.calls.every((c) => c.color === "#ffffff" || c.color === "#000000"));
			assert.ok(ctx.calls.every((c) => inside(c, { x: 50, y: 60, w: 10, h: 10 })));
			assert.ok(ctx.calls.some((c) => c.color === "#000000"));
		});

		test("footer fills the lit tab with the bar colour and draws MERIDIAN over the brand block", () => {
			const tabs = ["session", "log", "mail", "systems"].map((id, i) => ({ id: `tab:${id}`, x: FOOT.x + i * FOOT.pitch, y: FOOT.y, w: FOOT.tabW, h: FOOT.h, label: TITLES[id], lit: id === "log" }));
			const ctx = fakeCtx();
			footer(ctx, T, tabs);
			const second = tabs[1], first = tabs[0];
			assert.ok(ctx.calls.some((c) => c.color === T.bar && c.x === second.x && c.y === second.y && c.w === second.w && c.h === second.h));
			assert.ok(!ctx.calls.some((c) => c.color === T.bar && c.x === first.x && c.w === first.w && c.h === first.h));
			assert.ok(ctx.calls.some((c) => c.color === T.bg && c.x === first.x && c.w === first.w && c.h === first.h)); // AN UNLIT TAB IS CLEARED
			const b = FOOT.brand;
			const block = ctx.calls.findIndex((c) => c.color === T.brand && c.x === b.x && c.y === b.y && c.w === b.w && c.h === b.h);
			assert.ok(block >= 0);
			const after = ctx.calls.slice(block + 1).filter((c) => inside(c, b));
			assert.equal(after.length, textCells("MERIDIAN").length);
			assert.ok(after.every((c) => c.color === T.bg));
			const labelOf = (tab) => ctx.calls.filter((c) => c.w === 1 && c.h === 1 && inside(c, { x: tab.x + 5, y: tab.y + 1, w: tab.w - 10, h: tab.h - 2 }));
			assert.ok(labelOf(second).every((c) => c.color === T.bg) && labelOf(second).length === textCells("LOG").length);
			assert.ok(labelOf(first).every((c) => c.color === T.bar) && labelOf(first).length === textCells("SESSION").length);
		});

		test("btn lit fills with the hot colour and writes in the background colour", () => {
			const button = { id: "hint", x: 30, y: 40, w: 50, h: 12, label: "HINT", enabled: true };
			const ctx = fakeCtx();
			btn(ctx, T, button, true);
			assert.ok(ctx.calls.some((c) => c.color === T.hot && c.x === 30 && c.y === 40 && c.w === 50 && c.h === 12));
			const text = ctx.calls.filter((c) => c.w === 1 && c.h === 1 && inside(c, { x: 31, y: 41, w: 48, h: 10 }));
			assert.equal(text.length, textCells("HINT").length);
			assert.ok(text.every((c) => c.color === T.bg));
		});

		test("btn not enabled draws its frame and label in the dim colour", () => {
			const ctx = fakeCtx();
			btn(ctx, T, { id: "draw", x: 30, y: 40, w: 50, h: 12, label: "DRAW", enabled: false }, false);
			assert.ok(!ctx.calls.some((c) => c.color === T.ink || c.color === T.hot));
			const text = ctx.calls.filter((c) => c.w === 1 && c.h === 1 && inside(c, { x: 31, y: 41, w: 48, h: 10 }));
			assert.ok(text.length === textCells("DRAW").length && text.every((c) => c.color === T.dim));
		});

		test("btn stays inside its rectangle and its shadow one pixel down and right", () => {
			const ctx = fakeCtx();
			btn(ctx, T, { id: "pgn", x: 30, y: 40, w: 50, h: 12, label: "A VERY LONG LABEL", enabled: true }, false);
			assert.ok(ctx.calls.every((c) => inside(c, { x: 30, y: 40, w: 51, h: 13 })));
		});

		test("station draws its label in the background colour on the bar colour", () => {
			const ctx = fakeCtx();
			station(ctx, T, "TERMINAL 03 - READING ROOM");
			assert.equal(ctx.calls[0].color, T.bar);
			assert.deepEqual([ctx.calls[0].x, ctx.calls[0].y, ctx.calls[0].w, ctx.calls[0].h], [BAR.x, BAR.y, BAR.w, BAR.h]);
			const text = ctx.calls.filter((c) => c.w === 1 && c.h === 1);
			assert.equal(text.length, textCells("TERMINAL 03 - READING ROOM").length);
			assert.ok(text.every((c) => c.color === T.bg && inside(c, BAR)));
		});

		test("win draws its frame, title and close box inside the window and its shadow", () => {
			const ctx = fakeCtx();
			const r = SESSION;
			win(ctx, T, r, "SESSION");
			assert.ok(ctx.calls.every((c) => inside(c, { x: r.x, y: r.y, w: r.w + 3, h: r.h + 3 })));
			assert.ok(ctx.calls.some((c) => c.color === T.bg && c.x === r.x && c.y === r.y && c.w === r.w && c.h === r.h));
			const cb = closeBox(r);
			assert.ok(ctx.calls.filter((c) => c.color === T.ink && inside(c, cb)).length > 10);
			const used = new Set(ctx.calls.map((c) => c.color));
			assert.ok([...used].every((c) => [T.bg, T.ink, T.dim, T.faint].includes(c)));
		});

		test("wall fills the grid with the background and draws only in the faint colour", () => {
			const ctx = fakeCtx();
			wall(ctx, T);
			assert.deepEqual(ctx.calls[0], { x: 0, y: 0, w: W, h: H, color: T.bg });
			assert.ok(ctx.calls.slice(1).every((c) => c.color === T.faint && whole(c)));
		});

		test("meter and lamp draw in the theme's colours", () => {
			const m = fakeCtx(); meter(m, T, 10, 10, 5, 2);
			assert.equal(m.calls.filter((c) => c.color === T.ink).length, 2);
			assert.ok(m.calls.every((c) => [T.ink, T.dim].includes(c.color) && inside(c, { x: 10, y: 10, w: 24, h: 7 })));
			const on = fakeCtx(); lamp(on, T, 3, 4, true);
			assert.deepEqual(on.calls, [{ x: 3, y: 4, w: 6, h: 5, color: T.hot }]);
			const off = fakeCtx(); lamp(off, T, 3, 4, false);
			assert.ok(off.calls.length > 0 && off.calls.every((c) => c.color === T.dim));
		});

		test("sentence lowers the capitals, raises each sentence's first letter and drops the arrows", () => {
			assert.equal(sentence("WHITE WINS! BY CHECKMATE"), "White wins! By checkmate");
			assert.equal(sentence("◀ MOVES ▶"), "Moves");
			assert.equal(sentence(null), "");
		});

		test("the kit's text is HEIGHT tall", () => {
			const ctx = fakeCtx(); drawText(ctx, "A", 0, 0, "#fff");
			assert.equal(Math.max(...ctx.calls.map((c) => c.y + c.h)), HEIGHT);
		});
		test("chrome fills the frame with the background first and borders it in ink", () => {
			const ctx = fakeCtx();
			chrome(ctx, T, "SESSION", P, { front: true });
			assert.deepEqual(ctx.calls[0], { ...P.frame, color: T.bg });
			const f = P.frame, ink = ctx.calls.filter((c) => c.color === T.ink);
			for (const edge of [{ x: f.x, y: f.y, w: f.w, h: 1 }, { x: f.x, y: f.y + f.h - 1, w: f.w, h: 1 }, { x: f.x, y: f.y + 1, w: 1, h: f.h - 2 }, { x: f.x + f.w - 1, y: f.y + 1, w: 1, h: f.h - 2 }]) {
				assert.ok(ink.some((c) => same(c, edge)), JSON.stringify(edge));
			}
			assert.ok(ctx.calls.every(whole));
			assert.ok(ctx.calls.every((c) => [T.bg, T.ink, T.dim, T.faint].includes(c.color)));
			assert.equal(ctx.fillStyle, ""); // THE CONTEXT IS LEFT AS IT WAS
		});

		test("chrome writes the front window's title in ink and a window behind in dim", () => {
			const front = fakeCtx(); chrome(front, T, "SESSION", P, { front: true });
			const back = fakeCtx(); chrome(back, T, "SESSION", P, { front: false });
			const f = titleCells(front, P), b = titleCells(back, P);
			assert.equal(f.length, textCells("SESSION").length);
			assert.equal(b.length, textCells("SESSION").length);
			assert.ok(f.every((c) => c.color === T.ink));
			assert.ok(b.every((c) => c.color === T.dim));
			const stripes = (ctx) => ctx.calls.filter((c) => c.h === 1 && c.w > 1 && c.color === T.ink && inside(c, { x: P.title.x + 1, y: P.title.y + 1, w: P.title.w - 2, h: P.title.h - 2 }));
			assert.ok(stripes(front).length >= 4); // THE FRONT TITLE BAR IS STRIPED
			assert.equal(stripes(back).length, 0); // A WINDOW BEHIND HAS NO STRIPES
			const boxes = (ctx, r) => ctx.calls.filter((c) => inside(c, r) && c.color !== T.bg);
			const old = { x: P.close.x - 12, y: P.close.y, w: 10, h: 10 }; // WHERE THE MINIMIZE BOX WAS: ONLY THE FRONT WINDOW'S STRIPES NOW
			assert.ok(boxes(front, old).every((c) => c.h === 1 && c.w > 1));
			assert.equal(boxes(back, old).length, 0);
			assert.ok(boxes(front, P.close).length > 10 && boxes(front, P.close).every((c) => c.color === T.ink));
			assert.ok(boxes(back, P.close).length > 10 && boxes(back, P.close).every((c) => c.color === T.dim));
		});

		test("chrome draws nothing inside the view but the background fill", () => {
			for (const front of [true, false]) {
				const ctx = fakeCtx();
				chrome(ctx, T, "A VERY LONG TITLE THAT WILL NOT FIT IN THE BAR AT ALL", P, { front });
				assert.ok(ctx.calls.slice(1).every((c) => !overlaps(c, P.view)));
			}
		});

		test("chrome fills the scroll tracks faint and the thumbs ink, and draws nothing there without them", () => {
			const ctx = fakeCtx(); chrome(ctx, T, "LOG", P, { front: true });
			for (const [bar, thumb] of [[P.vbar, P.vthumb], [P.hbar, P.hthumb]]) {
				const track = ctx.calls.findIndex((c) => same(c, bar) && c.color === T.faint);
				const at = ctx.calls.findIndex((c) => same(c, thumb) && c.color === T.ink);
				assert.ok(track > 0 && at > track);
			}
			const bare = { ...P, vbar: null, hbar: null, vthumb: null, hthumb: null };
			const none = fakeCtx(); chrome(none, T, "LOG", bare, { front: true });
			assert.ok(none.calls.slice(1).every((c) => !overlaps(c, P.vbar) && !overlaps(c, P.hbar)));
		});

		test("chrome draws the grip in dim inside its box", () => {
			const ctx = fakeCtx(); chrome(ctx, T, "LOG", P, { front: true });
			const grip = ctx.calls.filter((c) => overlaps(c, P.grip) && c.color !== T.bg);
			assert.ok(grip.length >= 6);
			assert.ok(grip.every((c) => inside(c, P.grip) && c.color === T.dim));
		});

		test("the smallest window draws inside its frame and its title stays left of the close box", () => {
			const p = partsOf(100, 90, 60, 40);
			for (const front of [true, false]) {
				const ctx = fakeCtx();
				chrome(ctx, T, "SYSTEMS DIAGNOSTICS", p, { front });
				assert.ok(ctx.calls.every((c) => inside(c, p.frame)));
				const cells = titleCells(ctx, p);
				assert.ok(cells.length > 0);
				const room = ctx.calls.filter((c) => c.w === 1 && c.h === 1 && overlaps(c, { x: p.title.x, y: p.title.y, w: p.title.w, h: p.title.h }) && c.color === (front ? T.ink : T.dim) && !inside(c, p.close));
				assert.ok(room.every((c) => c.x + c.w <= p.close.x));
				assert.ok(cells.length < textCells("SYSTEMS DIAGNOSTICS").length); // CUT TO FIT
			}
		});

		test("footer lights every tab that carries lit", () => {
			const tabs = ["session", "log", "mail"].map((id, i) => ({ id: `tab:${id}`, x: FOOT.x + i * FOOT.pitch, y: FOOT.y, w: FOOT.tabW, h: FOOT.h, label: TITLES[id], lit: id !== "log" }));
			const ctx = fakeCtx();
			footer(ctx, T, tabs);
			assert.ok(ctx.calls.some((c) => c.color === T.bar && same(c, tabs[0])));
			assert.ok(ctx.calls.some((c) => c.color === T.bar && same(c, tabs[2])));
			assert.ok(!ctx.calls.some((c) => c.color === T.bar && same(c, tabs[1])));
			assert.equal(ctx.fillStyle, "");
		});

	});
});

// /
describe("themes", () => {
	const { THEME_IDS, DEFAULT_THEME, themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");

	const COLOURS = ["bg", "ink", "dim", "faint", "hot", "bar", "brand", "splash"];

	test("the five theme ids come in order, slate / amber first and the default", () => {
		assert.deepEqual(THEME_IDS, ["slateamber", "base", "paper", "contrast", "contrastgreen"]);
		assert.equal(DEFAULT_THEME, "slateamber");
	});

	test("each id gives its own theme with a label and a glow flag", () => {
		for (const id of THEME_IDS) {
			const T = themeFor(id);
			assert.equal(T.id, id);
			assert.equal(typeof T.label, "string");
			assert.equal(typeof T.glow, "boolean");
		}
		assert.equal(themeFor("paper").glow, false);
		assert.equal(themeFor("base").glow, true);
	});

	test("an unknown or missing id gives the default theme", () => {
		assert.equal(themeFor("nope").id, "slateamber");
		assert.equal(themeFor(undefined).id, "slateamber");
		assert.equal(themeFor("toString").id, "slateamber");
	});

	test("every dark theme has the same near-black background", () => {
		for (const id of THEME_IDS.filter((id) => id !== "paper")) assert.equal(themeFor(id).bg, "#0d0d0d");
		assert.equal(themeFor("paper").bg, "#ecebe4");
	});

	test("slate / amber has a slate bar and an amber brand and splash", () => {
		const T = themeFor("slateamber");
		assert.equal(T.bar, "#8fb2c4");
		assert.equal(T.brand, "#ffb648");
		assert.equal(T.splash, "#ffb648");
	});

	test("the other themes draw the bar, brand and splash in their own ink", () => {
		for (const id of THEME_IDS.slice(1)) {
			const T = themeFor(id);
			assert.equal(T.bar, T.ink);
			assert.equal(T.brand, T.ink);
			assert.equal(T.splash, T.ink);
		}
		assert.equal(themeFor("contrast").ink, "#ffe600");
		assert.equal(themeFor("contrastgreen").ink, "#00ff41");
	});

	test("every colour is a six-digit lower-case hex", () => {
		for (const id of THEME_IDS) for (const key of COLOURS) assert.match(themeFor(id)[key], /^#[0-9a-f]{6}$/, `${id}.${key}`);
	});
});
