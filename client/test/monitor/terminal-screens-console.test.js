/*
 *  terminal-screens-console.test.js  --  chess frontend tests
 *	The terminal's drawing: the Session, Log & Mail windows.
 *	One describe per source file. Run with npm run test:client
 *
 */

const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { testTheme, fakeCtx } = require("../helpers/monitorCanvas.js");

// /
describe("screens-session", () => {
	const session = require("../../src/js/gameplay/three/monitor/screens/session.js");
	const { INPUT_MAX } = require("../../src/js/gameplay/three/monitor/commands.js");

	const { size, rows, draw, buttons, press, speak, tick } = session;

	const T = testTheme();

	const lines = (n) => Array.from({ length: n }, (_, i) => [`line ${i}`, ["ink", "dim", "hot"][i % 3]]);
	const BOX = { w: 250, h: 158 };
	const base = (over = {}) => ({ T, term: { lines: lines(3) }, ui: {}, input: "", cursorOn: false, focus: "console", zoomed: true, reduce: false, now: 0, box: BOX, ...over });
	const textRows = (ctx, color) => new Set(ctx.calls.filter((c) => c.color === color && c.w === 1 && c.h === 1).map((c) => c.y));

	describe("session screen", () => {
		test("a 250 x 158 box with 30 lines shows the last 15 in their tones and the prompt", () => {
			const r = rows(base({ term: { lines: lines(30) } }));
			assert.equal(r.length, 16);
			assert.deepEqual(r.slice(0, 15).map((x) => x.text), lines(30).slice(-15).map(([t]) => t));
			r.slice(0, 15).forEach((x, i) => { assert.equal(x.y, 6 + i * 9); assert.equal(x.x, 6); assert.equal(x.color, T[lines(30)[15 + i][1]]); });
			assert.deepEqual(r[15], { text: "> ", x: 6, y: 6 + 15 * 9, color: T.hot });
		});

		test("a 250 x 60 box shows 4 lines and the prompt", () => {
			const r = rows(base({ term: { lines: lines(30) }, box: { w: 250, h: 60 } }));
			assert.equal(r.length, 5);
			assert.deepEqual(r.slice(0, 4).map((x) => x.text), ["line 26", "line 27", "line 28", "line 29"]);
			assert.equal(r[4].text, "> ");
		});

		test("a 250 x 20 box shows only the prompt", () => {
			assert.deepEqual(rows(base({ term: { lines: lines(30) }, box: { w: 250, h: 20 } })), [{ text: "> ", x: 6, y: 6, color: T.hot }]);
		});

		test("a 250 x 8 box draws nothing and does not throw", () => {
			const v = base({ term: { lines: lines(30) }, box: { w: 250, h: 8 }, cursorOn: true });
			assert.deepEqual(rows(v), []);
			const ctx = fakeCtx();
			assert.doesNotThrow(() => draw(ctx, v));
			assert.equal(ctx.calls.length, 0);
		});

		test("the prompt row follows the last line, not the bottom", () => {
			const r = rows(base({ input: "move e4" }));
			assert.deepEqual(r[r.length - 1], { text: "> move e4", x: 6, y: 6 + 3 * 9, color: T.hot });
		});

		test("a 100 px wide box draws nothing at x >= 100 or below its height", () => {
			const box = { w: 100, h: 60 };
			const ctx = fakeCtx();
			draw(ctx, base({ box, term: { lines: [["x".repeat(60), "ink"], ...lines(10)] }, input: "W".repeat(INPUT_MAX), cursorOn: true }));
			assert.ok(ctx.calls.length > 0);
			for (const c of ctx.calls) { assert.ok(c.x + c.w <= 100 && c.y + c.h <= 60, `fill at ${c.x},${c.y} ${c.w}x${c.h}`); }
		});

		test("a 60-letter line and a full input of W stay inside a 250 box", () => {
			const ctx = fakeCtx();
			draw(ctx, base({ term: { lines: [["x".repeat(60), "ink"]] }, input: "W".repeat(INPUT_MAX), cursorOn: true }));
			for (const c of ctx.calls) { assert.ok(c.x + c.w <= 250 - 6, `fill at ${c.x} + ${c.w}`); }
		});

		test("nothing is drawn at a negative x or y", () => {
			const ctx = fakeCtx();
			draw(ctx, base({ term: { lines: lines(30) }, cursorOn: true }));
			for (const c of ctx.calls) { assert.ok(c.x >= 0 && c.y >= 0, `fill at ${c.x},${c.y}`); }
		});

		test("no cursor without focus on the console, a 5 x 7 cursor in hot with it", () => {
			const block = (ctx) => ctx.calls.filter((c) => c.w === 5 && c.h === 7 && c.color === T.hot);
			const off = fakeCtx(); draw(off, base({ input: "ab" }));
			assert.equal(block(off).length, 0);
			const on = fakeCtx(); draw(on, base({ input: "ab", cursorOn: true }));
			assert.deepEqual(block(on).map(({ x, y }) => ({ x, y })), [{ x: 6 + 4 * 6, y: 6 + 3 * 9 }]);
			const away = fakeCtx(); draw(away, base({ input: "ab", cursorOn: true, focus: "mail" }));
			assert.equal(block(away).length, 0);
		});

		test("draws lines in their tones and the prompt in hot, an unknown tone in ink", () => {
			const ctx = fakeCtx();
			draw(ctx, base());
			assert.ok(textRows(ctx, T.ink).has(6));
			assert.ok(textRows(ctx, T.dim).has(15));
			assert.ok(textRows(ctx, T.hot).has(24));
			assert.ok(textRows(ctx, T.hot).has(33));
			assert.equal(rows(base({ term: { lines: [["a", "faint"]] } }))[0].color, T.ink);
		});

		test("size is the box itself, or 250 x 158 without one", () => {
			assert.deepEqual(size(base({ box: { w: 120, h: 70 } })), { w: 120, h: 70 });
			assert.deepEqual(size({ T }), { w: 250, h: 158 });
		});

		test("buttons is the one console button covering the box", () => {
			assert.deepEqual(buttons(base({ box: { w: 120, h: 70 } })), [{ id: "console", x: 0, y: 0, w: 120, h: 70, label: "Console", enabled: true }]);
		});

		test("press: console starts typing, anything else does nothing", () => {
			const got = [];
			const handlers = { ui: (p) => got.push(["ui", p]), screen: (id) => got.push(["screen", id]) };
			press("console", handlers, base());
			press("close", handlers, base());
			press("nope", handlers, base());
			assert.deepEqual(got, [["ui", { typing: true }]]);
		});

		test("tick is 500 when zoomed, null under reduce or away from the monitor", () => {
			assert.equal(tick(base()), 500);
			assert.equal(tick(base({ reduce: true })), null);
			assert.equal(tick(base({ zoomed: false })), null);
		});

		test("speak is the last printed line, or says there is none", () => {
			assert.equal(speak(base()), "line 2");
			assert.equal(speak(base({ term: { lines: [] } })), "No output yet.");
		});

		test("a sparse v draws the prompt at the default size and never throws", () => {
			const v = { T };
			assert.doesNotThrow(() => draw(fakeCtx(), v));
			assert.deepEqual(rows(v), [{ text: "> ", x: 6, y: 6, color: T.hot }]);
			assert.equal(rows({ T, term: { lines: lines(30) } }).length, 16);
			assert.equal(speak(v), "No output yet.");
			assert.deepEqual(buttons(v), [{ id: "console", x: 0, y: 0, w: 250, h: 158, label: "Console", enabled: true }]);
			assert.equal(tick(v), null);
		});
	});
});

// /
describe("screens-log", () => {
	const log = require("../../src/js/gameplay/three/monitor/screens/log.js");

	const T = testTheme();

	const entries = (n, text = "Entry") => Array.from({ length: n }, (_, i) => ["14:" + String(i % 60).padStart(2, "0"), `${text} ${i + 1}`, "ink"]);
	const base = (n = 0, extra = {}) => ({ T, term: { log: entries(n) }, ui: {}, now: 0, box: { w: 278, h: 160 }, ...extra });
	const spy = () => { const got = []; return { got, ui: (p) => got.push(p), screen: (id) => got.push({ screen: id }) }; };
	const pixelsIn = (calls, y) => calls.filter((c) => c.w === 1 && c.h === 1 && c.y >= y && c.y < y + 7); // ONE TEXT ROW'S DOTS

	describe("log screen rows", () => {
		test("3 entries number 001 to 003 at y 11, 20 and 29", () => {
			const r = log.rows(base(3));
			assert.deepEqual(r.map((x) => x.no), ["001", "002", "003"]);
			assert.deepEqual(r.map((x) => x.y), [11, 20, 29]);
			assert.equal(r[2].text, "Entry 3");
		});

		test("40 entries give all 40 rows, oldest first", () => {
			const r = log.rows(base(40));
			assert.equal(r.length, 40);
			assert.equal(r[0].no, "001");
			assert.equal(r[39].no, "040");
			assert.equal(r[39].y, 11 + 39 * 9);
		});

		test("past 999 the number shows its last three digits", () => {
			const r = log.rows(base(1001));
			assert.equal(r[1000].no, "001");
			assert.equal(r[999].no, "000");
		});

		test("a wider box shows more of a long entry and the time is drawn as given", () => {
			const v = (w) => { const x = base(0, { box: { w, h: 100 } }); x.term.log = [[1402, "x".repeat(60), "hot"]]; return x; };
			const [narrow] = log.rows(v(160)), [wide] = log.rows(v(278));
			assert.ok([...wide.text].length > [...narrow.text].length);
			assert.equal(narrow.time, "1402");
			assert.equal(narrow.tone, "hot");
		});

		test("the count line for 0, 1 and 2 entries", () => {
			assert.equal(log.countLine(base(0)), "0 entries. Recording.");
			assert.equal(log.countLine(base(1)), "1 entry. Recording.");
			assert.equal(log.countLine(base(2)), "2 entries. Recording.");
		});
	});

	describe("log screen size", () => {
		test("40 entries are 11 + 360 + 13 tall at the box's width", () => {
			assert.deepEqual(log.size(base(40)), { w: 278, h: 11 + 360 + 13 });
		});

		test("no entries size for one row", () => {
			assert.deepEqual(log.size(base(0)), { w: 278, h: 11 + 9 + 13 });
		});

		test("with no box the width is 278", () => {
			assert.equal(log.size({ T, term: { log: entries(2) } }).w, 278);
			assert.equal(log.size({ T }).h, 11 + 9 + 13);
		});
	});

	describe("log screen drawing", () => {
		test("3 entries draw their rows and the count line under them in dim", () => {
			const ctx = fakeCtx();
			log.draw(ctx, base(3));
			for (const y of [11, 20, 29]) { assert.ok(pixelsIn(ctx.calls, y).length > 0, `row at ${y}`); }
			const count = pixelsIn(ctx.calls, 11 + 27 + 4);
			assert.ok(count.length > 0);
			assert.ok(count.every((c) => c.color === T.dim));
			assert.equal(ctx.calls.some((c) => c.y >= 11 + 27 + 4 + 9), false);
		});

		test("40 entries all draw, the last row and the count line too", () => {
			const ctx = fakeCtx();
			log.draw(ctx, base(40));
			assert.ok(pixelsIn(ctx.calls, 11 + 39 * 9).length > 0);
			assert.ok(pixelsIn(ctx.calls, 11 + 360 + 4).length > 0);
		});

		test("the header bar spans the content's width at y 0, 11 tall", () => {
			const ctx = fakeCtx();
			log.draw(ctx, base(3, { box: { w: 200, h: 100 } }));
			assert.ok(ctx.calls.some((c) => c.x === 0 && c.y === 0 && c.w === 200 && c.h === 11 && c.color === T.ink));
		});

		test("no entries draw No entries yet. in dim on the first row", () => {
			const ctx = fakeCtx();
			log.draw(ctx, base(0));
			const row = pixelsIn(ctx.calls, 11);
			assert.ok(row.length > 0);
			assert.ok(row.every((c) => c.color === T.dim));
			assert.ok(pixelsIn(ctx.calls, 11 + 9 + 4).length > 0);
		});

		test("with a 120 px wide box nothing is drawn at x 120 or past it", () => {
			const v = base(0, { box: { w: 120, h: 80 } }); v.term.log = entries(5, "W".repeat(80));
			const ctx = fakeCtx();
			log.draw(ctx, v);
			assert.ok(ctx.calls.every((c) => c.x + c.w <= 120));
		});

		test("with a 278 box a 60-letter entry stays inside 278", () => {
			const v = base(0); v.term.log = [["14:02", "W".repeat(60), "ink"]];
			const ctx = fakeCtx();
			log.draw(ctx, v);
			assert.ok(pixelsIn(ctx.calls, 11).length > 0);
			assert.ok(ctx.calls.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.w <= 278));
			assert.ok(ctx.calls.every((c) => [c.x, c.y, c.w, c.h].every(Number.isInteger)));
		});

		test("an entry draws in its tone's colour", () => {
			const v = base(0); v.term.log = [["14:02", "Hot", "hot"]];
			const ctx = fakeCtx();
			log.draw(ctx, v);
			assert.ok(pixelsIn(ctx.calls, 11).some((c) => c.color === T.hot));
		});

		test("a sparse v with no term or box draws without throwing", () => {
			assert.doesNotThrow(() => log.draw(fakeCtx(), { T }));
			assert.equal(log.speak({ T }), "0 entries. Recording. No entries yet.");
		});
	});

	describe("log screen input", () => {
		test("buttons is empty and press does nothing", () => {
			assert.deepEqual(log.buttons(base(3)), []);
			const h = spy();
			log.press("close", h, base(3));
			assert.deepEqual(h.got, []);
		});

		test("there is no keys export and no tick", () => {
			assert.equal(log.keys, undefined);
			assert.equal(log.tick, undefined);
		});

		test("speak gives the count line and the newest entry", () => {
			assert.equal(log.speak(base(3)), "3 entries. Recording. Entry 3");
		});
	});

	test("a malformed log entry is skipped instead of drawn", () => {
		const v = { T, term: { log: [null, 5, {}, ["14:02", "New session opened.", "ink"]] } };
		assert.equal(log.countLine(v), "1 entry. Recording.");
		assert.equal(log.rows(v).length, 1);
		assert.equal(log.rows(v)[0].no, "001");
		assert.equal(log.size(v).h, 11 + 9 + 13);
		assert.doesNotThrow(() => log.speak(v));
		assert.doesNotThrow(() => log.draw(fakeCtx(), v));
	});
});

// /
describe("screens-mail", () => {
	const mail = require("../../src/js/gameplay/three/monitor/screens/mail.js");

	const { size, draw, buttons, press, speak, SUBJECT, bodyOf } = mail;

	const T = testTheme();

	const m = (kind, text, read = false) => ({ kind, at: "00:01", text, read });
	const ACTIONS = [
		{ id: "hint", label: "Hint", shown: true, enabled: true },
		{ id: "takeback", label: "Takeback", shown: true, enabled: true },
		{ id: "draw", label: "Draw", shown: true, enabled: true },
	];
	function base(extra = {}) {
		return { T, ai: true, who: "GUEST", term: { mail: [] }, ui: {}, actions: ACTIONS, offers: { draw: null, takeback: null }, now: 0, ...extra };
	}
	function spy() {
		const calls = [];
		const h = {};
		for (const name of ["hint", "takeback", "draw", "declineDraw", "declineTakeback", "screen", "ui", "read"]) { h[name] = (...args) => calls.push([name, ...args]); }
		return { h, calls };
	}
	const ids = (v) => buttons(v).map((b) => b.id);
	const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

	describe("mail screen", () => {
		test("with no mail it says No mail. and offers no accept", () => {
			const v = base();
			assert.equal(speak(v), "No mail.");
			assert.ok(!ids(v).includes("accept"));
			assert.ok(!ids(v).some((id) => id.startsWith("msg:")));
		});

		test("a terms mail with an incoming draw offer has accept and decline", () => {
			const v = base({ term: { mail: [m("terms", "[UNIT] proposes terms.")] }, offers: { draw: "incoming", takeback: null } });
			assert.ok(ids(v).includes("accept"));
			assert.ok(ids(v).includes("decline"));
		});

		test("a terms mail whose offer is gone has neither accept nor decline", () => {
			const v = base({ term: { mail: [m("terms", "[UNIT] proposes terms.")] } });
			assert.ok(!ids(v).includes("accept"));
			assert.ok(!ids(v).includes("decline"));
		});

		test("accept on terms calls draw, decline on a reversal calls declineTakeback", () => {
			const t = base({ term: { mail: [m("terms", "x")] }, offers: { draw: "incoming" } });
			const s1 = spy();
			press("accept", s1.h, t);
			assert.deepEqual(s1.calls, [["draw"]]);
			const r = base({ term: { mail: [m("reversal", "x")] }, offers: { takeback: "incoming" } });
			const s2 = spy();
			press("decline", s2.h, r);
			assert.deepEqual(s2.calls, [["declineTakeback"]]);
			const s3 = spy();
			press("accept", s3.h, r);
			assert.deepEqual(s3.calls, [["takeback"]]);
		});

		test("req:hint is missing when not shown and disabled when not enabled", () => {
			const hidden = base({ actions: [{ id: "hint", shown: false, enabled: true }, ...ACTIONS.slice(1)] });
			assert.ok(!ids(hidden).includes("req:hint"));
			const off = base({ actions: [{ id: "hint", shown: true, enabled: false }, ...ACTIONS.slice(1)] });
			const b = buttons(off).find((x) => x.id === "req:hint");
			assert.equal(b.enabled, false);
			assert.equal(b.label, "Guidance");
			const s = spy();
			press("req:hint", s.h, off);
			assert.deepEqual(s.calls, []);
		});

		test("Guidance & Reversal call their handlers; Terms opens the player's terms as a mail that Accept sends & Decline drops", () => {
			const s = spy();
			for (const id of ["req:hint", "req:takeback", "req:draw"]) { press(id, s.h, base()); }
			assert.deepEqual(s.calls, [["hint"], ["takeback"], ["ui", { draft: "terms" }]]);
			const v = base({ ui: { draft: "terms" }, term: { mail: [m("check", "a")] } });
			assert.deepEqual(buttons(v).slice(-2).map((b) => b.id), ["accept", "decline"]);
			assert.match(speak(v), /^Your terms/);
			const yes = spy(), no = spy();
			press("accept", yes.h, v);
			assert.deepEqual(yes.calls, [["ui", { draft: null, selected: null }], ["draw"]]);
			press("decline", no.h, v);
			assert.deepEqual(no.calls, [["ui", { draft: null, selected: null }]]);
			// NO DRAFT ONCE THE OFFER CAN'T BE SENT
			const off = base({ ui: { draft: "terms" }, actions: ACTIONS.map((a) => (a.id === "draw" ? { ...a, enabled: false } : a)) });
			assert.ok(!buttons(off).some((b) => b.id === "accept"));
			// THE DRAFT'S ROWS: FROM THE PLAYER, TO THE OTHER SIDE; NO LISTED MAIL IS DRAWN AS THE ONE SHOWN
			const c = fakeCtx();
			draw(c, v);
			assert.ok(!c.calls.some((r) => r.x === 5 && r.y === 7 && r.w === 74 && r.h === 11 && r.color === T.ink));
			assert.equal(mail.fromOf({ draft: true }, base({ who: "ZOE" })), "[ZOE]");
		});

		test("an unread mail is marked hot and msg:0 selects and reads it", () => {
			const v = base({ term: { mail: [m("check", "Notice: check."), m("lost", "Asset lost.", true)] }, ui: { selected: 1 } });
			const c = fakeCtx();
			draw(c, v);
			// newest on top: mail 1 in row 0 (y 7), mail 0 in row 1 (y 20); the mark sits at (8, y + 4)
			assert.ok(c.calls.some((r) => r.x === 8 && r.y === 24 && r.w === 6 && r.h === 3 && r.color === T.hot));
			assert.ok(!c.calls.some((r) => r.x === 8 && r.y === 11 && r.color === T.hot));
			const s = spy();
			press("msg:0", s.h, v);
			assert.deepEqual(s.calls, [["ui", { selected: 0, draft: null }], ["read", 0]]);
		});

		test("the list shows the last 6, newest on top, ids by index in term.mail", () => {
			const list = Array.from({ length: 9 }, (_, i) => m("check", `n${i}`));
			const b = buttons(base({ term: { mail: list } })).filter((x) => x.id.startsWith("msg:"));
			assert.deepEqual(b.map((x) => x.id), ["msg:8", "msg:7", "msg:6", "msg:5", "msg:4", "msg:3"]);
			assert.ok(b[0].y < b[1].y);
			assert.equal(b[0].label, "Check");
		});

		test("the selected mail is drawn inverted; out of range selects the newest", () => {
			const v = base({ term: { mail: [m("check", "a"), m("lost", "b")] }, ui: { selected: 7 } });
			const c = fakeCtx();
			draw(c, v);
			assert.ok(c.calls.some((r) => r.x === 5 && r.y === 7 && r.w === 74 && r.h === 11 && r.color === T.ink));
			assert.ok(c.calls.some((r) => r.x === 5 && r.y === 20 && r.w === 74 && r.h === 11 && r.color === T.faint));
			assert.match(speak(v), /^2 messages, 2 unread\. Asset lost\.$/);
		});

		test("button order is messages, requests, accept, decline; no close; all inside size(v) and none overlap", () => {
			const v = base({ term: { mail: Array.from({ length: 5 }, () => m("check", "a")).concat([m("terms", "b")]) }, offers: { draw: "incoming" } });
			const b = buttons(v);
			assert.deepEqual(b.map((x) => x.id), ["msg:5", "msg:4", "msg:3", "msg:2", "msg:1", "msg:0", "req:hint", "req:takeback", "req:draw", "accept", "decline"]);
			const { w, h } = size(v);
			for (const x of b) { assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= w && x.y + x.h <= h, x.id); }
			for (let i = 0; i < b.length; i++) { for (let j = i + 1; j < b.length; j++) { assert.ok(!overlap(b[i], b[j]), `${b[i].id} overlaps ${b[j].id}`); } }
			const s = spy();
			press("close", s.h, v);
			assert.deepEqual(s.calls, []);
		});

		test("in the default window the content is 278 x 180 and the buttons sit at their content-pixel rects", () => {
			assert.deepEqual(size(base()), { w: 278, h: 180 });
			const v = base({ term: { mail: [m("check", "a"), m("terms", "b")] }, offers: { draw: "incoming" } });
			const rect = (id) => { const x = buttons(v).find((b) => b.id === id); return [x.x, x.y, x.w, x.h]; };
			assert.deepEqual(rect("msg:1"), [5, 7, 74, 11]);
			assert.deepEqual(rect("msg:0"), [5, 20, 74, 11]);
			assert.deepEqual(rect("req:hint"), [5, 127, 74, 12]);
			assert.deepEqual(rect("req:takeback"), [5, 142, 74, 12]);
			assert.deepEqual(rect("req:draw"), [5, 157, 74, 12]);
			assert.deepEqual(rect("accept"), [103, 157, 70, 12]);
			assert.deepEqual(rect("decline"), [179, 157, 70, 12]);
		});

		test("the content follows its window's width: the pane narrows, & under 200 px only the mail & its answers show", () => {
			const v = base({ term: { mail: [m("check", "a"), m("terms", "b")] }, offers: { draw: "incoming" }, focus: "accept" });
			for (const w of [58, 100, 199, 200, 240, 278, 300]) {
				const at = { ...v, box: { w, h: 60 } }, s = size(at), c = fakeCtx();
				assert.equal(s.w, w);
				draw(c, at);
				for (const r of c.calls) { assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= s.w && r.y + r.h <= s.h, `${w}: ${JSON.stringify(r)}`); }
				const b = buttons(at);
				for (const x of b) { assert.ok(x.x >= 0 && x.x + x.w <= s.w && x.y + x.h <= s.h, `${w}: ${x.id}`); }
				assert.deepEqual(b.map((x) => x.id), w < 200 ? ["accept", "decline"] : ["msg:1", "msg:0", "req:hint", "req:takeback", "req:draw", "accept", "decline"]);
			}
			assert.equal(size({ T, box: { w: 20, h: 20 } }).w, 58); // NEVER NARROWER THAN THE SMALLEST WINDOW'S INSIDE
		});

		test("bodyOf keeps to 6 lines of 26 letters and says whether terms are open", () => {
			const open = bodyOf(m("terms", "[UNIT] proposes terms."), base({ offers: { draw: "incoming" } }));
			assert.ok(open.includes("Awaiting your answer."));
			const shut = bodyOf(m("terms", "[UNIT] proposes terms."), base());
			assert.ok(shut.includes("No longer open."));
			const long = bodyOf(m("fault", "word ".repeat(60) + "Averyveryverylongwordthatneverstopsatall"), base());
			assert.ok(long.length <= 6);
			for (const l of long) { assert.ok([...l].length <= 26, l); }
			assert.ok(bodyOf(m("fault", "Line fault."), base()).includes("The session was kept."));
			assert.ok(bodyOf(m("guidance", "Guidance: e2e4"), base()).some((l) => l.includes("e2") && l.includes("e4")));
			for (const kind of Object.keys(SUBJECT)) {
				for (const l of bodyOf(m(kind, "x"), base())) { assert.ok(!/operator|card|curse|!/i.test(l), l); }
			}
		});

		test("SUBJECT has no key or value containing card", () => {
			assert.deepEqual(SUBJECT, { check: "Check", lost: "Asset lost", terms: "Terms", reversal: "Reversal", guidance: "Guidance", fault: "Line fault", answer: "Terms" });
			for (const [k, val] of Object.entries(SUBJECT)) { assert.ok(!/card/i.test(k) && !/card/i.test(val)); }
		});

		test("nothing is drawn at a negative x or y or beyond size(v), a 20-letter name keeps to the pane, a sparse v never throws", () => {
			const v = base({ who: "ABCDEFGHIJKLMNOPQRST", term: { mail: Array.from({ length: 8 }, () => m("terms", "y".repeat(200))) }, offers: { draw: "incoming" }, hover: "decline" });
			const c = fakeCtx();
			draw(c, v);
			const { w, h } = size(v);
			for (const x of c.calls) { assert.ok(x.x >= 0 && x.y >= 0 && x.x + x.w <= w && x.y + x.h <= h, JSON.stringify(x)); }
			// the right pane's text, below its header bar, ends at the pane's right edge (100 + 155)
			assert.ok(!c.calls.some((x) => x.y > 16 && x.x > 95 && x.x + x.w > 256));
			const sparse = { T };
			assert.doesNotThrow(() => { draw(fakeCtx(), sparse); buttons(sparse); speak(sparse); press("accept", spy().h, sparse); press("req:hint", {}, sparse); });
			assert.equal(speak(sparse), "No mail.");
		});

		test("From names the other side for game mail and MERIDIAN for the terminal's own", () => {
			assert.equal(mail.fromOf(m("terms", "x"), base({ ai: true })), "[UNIT]");
			assert.equal(mail.fromOf(m("check", "x"), base({ ai: false })), "[REMOTE]");
			assert.equal(mail.fromOf(m("fault", "x"), base()), "MERIDIAN");
			assert.equal(mail.fromOf(m("guidance", "x"), base()), "MERIDIAN");
		});
	});

	test("only the newest terms mail can be answered, and decline on terms calls declineDraw", () => {
		const mail = require("../../src/js/gameplay/three/monitor/screens/mail.js");
		const list = [{ kind: "terms", at: "14:01", text: "old", read: true }, { kind: "terms", at: "14:05", text: "new", read: false }];
		const v = (selected) => ({ T: {}, ai: true, who: "GUEST", term: { mail: list }, ui: { selected }, actions: [], offers: { draw: "incoming", takeback: null }, now: 0 });
		const ids = (x) => mail.buttons(x).map((b) => b.id);
		assert.ok(!ids(v(0)).includes("accept"));
		assert.ok(ids(v(1)).includes("accept"));
		const calls = [];
		mail.press("decline", { declineDraw: () => calls.push("declineDraw"), declineTakeback: () => calls.push("declineTakeback") }, v(1));
		assert.deepEqual(calls, ["declineDraw"]);
		assert.doesNotThrow(() => mail.speak({ T: {}, term: { mail: [null, list[1]] } }));
	});
});
