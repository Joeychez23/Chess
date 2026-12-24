/*
 *  terminal-screens-panels.test.js  --  chess frontend tests
 *	The terminal's drawing: the Systems, Diagnostics, Theme & Admin windows.
 *	One describe per source file. Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { testTheme, fakeCtx, whole, overlaps } = require("../helpers/monitorCanvas.js");

// /
describe("screens-systems", () => {
	const systems = require("../../src/js/gameplay/three/monitor/screens/systems.js");
	const { themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");
	const { textWidth } = require("../../src/js/gameplay/three/pixelFont.js");

	const { size, draw, buttons, press, speak, tick, readout, plan, evalSteps } = systems;

	const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
	const T = testTheme({ id: "slateamber", label: "Slate / Amber" });

	function base(over = {}) {
		return {
			who: "GUEST", ai: true, cards: false, playerColor: "w", offline: false, thinking: false, saving: false, check: false,
			fen: START, material: "", sound: true, moves: [{ number: 1, white: "e4", black: "e5" }, { number: 2, white: "Nf3", black: null }],
			actions: [{ id: "hint", label: "Hint", shown: true, enabled: true }, { id: "takeback", label: "Takeback", shown: true, enabled: false }],
			T, term: {}, ui: {}, focus: null, hover: null, reduce: false, now: 100000, startedAt: 100000, movedAt: 100000, ...over,
		};
	}
	const inside = (c, r) => c.x >= 0 && c.y >= 0 && c.x + c.w <= r.w && c.y + c.h <= r.h; // CONTENT PIXELS: (0, 0) TO size(v)
	const row = (v, label) => readout(v).find(([l]) => l === label);
	const spy = () => { const calls = []; const h = new Proxy({}, { get: (_, name) => (...args) => { calls.push([name, ...args]); } }); return { h, calls }; };

	describe("systems screen readout", () => {
		test("a normal game has exactly Session, Moves, the two Lost rows, Material, Link and Record", () => {
			assert.deepEqual(readout(base()).map(([l]) => l), ["Session", "Moves", "Lost: GUEST", "Lost: unit", "Material", "Link", "Record"]);
			assert.deepEqual(readout(base({ ai: false })).map(([l]) => l)[3], "Lost: remote");
		});

		test("a watched game names White's and Black's losses by their players", () => {
			const v = base({ watching: true, who: "carol", ai: false, white: "alice", black: "bob", fen: "rnbqkbnr/ppp1pppp/8/8/8/8/PPP1PPPP/RNBQKBN1 w - - 0 1" });
			assert.deepEqual(readout(v).slice(2, 4), [["Lost: alice", "2", "ink"], ["Lost: bob", "1", "ink"]]);
		});

		test("no label, value or spoken text holds a card word, with cards false and true", () => {
			for (const cards of [false, true]) {
				const v = base({ cards });
				const words = [...readout(v).flat(), ...buttons(v).map((b) => b.label), speak(v)].join(" ").toLowerCase();
				assert.ok(!words.includes("card") && !words.includes("curse"), words);
			}
		});

		test("Lost counts from a FEN with a missing queen, for each side", () => {
			const fen = "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1";
			assert.equal(row(base({ fen }), "Lost: GUEST")[1], "1");
			assert.equal(row(base({ fen }), "Lost: unit")[1], "1");
			const asBlack = base({ fen: "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBN1 w Qkq - 0 1", playerColor: "b" });
			assert.equal(row(asBlack, "Lost: GUEST")[1], "1");
			assert.equal(row(asBlack, "Lost: unit")[1], "2");
		});

		test("a missing or bad FEN gives 0 lost", () => {
			for (const fen of [undefined, "", "garbage", "8/8 w"]) {
				assert.equal(row(base({ fen }), "Lost: GUEST")[1], "0");
				assert.equal(row(base({ fen }), "Lost: unit")[1], "0");
			}
		});

		test("Link is down and hot when offline, else stable in ink", () => {
			assert.deepEqual(row(base(), "Link"), ["Link", "stable", "ink"]);
			assert.deepEqual(row(base({ offline: true }), "Link"), ["Link", "down", "hot"]);
		});

		test("Moves counts plies, Material reads even when empty, Record follows saving", () => {
			assert.equal(row(base(), "Moves")[1], "3");
			assert.equal(row(base({ moves: undefined }), "Moves")[1], "0");
			assert.equal(row(base(), "Material")[1], "even");
			assert.equal(row(base({ material: "WHITE +3" }), "Material")[1], "WHITE +3");
			assert.equal(row(base(), "Record")[1], "idle");
			assert.equal(row(base({ saving: true }), "Record")[1], "saving");
		});

		test("Session reads m:ss, then h:mm:ss past an hour", () => {
			assert.equal(row(base({ startedAt: 100000 - 75000 }), "Session")[1], "1:15");
			assert.equal(row(base({ startedAt: 100000 - 3723000 }), "Session")[1], "1:02:03");
			assert.equal(row(base({ startedAt: undefined }), "Session")[1], "0:00");
		});

		test("a 20-letter who in Lost: <who> is cut where it is drawn, never past the READOUT; a missing who is GUEST", () => {
			assert.equal(readout(base({ who: undefined }))[2][0], "Lost: GUEST");
			const v = base({ who: "ABCDEFGHIJKLMNOPQRST" }), ctx = fakeCtx();
			draw(ctx, v);
			for (const c of ctx.calls) { assert.ok(inside(c, size(v)), JSON.stringify(c)); }
		});
	});

	describe("systems screen buttons and presses", () => {
		test("the content follows its window's width: two columns from 278, one under it, & under 140 no READOUT, graph or lamps", () => {
			assert.deepEqual(size(base()), { w: 278, h: 180 });
			assert.deepEqual(size({}), { w: 278, h: 180 });
			assert.deepEqual(size(base({ box: { w: 300, h: 60 } })), { w: 300, h: 180 });
			assert.deepEqual(size(base({ box: { w: 200, h: 60 } })), { w: 200, h: 282 });
			assert.deepEqual(size(base({ box: { w: 100, h: 60 } })), { w: 100, h: 119 });
			assert.equal(plan(base({ box: { w: 100, h: 60 } })).readout, null);
			assert.ok(plan(base({ box: { w: 200, h: 60 } })).graph);
			for (const w of [58, 100, 139, 140, 200, 277, 278, 300]) {
				const v = base({ box: { w, h: 60 }, who: "ABCDEFGHIJKLMNOPQRST", thinking: true, eval: { allowed: true, scores: [50, 70, null, 20], failed: false } }), ctx = fakeCtx();
				draw(ctx, v);
				for (const c of ctx.calls) { assert.ok(inside(c, size(v)), `${w}: ${JSON.stringify(c)}`); }
				for (const b of buttons(v)) { assert.ok(inside(b, size(v)), `${w}: ${b.id}`); }
			}
		});

		test("buttons are sound, theme, admin, diag in that order with no close, none overlapping, inside size(v)", () => {
			const v = base(), bs = buttons(v);
			assert.deepEqual(bs.map((b) => b.id), ["sound", "theme", "admin", "diag"]);
			for (const b of bs) { assert.ok(inside(b, size(v)), b.id); }
			for (let i = 0; i < bs.length; i++) {
				for (let j = i + 1; j < bs.length; j++) {
					const a = bs[i], b = bs[j];
					assert.ok(!overlaps(a, b), `${a.id} overlaps ${b.id}`);
				}
			}
			assert.deepEqual(bs.map(({ x, y, w, h }) => [x, y, w, h]), [[6, 60, 119, 12], [6, 75, 119, 12], [6, 90, 119, 12], [6, 162, 84, 12]]);
			assert.deepEqual(bs.map((b) => b.label), ["Sound", "Theme", "Administration", "Diagnostics"]);
			assert.deepEqual(bs.map((b) => b.on), [true, undefined, undefined, undefined]); // ONLY SOUND IS A SWITCH
			assert.equal(buttons(base({ sound: false }))[0].on, false);
			const s = spy();
			press("admin", s.h, v);
			assert.deepEqual(s.calls, [["screen", "admin"]]);
		});

		test("press(theme) opens the Theme window once and sets no prefs", () => {
			const s = spy();
			press("theme", s.h, base());
			assert.deepEqual(s.calls, [["screen", "theme"]]);
		});

		test("press(diag) opens the Diagnostics window once and calls no ui", () => {
			const s = spy();
			press("diag", s.h, base());
			assert.deepEqual(s.calls, [["screen", "diag"]]);
		});

		test("press(sound) calls sound", () => {
			const s = spy();
			press("sound", s.h, base());
			assert.deepEqual(s.calls, [["sound"]]);
		});
	});

	describe("systems screen timing and speech", () => {
		test("tick is null under reduce, 250 while thinking or saving, else 1000", () => {
			assert.equal(tick(base({ reduce: true, thinking: true })), null);
			assert.equal(tick(base({ thinking: true })), 250);
			assert.equal(tick(base({ saving: true })), 250);
			assert.equal(tick(base()), 1000);
		});

		test("speak names the Link, Moves and Material readings in one sentence", () => {
			const said = speak(base({ material: "WHITE +3" }));
			assert.match(said, /stable/i);
			assert.match(said, /3/);
			assert.match(said, /white \+3/i);
			assert.equal(said.split(/[.!?](\s|$)/).filter((p) => p && p.trim()).length, 1, said);
		});
	});

	describe("systems screen drawing", () => {
		const at = (ctx, x, y) => ctx.calls.filter((c) => c.x === x && c.y === y);

		test("draws on whole pixels inside size(v), never at a negative x or y, and a sparse v draws without throwing", () => {
			for (const v of [base(), { T, now: 0 }, base({ who: "ABCDEFGHIJKLMNOPQRST", offline: true, saving: true, check: true })]) {
				const ctx = fakeCtx();
				draw(ctx, v);
				assert.ok(ctx.calls.length > 0);
				for (const c of ctx.calls) { assert.ok(whole(c), JSON.stringify(c)); assert.ok(inside(c, size(v)), JSON.stringify(c)); }
				buttons(v); speak(v); tick(v); readout(v);
			}
		});

		test("Sound keeps the plain button colours & says on or off with its box; no row for guidance, reversal or motion", () => {
			const [sound] = buttons(base());
			const mark = (ctx, color) => ctx.calls.filter((c) => c.x === sound.x + sound.w - 10 && c.y === sound.y + 3 && c.color === color);
			let ctx = fakeCtx();
			draw(ctx, base());
			assert.ok(at(ctx, sound.x, sound.y).some((c) => c.w === sound.w && c.h === sound.h && c.color === T.bg)); // NOT FILLED
			assert.ok(mark(ctx, T.ink).some((c) => c.w === 6 && c.h === 5)); // ON: A SOLID BOX
			ctx = fakeCtx();
			draw(ctx, base({ sound: false }));
			assert.ok(!mark(ctx, T.ink).some((c) => c.w === 6 && c.h === 5)); // OFF: ONLY ITS OUTLINE
			assert.ok(mark(ctx, T.ink).some((c) => c.w === 6 && c.h === 1));
			ctx = fakeCtx();
			draw(ctx, base({ hover: "sound" }));
			assert.ok(at(ctx, sound.x, sound.y).some((c) => c.w === sound.w && c.h === sound.h && c.color === T.hot)); // HOVERED: LIT, THE BOX INVERTED
			assert.ok(mark(ctx, T.bg).some((c) => c.w === 6 && c.h === 5));
		});

		test("the Evaluation graph draws the player's chance by ply, & says why when there is none", () => {
			assert.deepEqual(evalSteps(base({ eval: { scores: [50, 100, null, 25] } }), 10), [0, 1, null, -0.5]);
			assert.deepEqual(evalSteps(base({ playerColor: "b", eval: { scores: [50, 100, null, 25] } }), 2), [null, 0.5]); // BLACK'S SIDE, THE LAST 2
			assert.deepEqual(evalSteps(base({ page: "analysis", playerColor: "b", eval: { scores: [50, 100] } }), 2), [0, 1], "the analysis board: White's side whoever is to move");
			assert.deepEqual(evalSteps(base(), 10), []);
			// THE GRAPH'S BOX IS AT (151, 108); ITS MIDDLE LINE AT y 133; EACH STEP 5 px WIDE FROM x 157
			let ctx = fakeCtx();
			draw(ctx, base({ eval: { allowed: true, scores: [50, 100], failed: false } }));
			assert.ok(at(ctx, 157, 133).some((c) => c.w === 5 && c.h === 1 && c.color === T.ink));
			assert.ok(at(ctx, 162, 122).some((c) => c.w === 5 && c.h === 1 && c.color === T.ink));
			const steps = (c) => c.calls.filter((r) => r.w === 5 && r.h === 1 && r.x >= 157 && r.y > 118 && r.y < 150 && r.color === T.ink).length;
			for (const e of [undefined, { allowed: false, scores: [50] }, { allowed: true, scores: [null], failed: true }, { allowed: true, scores: [] }]) {
				ctx = fakeCtx();
				draw(ctx, base({ eval: e }));
				assert.equal(steps(ctx), 0, JSON.stringify(e));
			}
		});

		test("the bottom lamps: LINK when online, REC while saving, CHECK in check", () => {
			const on = (ctx, i) => at(ctx, 147 + i * 42, 166).some((c) => c.w === 6 && c.h === 5 && c.color === T.hot);
			let ctx = fakeCtx();
			draw(ctx, base());
			assert.deepEqual([0, 1, 2].map((i) => on(ctx, i)), [true, false, false]);
			ctx = fakeCtx();
			draw(ctx, base({ offline: true, saving: true, check: true, reduce: true }));
			assert.deepEqual([0, 1, 2].map((i) => on(ctx, i)), [false, true, true]);
			// REC BLINKS WITH now UNLESS reduce
			const recs = [0, 500].map((now) => { const c = fakeCtx(); draw(c, base({ saving: true, now, startedAt: 0, movedAt: 0 })); return on(c, 1); });
			assert.notEqual(recs[0], recs[1]);
		});

		test("Core load fills 2 cells idle, moves while busy and is still under reduce; Move time fills 1 cell per 2.5 s up to 24", () => {
			// METERS AT (6, 15) AND (6, 37): CELL k AT x 6 + 5k, SOLID ink WHEN FILLED
			const filled = (ctx, y) => ctx.calls.filter((c) => c.y === y && c.w === 4 && c.h === 7 && c.color === T.ink).length;
			const core = (over) => { const c = fakeCtx(); draw(c, base(over)); return filled(c, 15); };
			assert.equal(core({}), 2);
			const busy = [0, 250, 500, 750, 1000, 1250].map((now) => core({ thinking: true, now }));
			assert.ok(new Set(busy).size > 1, String(busy));
			const still = [0, 250, 500, 750].map((now) => core({ saving: true, reduce: true, now }));
			assert.equal(new Set(still).size, 1);
			assert.ok(still[0] > 2);
			const move = (ms) => { const c = fakeCtx(); draw(c, base({ now: 100000 + ms })); return filled(c, 37); };
			assert.deepEqual([0, 2400, 2500, 10000, 600000].map(move), [0, 0, 1, 4, 24]);
			const c = fakeCtx(); draw(c, base({ movedAt: undefined })); assert.equal(filled(c, 37), 0);
		});
	});
});

// /
describe("screens-diagnostics", () => {
	const diag = require("../../src/js/gameplay/three/monitor/screens/diagnostics.js");

	const T = testTheme();

	const act = (id, shown, enabled) => ({ id, label: id, shown, enabled });
	const base = (more = {}) => ({ T, ui: {}, now: 0, offline: false, over: false, actions: [act("hint", true, true), act("takeback", true, true)], ...more });

	describe("diagnostics window", () => {
		test("a healthy session lists only the S codes", () => {
			assert.deepEqual(diag.codes(base()), [["S01", "No action required."], ["S02", "Session may continue."]]);
		});

		test("every fault is listed in order and S01 drops out", () => {
			const v = base({ offline: true, actions: [act("takeback", true, false), act("hint", true, false)] });
			assert.deepEqual(diag.codes(v), [["F02", "LINK_UNSTABLE"], ["F03", "GUIDANCE_LIMIT_REACHED"], ["F04", "REVERSAL_NOT_PERMITTED"], ["S02", "Session may continue."]]);
		});

		test("a hidden or missing action gives no fault", () => {
			assert.deepEqual(diag.codes(base({ actions: [act("hint", false, false)] })).map((c) => c[0]), ["S01", "S02"]);
			assert.deepEqual(diag.codes({ T }).map((c) => c[0]), ["S01", "S02"]);
		});

		test("an empty entry or an actions value that is no list gives no fault", () => {
			assert.deepEqual(diag.codes(base({ actions: [null, act("hint", true, false)] })).map((c) => c[0]), ["F03", "S02"]);
			assert.deepEqual(diag.codes(base({ actions: {} })).map((c) => c[0]), ["S01", "S02"]);
		});

		test("a finished game reads Session closed", () => {
			assert.deepEqual(diag.codes(base({ over: true })).at(-1), ["S02", "Session closed."]);
		});

		test("no code or text names cards, whatever the game", () => {
			for (const cards of [true, false, undefined]) {
				const v = base({ cards, offline: true, actions: [act("hint", true, false), act("takeback", true, false)] });
				for (const [code, text] of diag.codes(v)) assert.doesNotMatch(code + text, /card|curse/i);
				assert.doesNotMatch(diag.speak(v), /card|curse/i);
			}
		});

		test("draw stays inside size(v) on whole pixels and draws no window background", () => {
			for (const v of [base(), base({ offline: true, actions: [act("hint", true, false), act("takeback", true, false)] })]) {
				const ctx = fakeCtx();
				diag.draw(ctx, v);
				const s = diag.size(v);
				assert.ok(ctx.calls.length > 0);
				for (const c of ctx.calls) {
					assert.ok([c.x, c.y, c.w, c.h].every(Number.isInteger));
					assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= s.w && c.y + c.h <= s.h, JSON.stringify(c));
				}
				assert.ok(!ctx.calls.some((c) => c.x === 0 && c.y === 0 && c.w === s.w && c.h === s.h), "no background fill");
			}
		});

		test("size is 266 wide and 27 plus 9 per code tall", () => {
			assert.deepEqual(diag.size(base()), { w: 266, h: 27 + 2 * 9 });
			const v = base({ offline: true, actions: [act("hint", true, false), act("takeback", true, false)] });
			assert.deepEqual(diag.size(v), { w: 266, h: 27 + 4 * 9 });
			assert.deepEqual(diag.size({ T }), { w: 266, h: 45 });
		});

		test("each extra code makes the content 9 taller", () => {
			const one = diag.size(base({ offline: true })).h; // F02, S02
			const two = diag.size(base({ offline: true, actions: [act("hint", true, false)] })).h; // F02, F03, S02
			assert.equal(two - one, 9);
		});

		test("the header sits at the content's top left: boxed DIAGNOSTICS, filled FAULT CODES", () => {
			const ctx = fakeCtx();
			diag.draw(ctx, base());
			assert.ok(ctx.calls.some((c) => c.x === 128 && c.y === 4 && c.w === 122 && c.h === 13 && c.color === T.ink));
			assert.ok(ctx.calls.some((c) => c.x === 4 && c.y === 4 && c.w === 122 && c.color === T.ink));
		});

		test("F code rows draw hot and S code rows draw ink, one row per code at pitch 9", () => {
			const ctx = fakeCtx();
			const v = base({ offline: true });
			diag.draw(ctx, v);
			const list = diag.codes(v);
			const rows = diag.rows(v);
			assert.deepEqual(rows, list.map((c, i) => ({ code: c[0], text: c[1], y: 21 + i * 9 })));
			rows.forEach(({ code, y }, i) => {
				const row = ctx.calls.filter((c) => c.y >= y && c.y < y + 7 && c.w === 1 && c.h === 1);
				assert.ok(row.length > 0, `row ${i} drew`);
				const want = code[0] === "F" ? T.hot : T.ink;
				for (const c of row) assert.equal(c.color, want);
			});
		});

		test("the content follows its window's width: one header bar under 254 px, none under 120", () => {
			for (const w of [58, 119, 120, 253, 254, 266, 300]) {
				const v = base({ offline: true, box: { w, h: 60 } }), ctx = fakeCtx(), s = diag.size(v);
				assert.equal(s.w, w);
				diag.draw(ctx, v);
				for (const c of ctx.calls) { assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= s.w && c.y + c.h <= s.h, `${w}: ${JSON.stringify(c)}`); }
				assert.equal(diag.rows(v)[0].y, w < 120 ? 6 : 21);
				assert.equal(ctx.calls.some((c) => c.h === 13 && c.y === 4), w >= 120);
			}
		});

		test("draw is safe on a sparse v", () => {
			assert.doesNotThrow(() => diag.draw(fakeCtx(), { T }));
			assert.doesNotThrow(() => diag.buttons({ T }));
			assert.doesNotThrow(() => diag.size({ T }));
			assert.doesNotThrow(() => diag.speak({ T }));
		});

		test("no buttons, and press does nothing", () => {
			assert.deepEqual(diag.buttons(base()), []);
			let called = false;
			const handlers = { ui: () => { called = true; }, screen: () => { called = true; } };
			for (const id of ["close", "tab:log", "nope"]) diag.press(id, handlers, base());
			assert.doesNotThrow(() => diag.press("close", {}, base()));
			assert.equal(called, false);
		});

		test("exports size, codes, rows, draw, buttons, press and speak, and no inside or ROW_Y", () => {
			for (const k of ["size", "codes", "rows", "draw", "buttons", "press", "speak"]) assert.equal(typeof diag[k], "function", k);
			assert.equal(diag.inside, undefined);
			assert.equal(diag.ROW_Y, undefined);
		});

		test("speak names the window then each code's text", () => {
			assert.equal(diag.speak(base({ over: true })), "Diagnostics. No action required. Session closed.");
			assert.equal(diag.speak(base({ offline: true })), "Diagnostics. Link unstable. Session may continue.");
		});
	});
});

// /
describe("screens-theme", () => {
	const theme = require("../../src/js/gameplay/three/monitor/screens/theme.js");
	const { THEME_IDS, themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");

	const T = testTheme({ id: "paper", label: "Black on white" });

	const filled = (ctx, b) => ctx.calls.some((c) => c.x === b.x && c.y === b.y && c.w === b.w && c.h === b.h && c.color === T.hot);

	describe("theme window", () => {
		test("five buttons, one per theme in order, with their ids, rects and labels; only the current one is on", () => {
			assert.deepEqual(theme.buttons({ T }), THEME_IDS.map((id, i) => ({ id: "theme:" + id, x: 6, y: 6 + i * 15, w: 146, h: 13, label: themeFor(id).label, enabled: true, ...(id === "paper" ? { on: true } : {}) })));
			assert.deepEqual(theme.buttons({ T }).map((b) => b.label), ["Slate / Amber", "Base", "Black on white", "Contrast: yellow", "Contrast: green"]);
		});

		test("size is 158 wide and holds the fifth button", () => {
			const s = theme.size({ T });
			assert.deepEqual(s, { w: 158, h: 85 });
			const last = theme.buttons({ T }).at(-1);
			assert.ok(last.y + last.h + 1 <= s.h && last.x + last.w + 1 <= s.w);
		});

		test("press on a theme asks for that theme once, also for the current one", () => {
			const got = [];
			const handlers = { prefs: (p) => got.push(p) };
			theme.press("theme:paper", handlers, { T });
			assert.deepEqual(got, [{ theme: "paper" }]);
		});

		test("press on an unknown theme or close does nothing", () => {
			const got = [];
			const handlers = { prefs: (p) => got.push(p), screen: (p) => got.push(p), ui: (p) => got.push(p) };
			theme.press("theme:nope", handlers, { T });
			theme.press("close", handlers, { T });
			theme.press("theme:", handlers, { T });
			assert.deepEqual(got, []);
		});

		test("no button is filled when nothing is focused or hovered, the current theme's neither", () => {
			const ctx = fakeCtx();
			theme.draw(ctx, { T });
			for (const b of theme.buttons({ T })) assert.equal(filled(ctx, b), false, b.id);
		});

		test("the current theme carries a box at its right end that others lack: ink on a plain button, inverted on a lit one", () => {
			const inside = (ctx, b, color) => ctx.calls.some((c) => c.color === color && c.w === 6 && c.h === 5 && c.x > b.x && c.x + c.w < b.x + b.w && c.y > b.y && c.y + c.h < b.y + b.h);
			const [, base, paper] = theme.buttons({ T });
			let ctx = fakeCtx();
			theme.draw(ctx, { T, focus: "theme:base" });
			assert.equal(inside(ctx, paper, T.ink), true);
			assert.equal(inside(ctx, base, T.ink) || inside(ctx, base, T.bg), false);
			ctx = fakeCtx();
			theme.draw(ctx, { T, hover: "theme:paper" });
			assert.equal(filled(ctx, paper), true);
			assert.equal(inside(ctx, paper, T.bg), true);
		});

		test("only a focused or hovered button is lit", () => {
			for (const key of ["focus", "hover"]) {
				const ctx = fakeCtx();
				theme.draw(ctx, { T, [key]: "theme:contrast" });
				const b = theme.buttons({ T });
				assert.equal(filled(ctx, b[3]), true, key);
				assert.equal(filled(ctx, b[2]), false, key);
				assert.equal(filled(ctx, b[0]), false, key);
			}
		});

		test("nothing is drawn off whole pixels, at a negative x or y, or past size", () => {
			const ctx = fakeCtx();
			theme.draw(ctx, { T, focus: "theme:contrastgreen" });
			const s = theme.size({ T });
			assert.ok(ctx.calls.length > 0);
			for (const c of ctx.calls) {
				assert.ok([c.x, c.y, c.w, c.h].every(Number.isInteger));
				assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= s.w && c.y + c.h <= s.h, JSON.stringify(c));
			}
		});

		test("the buttons are as wide as the window", () => {
			for (const w of [58, 100, 158, 240]) {
				const v = { T, box: { w, h: 60 } }, s = theme.size(v), ctx = fakeCtx();
				assert.equal(s.w, w);
				theme.draw(ctx, v);
				for (const b of theme.buttons(v)) { assert.equal(b.w, w - 12); }
				for (const c of ctx.calls) { assert.ok(c.x >= 0 && c.x + c.w <= s.w && c.y + c.h <= s.h, `${w}: ${JSON.stringify(c)}`); }
			}
		});

		test("speak names the current theme's label", () => {
			assert.equal(theme.speak({ T }), "Theme. Current: Black on white.");
			assert.equal(theme.speak({ T: themeFor("contrast") }), "Theme. Current: Contrast: yellow.");
		});

		test("safe on a sparse v, and no card or curse word", () => {
			assert.doesNotThrow(() => theme.draw(fakeCtx(), {}));
			assert.doesNotThrow(() => theme.buttons({}));
			assert.doesNotThrow(() => theme.size({}));
			assert.equal(theme.speak({}), "Theme. Current: Slate / Amber.");
			assert.equal(theme.tick, undefined);
			for (const text of [theme.speak({ T }), ...theme.buttons({ T }).map((b) => b.label)]) assert.doesNotMatch(text, /card|curse/i);
		});
	});
});

// /
describe("screens-admin", () => {
	const admin = require("../../src/js/gameplay/three/monitor/screens/admin.js");
	const T = testTheme();
	const base = (over = {}) => ({ T, over: false, offers: {}, actions: [{ id: "takeback", shown: true, enabled: true }], term: { log: [] }, ui: {}, now: 0, ...over });

	test("REQUEST says what stands with the reversal & is pressable only when one can be asked", () => {
		assert.deepEqual(admin.request(base()), { line: "Reversal - press to request", enabled: true, granted: false });
		assert.deepEqual(admin.request(base({ actions: [] })), { line: "Reversal - not permitted", enabled: false, granted: false });
		assert.deepEqual(admin.request(base({ offers: { takeback: "sent" } })), { line: "Reversal - under review", enabled: false, granted: false });
		assert.equal(admin.request(base({ offers: { takeback: "incoming" } })).enabled, false);
		assert.equal(admin.request(base({ term: { log: [["00:01", "Reversal granted. Noted.", "ink"]] } })).granted, true);
		const calls = [];
		admin.press("request", { takeback: () => calls.push("takeback") }, base({ actions: [] }));
		assert.deepEqual(calls, []);
		admin.press("request", { takeback: () => calls.push("takeback") }, base());
		assert.deepEqual(calls, ["takeback"]);
	});

	test("OVERRIDE asks first, forfeits on the second press & is off once the session closed", () => {
		const calls = [], h = { ui: (p) => calls.push(["ui", p]), forfeit: () => calls.push(["forfeit"]) };
		admin.press("override", h, base());
		assert.deepEqual(calls, [["ui", { confirm: true }]]);
		admin.press("override", h, base({ ui: { confirm: true } }));
		assert.deepEqual(calls.slice(1), [["ui", { confirm: false }], ["forfeit"]]);
		assert.equal(admin.override(base({ ui: { confirm: true } })).line, "End session - confirm?");
		assert.deepEqual(admin.override(base({ over: true, ui: { confirm: true } })), { line: "Session closed.", enabled: false, asking: false });
		admin.press("override", h, base({ over: true }));
		assert.equal(calls.length, 3);
		assert.equal(admin.tick(base({ ui: { confirm: true } })), 700);
		assert.equal(admin.tick(base({ ui: { confirm: true }, reduce: true })), null);
		assert.equal(admin.tick(base()), null);
	});

	test("the two panels are as wide as the window & nothing is drawn outside size(v); a sparse v never throws", () => {
		for (const w of [58, 119, 120, 206, 300]) {
			const v = base({ box: { w, h: 60 }, hover: "request", ui: { confirm: true } }), s = admin.size(v), ctx = fakeCtx();
			assert.deepEqual(s, { w, h: 92 });
			admin.draw(ctx, v);
			assert.deepEqual(admin.buttons(v).map((b) => [b.id, b.w]), [["request", w - 12], ["override", w - 12]]);
			for (const c of ctx.calls) { assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= s.w && c.y + c.h <= s.h, `${w}: ${JSON.stringify(c)}`); }
		}
		assert.doesNotThrow(() => { admin.draw(fakeCtx(), { T }); admin.buttons({ T }); admin.speak({ T }); admin.press("override", {}, { T, over: true }); });
		assert.doesNotMatch(admin.speak(base()), /card|operator/i);
	});
});
