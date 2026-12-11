/*
 *  monitor-startAndConsole.test.js  --  chess frontend tests
 *	The Meridian terminal's state machine (client/src/js/gameplay/three/monitor/monitor.js): start, reload & the fault, the console and updates.
 *	Run with npm run test:client
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { FAULT_MS, SPLASH_MS } = require("../../src/js/gameplay/three/monitor/boot.js");
const { INPUT_MAX } = require("../../src/js/gameplay/three/monitor/commands.js");
const { themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");
const { blank } = require("../../src/js/gameplay/three/monitor/store.js");
const { HINT, base, make, kept, zoomed, type, texts, press, win, frontId, ids, valid } = require("../helpers/monitorHarness.js");

/* ---------------------------------------------------------------- */
// Start, reload & fault
/* ---------------------------------------------------------------- */

test("a fresh terminal has no boot phase & prints the help hint once, also after a reload", () => {
	const m = make();
	assert.equal(m.view().phase, null);
	m.update(base());
	assert.equal(m.view().phase, null);
	assert.deepEqual(m.view().v.term.lines[0], HINT);
	assert.equal(m.view().v.term.lines.filter((l) => l[0] === HINT[0]).length, 1);
	assert.deepEqual(m.view().lines, []); // NO BOOT LINES WHEN THE BOOT IS OFF
	const again = make({ term: m.last() });
	again.update(base());
	assert.equal(again.view().phase, null);
	assert.deepEqual(again.view().v.term.lines, m.view().v.term.lines);
	assert.equal(again.view().v.term.lines.filter((l) => l[0] === HINT[0]).length, 1);
});

test("the start layout: Mail open behind Session, Session in front, the two tabs lit", () => {
	const m = zoomed();
	assert.deepEqual(ids(m), ["mail", "session"]);
	assert.equal(frontId(m), "session");
	assert.deepEqual(m.view().tabs.filter((t) => t.lit).map((t) => t.id), ["tab:session", "tab:mail"]);
	assert.deepEqual(m.view().tabs.filter((t) => t.selected).map((t) => t.id), ["tab:session"]);
	assert.deepEqual(win(m, "session").p.frame, { x: 93, y: 38, w: 252, h: 172 });
	assert.deepEqual(win(m, "mail").p.frame, { x: 73, y: 20, w: 280, h: 194 });
	assert.equal(win(m, "session").title, "SESSION");
	assert.equal(m.view().focus, "console");
	valid(m);
});

test("the view's shape: wins with parts, content & v, the front window's buttons in grid pixels then its close box", () => {
	const m = zoomed();
	const view = m.view();
	for (const k of ["state", "zoomed", "phase", "elapsed", "tabs", "wins", "buttons", "focus", "hover", "pointer", "deskFocus", "input", "v"]) { assert.ok(k in view, k); }
	for (const k of ["screen", "diag"]) { assert.equal(k in view, false, k); }
	const s = view.wins.find((w) => w.id === "session");
	assert.deepEqual(s.content, { w: s.p.view.w, h: s.p.view.h });
	assert.deepEqual(s.v.box, { w: 250, h: 158 });
	assert.equal(s.v.focus, "console");
	assert.equal(view.wins[0].v.focus, null);
	assert.equal(view.v, s.v);
	assert.deepEqual(view.buttons.map((b) => b.id), ["console", "win:close"]);
	assert.deepEqual(view.buttons[0], { id: "console", x: 94, y: 51, w: 250, h: 158, label: "Console", enabled: true });
	assert.deepEqual(view.buttons[1], { id: "win:close", ...s.p.close, label: "Close", enabled: true });
});

test("closing Session leaves Mail in front with its tab lit & selected, & says so", () => {
	const m = zoomed();
	m.said.length = 0;
	press(m, "win:close");
	assert.deepEqual(ids(m), ["mail"]);
	assert.equal(frontId(m), "mail");
	assert.deepEqual(m.view().tabs.filter((t) => t.lit).map((t) => t.id), ["tab:mail"]);
	assert.deepEqual(m.view().tabs.filter((t) => t.selected).map((t) => t.id), ["tab:mail"]);
	assert.equal(m.view().focus, "tab:mail");
	assert.equal(m.said[0], "Session closed.");
	assert.equal(m.last().wins.find((w) => w.id === "session").open, false);
	valid(m);
});

test("the link going down while typing empties the input & lines, faults, logs it, keeps the windows & Escape leaves", () => {
	const m = zoomed();
	m.handlers.screen("log");
	const before = m.view().wins.map((w) => ({ id: w.id, frame: w.p.frame }));
	m.key("ArrowUp"); m.key("1"); // SESSION BACK IN FRONT, TYPING
	type(m, "e2e");
	const order = ids(m);
	m.update(base({ offline: true }));
	const view = m.view();
	assert.equal(view.input, "");
	assert.equal(view.phase, "fault");
	assert.deepEqual(view.buttons, []);
	assert.ok(view.v.term.log.some((e) => e[1] === "Line fault."));
	assert.deepEqual(view.v.term.lines, [HINT]);
	m.clock.t += 3600 * 1000;
	assert.equal(m.view().phase, "fault");
	m.update(base());
	assert.equal(m.view().phase, "splash");
	assert.equal(m.view().elapsed, 0);
	m.clock.t += SPLASH_MS;
	assert.equal(m.view().phase, null);
	assert.deepEqual(ids(m), order);
	assert.deepEqual(m.view().wins.map((w) => ({ id: w.id, frame: w.p.frame })).sort((a, b) => a.id.localeCompare(b.id)), before.sort((a, b) => a.id.localeCompare(b.id)));
	valid(m);
	assert.equal(m.key("Escape"), true);
	assert.equal(m.state, "leaving");
});

test("the help hint is the one line of an emptied console: after a fault & after clear", () => {
	const m = zoomed();
	type(m, "whoami"); m.key("Enter");
	m.update(base({ offline: true }));
	m.update(base());
	m.clock.t += FAULT_MS + SPLASH_MS;
	assert.equal(m.view().phase, null);
	assert.deepEqual(m.view().v.term.lines[0], HINT);
	assert.equal(m.view().v.term.lines.filter((l) => l[0] === HINT[0]).length, 1);
	type(m, "whoami"); m.key("Enter");
	m.handlers.clear();
	assert.deepEqual(m.view().v.term.lines, [HINT]);
});

test("a short drop runs the fault for its full time, then the splash, each clock starting where the last ended", () => {
	const m = zoomed();
	m.update(base({ offline: true }));
	m.clock.t += 1000;
	m.update(base());
	assert.equal(m.view().phase, "fault");
	m.clock.t += FAULT_MS - 1000 + 5;
	assert.equal(m.view().phase, "splash");
	assert.equal(m.view().elapsed, 5);
	m.clock.t += SPLASH_MS;
	assert.equal(m.view().phase, null);
});

test("offline on the first data starts in the fault, & logs & mails the line fault with its time", () => {
	const m = make({ term: kept() });
	m.update(base({ offline: true }));
	assert.equal(m.view().phase, "fault");
	const term = m.view().v.term;
	assert.deepEqual(term.log, [["14:05", "Line fault.", "hot"]]);
	assert.deepEqual(term.mail, [{ kind: "fault", at: "14:05", text: "Line fault.", read: false }]);
	assert.deepEqual(term.lines, [HINT]);
	assert.equal(m.last().log.length, 1);
});

test("a drop during the splash starts the fault again from zero", () => {
	const m = zoomed();
	m.update(base({ offline: true }));
	m.clock.t += FAULT_MS;
	m.update(base());
	assert.equal(m.view().phase, "splash");
	m.clock.t += 10;
	m.update(base({ offline: true }));
	assert.equal(m.view().phase, "fault");
	assert.equal(m.view().elapsed, 0);
	m.clock.t += FAULT_MS;
	m.update(base());
	m.clock.t += SPLASH_MS;
	assert.equal(m.view().phase, null);
	assert.equal(m.key("Escape"), true);
});

test("saves: none for a pointer move, a typed letter or an unchanged update; one for a command & one for several events", () => {
	const m = zoomed();
	let n = m.terms.length;
	m.pointer("move", 100, 100);
	type(m, "whoam");
	m.update(base());
	assert.equal(m.terms.length, n);
	type(m, "i"); m.key("Enter");
	assert.equal(m.terms.length, n + 1);
	n = m.terms.length;
	m.update(base({ moves: [{ number: 1, white: "e4", black: "e5" }], offers: { draw: "incoming", takeback: null }, check: true }));
	assert.ok(m.view().v.term.log.length >= 3);
	assert.equal(m.terms.length, n + 1);
});

test("a corrupt kept state or settings from the loader give a blank terminal", () => {
	for (const bad of [null, {}, { version: 1 }, 7]) {
		const m = make({ deps: { loadTerm: () => bad, loadPrefs: () => bad } });
		assert.deepEqual(m.view().v.term, blank());
		assert.equal(m.view().v.T.id, themeFor().id);
	}
});

test("a command confirmation is dropped by a fault", () => {
	const m = zoomed();
	type(m, "resign"); m.key("Enter");
	m.update(base({ offline: true }));
	m.update(base());
	m.clock.t += 60000;
	m.view();
	type(m, "resign"); m.key("Enter");
	assert.equal(m.calls.filter((c) => c[0] === "forfeit").length, 0);
});

test("a monitor made from the saved state has the same windows, sizes & order", () => {
	const m = zoomed();
	m.pointer("down", 153, 44);
	m.pointer("drag", 143, 50);
	m.pointer("up", 143, 50);
	m.pointer("down", 330, 211); // THE GRIP OF THE MOVED WINDOW
	m.pointer("drag", 320, 201);
	m.pointer("up", 320, 201);
	press(m, "tab:log");
	press(m, "tab:mail");
	press(m, "tab:mail"); // MAIL CLOSED
	const again = make({ term: m.last() });
	again.update(base());
	again.enter(); again.arrived();
	assert.deepEqual(again.view().wins.map((w) => [w.id, w.p.frame]), m.view().wins.map((w) => [w.id, w.p.frame]));
	assert.deepEqual(again.view().tabs.map((t) => [t.id, t.lit]), m.view().tabs.map((t) => [t.id, t.lit]));
	assert.deepEqual(win(again, "session").p.frame, { x: 83, y: 44, w: 242, h: 162 });
	valid(again);
});

/* ---------------------------------------------------------------- */
// Console
/* ---------------------------------------------------------------- */

test("typing board then Enter prints the echo & 9 lines; a held Enter runs nothing", () => {
	const m = zoomed();
	const before = m.view().v.term.lines.length;
	type(m, "board");
	assert.equal(m.key("Enter"), true);
	const lines = m.view().v.term.lines;
	assert.deepEqual(lines[before], ["> board", "dim"]);
	assert.equal(lines.length - before, 10);
	assert.equal(m.view().input, "");
	assert.ok(m.last().lines.some((l) => l[0] === "> board"));
	type(m, "board");
	m.key("Enter", true);
	assert.equal(m.view().v.term.lines.length - before, 10);
	assert.equal(m.view().input, "board");
});

test("Enter on an empty input prints nothing", () => {
	const m = zoomed();
	const before = m.view().v.term.lines.length;
	m.key("Enter");
	assert.equal(m.view().v.term.lines.length, before);
});

test("digits typed in the console are typed, not taken as tabs", () => {
	const m = zoomed();
	type(m, "1234");
	assert.equal(m.view().input, "1234");
	assert.equal(frontId(m), "session");
	valid(m);
});

test("a letter past INPUT_MAX is not added & a letter the font lacks is refused", () => {
	const m = zoomed();
	type(m, "a".repeat(INPUT_MAX + 1));
	assert.equal(m.view().input.length, INPUT_MAX);
	m.key("Backspace");
	assert.equal(m.view().input.length, INPUT_MAX - 1);
	assert.equal(m.key("ë"), false);
	assert.equal(m.view().input.length, INPUT_MAX - 1);
});

test("a command's reply is announced as one line, & nothing for an empty reply", () => {
	const m = zoomed();
	m.said.length = 0;
	type(m, "whoami"); m.key("Enter");
	assert.deepEqual(m.said, ["GUEST [clearance: none]"]);
	type(m, "clear"); m.key("Enter");
	assert.deepEqual(m.said, ["GUEST [clearance: none]"]);
	assert.deepEqual(m.view().v.term.lines, [HINT]);
});

test("flip saves the flipped board in the kept state", () => {
	const m = zoomed();
	type(m, "flip"); m.key("Enter");
	assert.equal(m.last().flipped, true);
	const again = make({ term: m.last() });
	again.update(base());
	again.enter(); again.arrived();
	type(again, "flip"); again.key("Enter");
	assert.equal(again.last().flipped, false);
});

test("the up arrow leaves the console for Session's tab", () => {
	const m = zoomed();
	m.said.length = 0;
	assert.equal(m.key("ArrowUp"), true);
	assert.equal(m.view().focus, "tab:session");
	assert.equal(m.said[0], "Session, tab, 1 of 4, selected");
	m.key("w");
	assert.equal(m.view().input, ""); // NOT TYPING NOW
	valid(m);
});

/* ---------------------------------------------------------------- */
// Updates
/* ---------------------------------------------------------------- */

test("a new ply prints a line stamped HH:MM, logs it & is announced while zoomed", () => {
	const m = zoomed();
	m.said.length = 0;
	m.update(base({ moves: [{ number: 1, white: "e4", black: "" }] }));
	const v = m.view().v;
	assert.deepEqual(v.term.lines[v.term.lines.length - 1], ["14:05 [GUEST] e4", "ink"]);
	assert.deepEqual(v.term.log[v.term.log.length - 1], ["14:05", "[GUEST] e4", "ink"]);
	assert.deepEqual(m.said, ["[GUEST] e4"]);
	assert.equal(m.last().log.length, v.term.log.length);
});

test("the first data with a new game id logs & prints a new session & stores the id; the same id logs nothing", () => {
	const m = make({ term: kept({ gameId: "old" }) });
	m.update(base());
	assert.deepEqual(m.view().v.term.log, [["14:05", "New session opened.", "ink"]]);
	assert.deepEqual(texts(m), [HINT[0], "14:05 New session opened."]);
	assert.equal(m.last().gameId, "g1");
	const same = make({ term: kept() });
	same.update(base());
	assert.deepEqual(same.view().v.term.log, []);
});

test("a game id change between snapshots stores the id & drops a command confirmation", () => {
	const m = zoomed();
	type(m, "draw"); m.key("Enter");
	m.update(base({ gameId: "g2" }));
	assert.equal(m.last().gameId, "g2");
	type(m, "draw"); m.key("Enter");
	assert.equal(m.calls.filter((c) => c[0] === "draw").length, 0);
});

test("an event with a mail kind adds an unread mail, & read(i) marks it read", () => {
	const m = zoomed();
	m.update(base({ offers: { draw: "incoming", takeback: null } }));
	const mail = m.view().v.term.mail;
	assert.deepEqual(mail, [{ kind: "terms", at: "14:05", text: "[UNIT] proposes terms.", read: false }]);
	m.handlers.read(0);
	assert.equal(m.last().mail[0].read, true);
	m.handlers.read(5); // NO SUCH MAIL
});

test("movedAt is set at the first data & again when the plies change; startedAt is when the monitor was made", () => {
	const m = make({ term: kept() });
	const made = m.clock.t;
	assert.equal(m.view().v.startedAt, made);
	m.clock.t += 1000;
	m.update(base());
	assert.equal(m.view().v.movedAt, made + 1000);
	m.clock.t += 1000;
	m.update(base({ sound: false }));
	assert.equal(m.view().v.movedAt, made + 1000);
	m.update(base({ moves: [{ number: 1, white: "e4", black: "" }] }));
	assert.equal(m.view().v.movedAt, made + 2000);
});

test("update never changes the data it is given", () => {
	const m = zoomed();
	const d = base({ offline: true });
	const copy = JSON.parse(JSON.stringify(d));
	m.update(d);
	assert.deepEqual(d, copy);
});
