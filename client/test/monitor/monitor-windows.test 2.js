/*
 *  monitor-windows.test.js  --  chess frontend tests
 *	The Meridian terminal's state machine (client/src/js/gameplay/three/monitor/monitor.js): the desktop's windows (open, raise, close), dragging & scrolling.
 *	Run with npm run test:client
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { nextFocus, describe } = require("../../src/js/gameplay/three/monitor/controls.js");
const { themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");
const { DESK } = require("../../src/js/gameplay/three/monitor/windows.js");
const { ALL, base, zoomed, smallMail, logTerm, type, centre, button, press, win, frontId, ids, valid, focusTo } = require("../helpers/monitorHarness.js");

/* ---------------------------------------------------------------- */
// Windows: open, raise, close
/* ---------------------------------------------------------------- */

test("the close box closes Session; 1 reopens it in front with the focus on the console, where 4 types a 4", () => {
	const m = zoomed();
	press(m, "win:close");
	assert.equal(frontId(m), "mail");
	m.key("1");
	assert.equal(frontId(m), "session");
	assert.equal(m.view().focus, "console");
	m.key("4");
	assert.equal(m.view().input, "4");
	assert.equal(frontId(m), "session");
	valid(m);
});

test("a tab press opens a closed window in front, raises one behind, closes the front one; the number keys do the same", () => {
	for (const by of ["press", "key"]) {
		const m = zoomed();
		m.key("ArrowUp"); // OFF THE CONSOLE
		const tab = (id) => (by === "press" ? press(m, `tab:${id}`) : m.key(String(["session", "log", "mail", "systems"].indexOf(id) + 1)));
		tab("log");
		assert.deepEqual(ids(m), ["mail", "session", "log"]);
		assert.equal(frontId(m), "log");
		valid(m);
		tab("mail");
		assert.deepEqual(ids(m), ["session", "log", "mail"]);
		valid(m);
		m.said.length = 0;
		tab("mail");
		assert.deepEqual(ids(m), ["session", "log"]);
		const t = m.view().tabs.find((x) => x.id === "tab:mail");
		assert.equal(t.lit, false);
		assert.equal(t.min, undefined); // NOTHING MINIMIZES
		assert.equal(m.said[0], "Mail closed.");
		assert.equal(m.last().wins.find((w) => w.id === "mail").open, false);
		assert.equal(m.view().focus, "tab:log");
		valid(m);
		tab("mail");
		assert.equal(frontId(m), "mail");
		assert.equal(m.view().tabs.find((x) => x.id === "tab:mail").lit, true);
		valid(m);
	}
});

test("a window has no minimize box; close keeps where it is & its size & resets its scroll", () => {
	const m = zoomed({ term: { wins: smallMail() } });
	m.pointer("wheel", 50, 50, { dx: 0, dy: 30 });
	assert.equal(win(m, "mail").p.scroll.y, 30);
	assert.equal(button(m, "win:min"), undefined);
	assert.equal(win(m, "mail").p.min, undefined);
	const frame = win(m, "mail").p.frame;
	press(m, "win:close");
	assert.equal(win(m, "mail"), undefined);
	m.said.length = 0;
	m.handlers.screen("mail");
	assert.deepEqual(win(m, "mail").p.frame, frame);
	assert.equal(win(m, "mail").p.scroll.y, 0);
	assert.ok(m.said[0].startsWith("Mail window. "));
	valid(m);
});

test("handlers.screen(\"diag\") twice gives one Diagnostics window in front with the focus on its close box", () => {
	const m = zoomed();
	m.handlers.screen("diag");
	m.handlers.screen("diag");
	assert.equal(ids(m).filter((id) => id === "diag").length, 1);
	assert.equal(frontId(m), "diag");
	assert.equal(m.view().focus, "win:close");
	m.handlers.screen("nope");
	assert.equal(frontId(m), "diag");
	valid(m);
});

test("a press on Systems' diag opens Diagnostics; Enter on its close box closes it back to Systems", () => {
	const m = zoomed();
	m.handlers.screen("systems");
	press(m, "diag");
	assert.equal(frontId(m), "diag");
	assert.equal(m.view().focus, "win:close");
	m.key("Enter");
	assert.equal(frontId(m), "systems");
	assert.equal(m.view().focus, "tab:systems");
	valid(m);
});

test("Systems' theme button opens Theme; a press on theme:paper saves the prefs & the next view has its colours", () => {
	const m = zoomed();
	m.handlers.screen("systems");
	press(m, "theme");
	assert.equal(frontId(m), "theme");
	assert.equal(m.view().focus, "theme:slateamber");
	press(m, "theme:paper");
	assert.deepEqual(m.prefsSaved[m.prefsSaved.length - 1], { version: 2, theme: "paper" });
	assert.equal(m.view().v.T.id, "paper");
	assert.deepEqual(m.view().v.T, themeFor("paper"));
	valid(m);
});

test("log typed in the console opens the Log window in front & says so", () => {
	const log = Array.from({ length: 20 }, (_, i) => ["14:00", `entry ${i}`, "ink"]);
	const m = zoomed({ term: { log } });
	m.said.length = 0;
	type(m, "log"); m.key("Enter");
	assert.equal(frontId(m), "log");
	assert.equal(m.view().focus, "tab:log");
	assert.ok(m.said[0].startsWith("Log window. "));
	m.key("d"); // RIGHT MOVES ALONG THE TABS
	assert.equal(m.view().focus, "tab:mail");
	valid(m);
});

test("each window keeps its own ui, & ui({ typing: true }) moves the focus to the console without storing it", () => {
	const m = zoomed();
	m.key("ArrowUp");
	m.handlers.ui({ typing: true, a: 1 });
	assert.equal(m.view().focus, "console");
	assert.deepEqual(m.view().v.ui, { a: 1 });
	m.handlers.screen("log");
	assert.deepEqual(m.view().v.ui, {});
	m.handlers.screen("session");
	assert.deepEqual(m.view().v.ui, { a: 1 });
});

test("bringing a window to the front announces its name & what it shows, & saves it", () => {
	const m = zoomed();
	m.key("ArrowUp");
	m.said.length = 0;
	m.key("3");
	assert.equal(frontId(m), "mail");
	assert.equal(m.view().focus, "req:hint"); // ITS FIRST BUTTON
	assert.deepEqual(m.said, ["Mail window. No mail."]);
	assert.equal(m.last().wins[m.last().wins.length - 1].id, "mail");
});

test("a focused Mail button that goes away moves the focus to the Mail tab", () => {
	const m = zoomed();
	m.update(base({ offers: { draw: "incoming", takeback: null } }));
	m.handlers.screen("mail");
	focusTo(m, "accept");
	m.said.length = 0;
	m.update(base({ offers: { draw: null, takeback: null } }));
	assert.ok(!m.view().buttons.some((b) => b.id === "accept"));
	assert.equal(m.view().focus, "tab:mail");
	assert.ok(m.said.includes("Mail, tab, 3 of 4, selected"));
});

test("ui({ typing: true }) keeps the focus off the console when Session is not in front", () => {
	const m = zoomed();
	press(m, "win:close");
	m.handlers.ui({ typing: true });
	assert.equal(m.view().focus, "tab:mail");
	m.key("x");
	assert.equal(m.view().input, "");
	m.handlers.screen("log");
	m.handlers.ui({ typing: true });
	assert.equal(m.view().focus, "tab:log");
	valid(m);
});

test("the front window's tab is marked selected, none when no window shows", () => {
	const m = zoomed();
	m.handlers.screen("mail");
	assert.deepEqual(m.view().tabs.filter((b) => b.selected).map((b) => b.id), ["tab:mail"]);
	press(m, "win:close");
	press(m, "win:close");
	assert.deepEqual(m.view().wins, []);
	assert.deepEqual(m.view().buttons, []);
	assert.deepEqual(m.view().tabs.filter((b) => b.selected), []);
	assert.equal(m.view().focus, "tab:session");
	for (const k of ["T", "term", "input"]) { assert.ok(k in m.view().v, k); }
	valid(m);
});

test("a press on a mail marks it read & saves once", () => {
	const m = zoomed({}, base({ offers: { draw: "incoming", takeback: null } }));
	m.update(base({ offers: { draw: null, takeback: null } }));
	m.update(base({ offers: { draw: "incoming", takeback: null } }));
	m.handlers.screen("mail");
	const n = m.terms.length;
	press(m, "msg:0");
	assert.equal(m.view().v.term.mail.filter((x) => x.read).length, 1);
	assert.equal(m.terms.length, n + 1);
});

test("a button that is not enabled is not pressed by Enter", () => {
	const m = zoomed();
	m.handlers.screen("mail");
	press(m, "req:hint");
	assert.equal(m.calls.filter((c) => c[0] === "hint").length, 1);
	assert.equal(m.view().focus, "req:hint");
	m.update(base({ actions: ALL.map((a) => (a.id === "hint" ? { ...a, enabled: false } : a)) }));
	m.key("Enter");
	assert.equal(m.calls.filter((c) => c[0] === "hint").length, 1);
});

test("W/A/S/D move the focus over the front window's buttons, its boxes & the tabs & say the button", () => {
	const m = zoomed();
	m.handlers.screen("systems");
	assert.equal(m.view().focus, "sound"); // ITS FIRST BUTTON
	m.said.length = 0;
	const all = [...m.view().buttons, ...m.view().tabs];
	m.key("w");
	const to = nextFocus(all, "sound", "up");
	assert.equal(m.view().focus, to);
	assert.deepEqual(m.said, [describe(all.find((b) => b.id === to), all)]);
	m.key("d");
	assert.equal(m.view().focus, nextFocus(all, to, "right"));
	focusTo(m, "win:close");
	m.key("Enter");
	assert.equal(win(m, "systems"), undefined);
	assert.equal(m.view().tabs.find((t) => t.id === "tab:systems").lit, false);
	valid(m);
});

/* ---------------------------------------------------------------- */
// Dragging & scrolling
/* ---------------------------------------------------------------- */

test("a title-bar drag moves the window & stops at the desk's edges, with one save at up & none during the drag", () => {
	const m = zoomed();
	const n = m.terms.length, s = m.shown();
	m.pointer("down", 153, 44);
	m.pointer("drag", -100, -56);
	assert.deepEqual(win(m, "session").p.frame, { x: 8, y: 16, w: 252, h: 172 });
	m.pointer("drag", 300, 244);
	const right = DESK.x + DESK.w - 252;
	assert.equal(right, 166);
	assert.deepEqual(win(m, "session").p.frame, { x: right, y: 46, w: 252, h: 172 });
	assert.equal(m.terms.length, n);
	assert.ok(m.shown() >= s + 2);
	m.pointer("up", 300, 244);
	assert.equal(m.terms.length, n + 1);
	assert.deepEqual(m.last().wins.find((w) => w.id === "session"), { id: "session", x: right, y: 46, w: 252, h: 172, open: true, min: false });
	m.pointer("drag", 0, 0); // NO DRAG AFTER UP
	assert.equal(win(m, "session").p.frame.x, right);
	valid(m);
});

test("a grip drag resizes down to 60 x 40 & no further; a drag from the close box starts nothing", () => {
	const m = zoomed();
	m.pointer("down", 340, 205);
	m.pointer("drag", 0, 0);
	m.pointer("up", 0, 0);
	assert.deepEqual(win(m, "session").p.frame, { x: 93, y: 38, w: 60, h: 40 });
	const n = m.terms.length;
	const c = win(m, "session").p.close;
	m.pointer("down", c.x + 2, c.y + 2);
	m.pointer("drag", 0, 100);
	m.pointer("up", 0, 100);
	assert.deepEqual(win(m, "session").p.frame, { x: 93, y: 38, w: 60, h: 40 });
	assert.equal(m.terms.length, n);
});

test("a down on a window behind brings it to the front", () => {
	const m = zoomed();
	m.pointer("down", 78, 100);
	assert.equal(frontId(m), "mail");
	valid(m);
});

test("a short Mail window shows a bar; the wheel, a thumb drag, a track press & PageDown scroll it", () => {
	const m = zoomed({ term: { wins: smallMail() } });
	const p = () => win(m, "mail").p;
	assert.ok(p().vbar && !p().hbar);
	assert.deepEqual(p().view, { x: 21, y: 33, w: 271, h: 46 });
	assert.deepEqual(win(m, "mail").content, { w: 271, h: 180 }); // AS WIDE AS ITS VIEW: IT NEVER SCROLLS SIDEWAYS
	m.pointer("wheel", 50, 50, { dx: 0, dy: 20 });
	assert.equal(p().scroll.y, 20);
	m.pointer("wheel", 50, 50, { dx: 0, dy: -500 });
	assert.equal(p().scroll.y, 0);
	m.pointer("wheel", 5, 100, { dx: 0, dy: 20 }); // NO WINDOW THERE
	assert.equal(p().scroll.y, 0);
	const n = m.terms.length;
	const t = p().vthumb;
	m.pointer("down", t.x + 3, t.y + 2);
	m.pointer("drag", t.x + 3, t.y + 12);
	m.pointer("up", t.x + 3, t.y + 12);
	assert.equal(p().vthumb.y, t.y + 10);
	assert.ok(p().scroll.y > 0);
	assert.equal(m.terms.length, n); // A SCROLL IS NOT SAVED
	m.pointer("wheel", 50, 50, { dx: 0, dy: -500 });
	m.pointer("press", p().vbar.x + 3, p().vbar.y + p().vbar.h - 2);
	assert.equal(p().scroll.y, 46);
	assert.equal(m.key("PageDown"), true);
	assert.equal(p().scroll.y, 92);
	m.key("PageUp");
	assert.equal(p().scroll.y, 46);
	valid(m);
});

test("PageDown does nothing when the front window has no vertical bar", () => {
	const m = zoomed();
	assert.equal(m.key("PageDown"), false);
	assert.equal(win(m, "session").p.scroll.y, 0);
});

test("a press inside a scrolled window presses the button drawn there; one on its bar presses none", () => {
	const m = zoomed({ term: { wins: smallMail() } });
	m.pointer("wheel", 50, 50, { dx: 0, dy: 120 });
	assert.equal(win(m, "mail").p.scroll.y, 120);
	m.pointer("press", 30, 45); // REQ:HINT AT CONTENT y 127 IS DRAWN AT GRID y 40
	assert.deepEqual(m.calls.map((c) => c[0]), ["hint"]);
	assert.equal(m.view().focus, "req:hint");
	assert.equal(m.view().keys, false); // THE POINTER'S FOCUS DOES NOT SHOW
	const vb = win(m, "mail").p.vbar;
	m.pointer("press", vb.x + 3, vb.y + 2); // THE TRACK
	assert.deepEqual(m.calls.map((c) => c[0]), ["hint"]);
	valid(m);
});

test("a content button the focus moves to is scrolled into view", () => {
	const mail = ["a", "b"].map((text) => ({ kind: "check", at: "00:01", text, read: false })); // LISTED AT THE TOP, THE REQUESTS AT THE BOTTOM
	const m = zoomed({ term: { wins: smallMail(), mail } });
	assert.equal(frontId(m), "mail");
	for (const k of ["w", "w", "w", "s", "s", "a", "w", "w"]) {
		m.key(k);
		const b = m.view().buttons.find((x) => x.id === m.view().focus);
		if (b && !b.id.startsWith("win:")) { assert.equal(b.hidden, undefined, b.id); }
		valid(m);
	}
	assert.ok(m.view().buttons.some((b) => b.hidden));
});

test("a press on a window behind raises it & presses its button", () => {
	const m = zoomed();
	m.pointer("press", 83, 165); // MAIL'S REQ:HINT, LEFT OF SESSION
	assert.equal(frontId(m), "mail");
	assert.deepEqual(m.calls.map((c) => c[0]), ["hint"]);
	assert.equal(m.view().focus, "req:hint");
	valid(m);
});

test("a press on nothing does nothing", () => {
	const m = zoomed();
	const n = m.terms.length;
	m.pointer("press", 5, 100);
	assert.equal(frontId(m), "session");
	assert.equal(m.view().focus, "console");
	assert.equal(m.terms.length, n);
	assert.deepEqual(m.calls, []);
});

test("the Log stays at the bottom as entries arrive, & stops following after a scroll up until it is back at the bottom", () => {
	const log = Array.from({ length: 30 }, (_, i) => ["14:00", `entry ${i}`, "ink"]);
	const m = zoomed({ term: { log } });
	m.handlers.screen("log");
	const p = () => win(m, "log").p;
	assert.ok(p().max.y > 0);
	assert.equal(p().scroll.y, p().max.y);
	const max0 = p().max.y;
	m.update(base({ moves: [{ number: 1, white: "e4", black: "" }] }));
	assert.ok(p().max.y > max0);
	assert.equal(p().scroll.y, p().max.y);
	m.pointer("wheel", 100, 100, { dx: 0, dy: -20 });
	const held = p().scroll.y;
	assert.equal(held, p().max.y - 20);
	m.update(base({ moves: [{ number: 1, white: "e4", black: "e5" }] }));
	assert.equal(p().scroll.y, held);
	m.pointer("wheel", 100, 100, { dx: 0, dy: 1000 });
	m.update(base({ moves: [{ number: 1, white: "e4", black: "e5" }, { number: 2, white: "d4", black: "" }] }));
	assert.equal(p().scroll.y, p().max.y);
	assert.equal(win(m, "log").v.box.w, p().view.w);
});

test("a Log at the bottom before a resize is still at the bottom after it & keeps following new entries", () => {
	const m = zoomed({ term: logTerm(60) });
	const p = () => win(m, "log").p;
	const g = () => centre(p().grip);
	m.pointer("down", ...g()); m.pointer("drag", g()[0], g()[1] - 100); m.pointer("up");
	assert.equal(p().scroll.y, p().max.y);
	m.pointer("wheel", ...centre(p().view), { dx: 0, dy: -5 });
	assert.equal(p().scroll.y, p().max.y - 5);
	m.pointer("down", ...g()); m.pointer("drag", g()[0], g()[1] + 100); m.pointer("up");
	assert.equal(p().scroll.y, p().max.y);
	for (let i = 0; i < 16; i++) {
		m.update(base({ gameId: i % 2 ? "g1" : "g2" }));
		assert.equal(p().scroll.y, p().max.y, `entry ${i}`);
	}
});

test("a Log's box is the size of its view, also with a vertical bar", () => {
	const m = zoomed({ term: logTerm(5, { x: 20, y: 20, w: 280, h: 40 }) });
	const l = win(m, "log");
	assert.ok(l.p.vbar);
	assert.deepEqual(l.v.box, { w: l.p.view.w, h: l.p.view.h });
});

test("a tap on a window's grip or title bar presses nothing in it, & the grip hovers nothing", () => {
	const m = zoomed();
	m.handlers.screen("theme");
	const g = win(m, "theme").p.grip, t = win(m, "theme").p.title;
	const saved = m.prefsSaved.length;
	m.pointer("move", g.x + 1, g.y + 1);
	assert.equal(m.view().hover, null);
	m.pointer("down", g.x + 1, g.y + 1); m.pointer("up"); m.pointer("press", g.x + 1, g.y + 1);
	m.pointer("press", t.x + 10, t.y + t.h - 1);
	assert.equal(m.prefsSaved.length, saved);
	assert.equal(m.view().v.T.id, "slateamber");
	assert.equal(frontId(m), "theme");
	valid(m);
});

test("a press near a button scrolled out of view presses nothing", () => {
	const m = zoomed({ term: { wins: smallMail() } }, base({ actions: ALL.filter((a) => a.id === "hint") }));
	m.pointer("wheel", 50, 50, { dx: 0, dy: 80 }); // THE VIEW SHOWS CONTENT y 80 .. 125; REQ:HINT STARTS AT 127
	assert.deepEqual(win(m, "mail").p.scroll, { x: 0, y: 80 });
	m.pointer("press", 30, 78); // CONTENT y 125, 2 px ABOVE IT
	assert.deepEqual(m.calls, []);
	m.pointer("wheel", 50, 50, { dx: 0, dy: 4 });
	m.pointer("press", 30, 78);
	assert.deepEqual(m.calls.map((c) => c[0]), ["hint"]);
});

test("a focused button wider than the view is scrolled to show its left end", () => {
	const m = zoomed();
	m.handlers.screen("theme");
	const g = win(m, "theme").p.grip;
	m.pointer("down", g.x + 1, g.y + 1); m.pointer("drag", 0, 0); m.pointer("up");
	const p = () => win(m, "theme").p;
	assert.deepEqual([p().frame.w, p().frame.h], [60, 40]);
	focusTo(m, "win:close");
	for (let i = 0; i < 6; i++) {
		m.key("s");
		const b = m.view().buttons.find((x) => x.id === m.view().focus);
		if (!b || !b.id.startsWith("theme:")) { continue; }
		assert.ok(b.x >= p().view.x && b.x < p().view.x + p().view.w, b.id);
	}
});

test("a drag of a window behind saves once, at up; a down & up on it with no drag saves once, at up", () => {
	const m = zoomed();
	let n = m.terms.length;
	const t = win(m, "mail").p.title;
	m.pointer("down", t.x + 5, t.y + 5);
	assert.equal(frontId(m), "mail");
	assert.equal(m.terms.length, n);
	m.pointer("drag", t.x + 15, t.y + 15);
	m.pointer("up", t.x + 15, t.y + 15);
	assert.equal(m.terms.length, n + 1);
	assert.equal(m.last().wins[m.last().wins.length - 1].id, "mail");
	assert.equal(m.last().wins.find((w) => w.id === "mail").x, t.x + 10);
	const o = zoomed();
	n = o.terms.length;
	o.pointer("down", 78, 100); // MAIL'S BODY, LEFT OF SESSION
	assert.equal(frontId(o), "mail");
	assert.equal(o.terms.length, n);
	o.pointer("up", 78, 100);
	assert.equal(o.terms.length, n + 1);
	assert.equal(o.last().wins[o.last().wins.length - 1].id, "mail");
});

test("Escape in a drag ends it where it left the window with one save, & a drag after coming back moves nothing", () => {
	const m = zoomed();
	const t = win(m, "session").p.title;
	const n = m.terms.length;
	m.pointer("down", t.x + 5, t.y + 5);
	m.pointer("drag", t.x - 25, t.y + 35);
	const at = { ...m.view().v.term.wins.find((w) => w.id === "session") };
	m.key("Escape");
	m.left();
	m.pointer("up");
	assert.deepEqual(m.view().v.term.wins.find((w) => w.id === "session"), at);
	assert.equal(m.terms.length, n + 1);
	assert.deepEqual(m.last().wins.find((w) => w.id === "session"), at);
	m.enter(); m.arrived();
	m.pointer("drag", t.x + 100, t.y + 100);
	m.pointer("up");
	assert.deepEqual(m.view().v.term.wins.find((w) => w.id === "session"), at);
	assert.equal(m.terms.length, n + 1);
});

test("up ends a drag in any state, & Backspace or Delete during a drag leave it going", () => {
	const m = zoomed();
	const t = win(m, "session").p.title;
	m.pointer("down", t.x + 5, t.y + 5);
	m.pointer("drag", t.x - 5, t.y + 5);
	m.key("Backspace"); m.key("Delete");
	m.pointer("drag", t.x - 25, t.y - 5);
	assert.deepEqual([win(m, "session").p.frame.x, win(m, "session").p.frame.y], [t.x - 30, t.y - 10]);
	m.update(base({ offline: true })); // A FAULT ENDS IT, SAVED BY THAT UPDATE
	assert.equal(m.last().wins.find((w) => w.id === "session").x, t.x - 30);
	m.pointer("drag", t.x + 50, t.y + 50);
	assert.equal(m.view().v.term.wins.find((w) => w.id === "session").x, t.x - 30);
	const i = zoomed();
	i.pointer("down", t.x + 5, t.y + 5);
	i.pointer("drag", t.x - 25, t.y + 25);
	i.reset(); // STRAIGHT TO IDLE, SAVED
	assert.equal(i.last().wins.find((w) => w.id === "session").x, t.x - 30);
	const n = i.terms.length;
	i.pointer("up");
	assert.equal(i.terms.length, n);
});

test("a drag cut short by Escape or a second down is saved", () => {
	for (const cut of [(m) => m.key("Escape"), (m, t) => m.pointer("down", t.x - 25, t.y + 35)]) {
		const m = zoomed();
		const t = win(m, "session").p.title;
		m.pointer("down", t.x + 5, t.y + 5);
		m.pointer("drag", t.x - 25, t.y + 35);
		const x = m.view().v.term.wins.find((w) => w.id === "session").x;
		cut(m, t);
		m.pointer("up");
		assert.equal(m.last().wins.find((w) => w.id === "session").x, x);
	}
});
