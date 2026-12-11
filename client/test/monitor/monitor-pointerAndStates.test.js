/*
 *  monitor-pointerAndStates.test.js  --  chess frontend tests
 *	The Meridian terminal's state machine (client/src/js/gameplay/three/monitor/monitor.js): the pointer, the zoom states & the screen reader, the handlers & robustness.
 *	Run with npm run test:client
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { SPLASH_MS } = require("../../src/js/gameplay/three/monitor/boot.js");
const { tabButtons } = require("../../src/js/gameplay/three/monitor/controls.js");
const { themeFor } = require("../../src/js/gameplay/three/monitor/themes.js");
const { defaults: defaultWins, raise } = require("../../src/js/gameplay/three/monitor/windows.js");
const { T0, OUTSIDE, HINT, base, make, kept, zoomed, type, texts, centre, button, press, win, frontId, ids, valid } = require("../helpers/monitorHarness.js");

/* ---------------------------------------------------------------- */
// Pointer
/* ---------------------------------------------------------------- */

test("on the desk a press returns zoom & the view has no pointer", () => {
	const m = make({ term: kept() });
	m.update(base());
	m.pointer("move", 100, 100);
	assert.equal(m.pointer("press", 100, 100), "zoom");
	assert.equal(m.view().pointer, null);
	assert.equal(m.view().hover, null);
	m.pointer("down", 153, 44);
	m.pointer("drag", 0, 0);
	assert.deepEqual(m.view().wins.find((w) => w.id === "session").p.frame.x, 93);
	assert.equal(make().pointer("press", 1, 1), null); // NO DATA YET
});

test("zoomed, a move stores the point & the hovered id, redrawing only on a change; out clears both", () => {
	const m = zoomed();
	const tab = button(m, "tab:log");
	const [x, y] = centre(tab);
	const n = m.shown();
	m.pointer("move", x, y);
	assert.deepEqual(m.view().pointer, { x, y });
	assert.equal(m.view().hover, "tab:log");
	assert.equal(m.shown(), n + 1);
	m.pointer("move", x, y);
	assert.equal(m.shown(), n + 1);
	m.pointer("move", ...centre(button(m, "win:close")));
	assert.equal(m.view().hover, "win:close");
	m.pointer("move", 150, 120);
	assert.equal(m.view().hover, "console");
	assert.equal(win(m, "session").v.hover, "console");
	m.pointer("move", 25, 165); // MAIL'S REQ:HINT, BEHIND
	assert.equal(m.view().hover, null);
	m.pointer("out");
	assert.equal(m.view().pointer, null);
	assert.equal(m.view().hover, null);
	m.pointer("move", x, y);
	m.leave();
	assert.equal(m.view().pointer, null);
	assert.equal(m.view().hover, null);
});

test("a press on a button moves the focus to it; a press in the console types", () => {
	const m = zoomed();
	press(m, "tab:systems");
	assert.equal(frontId(m), "systems");
	press(m, "sound");
	assert.equal(m.view().focus, "sound");
	assert.equal(m.calls.filter((c) => c[0] === "sound").length, 1);
	m.handlers.screen("session");
	m.key("ArrowUp");
	m.pointer("press", 150, 120);
	assert.equal(m.view().focus, "console");
	valid(m);
});

test("during a phase presses, drags & the wheel do nothing & the view has no buttons", () => {
	const m = zoomed();
	m.update(base({ offline: true }));
	assert.deepEqual(m.view().buttons, []);
	assert.equal(m.pointer("press", ...centre(tabButtons()[1])), null);
	assert.deepEqual(ids(m), ["mail", "session"]);
	m.pointer("down", 153, 44);
	m.pointer("drag", 0, 0);
	m.pointer("up", 0, 0);
	assert.equal(win(m, "session").p.frame.x, 93);
	assert.equal(m.key("1"), false);
	valid(m);
});

/* ---------------------------------------------------------------- */
// States, arriving & the screen reader
/* ---------------------------------------------------------------- */

test("arriving puts the focus on the console when Session is in front, else the front window's tab, & announces the window", () => {
	const m = zoomed();
	assert.equal(m.view().focus, "console");
	assert.ok(m.said.includes(`Session window. ${HINT[0]}`));
	const l = zoomed({ term: { wins: raise(raise(defaultWins(), "log"), "log").map((w) => (w.id === "log" ? { ...w, open: true } : w)) } });
	assert.equal(frontId(l), "log");
	assert.equal(l.view().focus, "tab:log");
	assert.ok(l.said[l.said.length - 1].startsWith("Log window. "));
	const c = zoomed({ term: { wins: defaultWins().map((w) => ({ ...w, open: false })) } });
	assert.deepEqual(c.view().wins, []);
	assert.equal(c.view().focus, "tab:session");
	valid(c);
});

test("nothing is announced on the desk", () => {
	const m = make({ term: kept() });
	m.update(base());
	m.update(base({ moves: [{ number: 1, white: "e4", black: "" }] }));
	m.handlers.screen("log");
	assert.deepEqual(m.said, []);
});

test("enter, arrived, leave & left walk idle, zooming, zoomed, leaving, idle; Escape leaves while zooming", () => {
	const m = make({ term: kept() });
	m.enter();
	assert.equal(m.state, "idle"); // NO DATA YET
	m.update(base());
	m.enter();
	assert.equal(m.state, "zooming");
	assert.equal(m.key("a"), false);
	assert.equal(m.key("Escape"), true);
	assert.equal(m.state, "leaving");
	m.left();
	assert.equal(m.state, "idle");
	m.enter(); m.arrived();
	assert.equal(m.view().zoomed, true);
	m.reset();
	assert.equal(m.state, "idle");
	assert.equal(m.view().focus, null);
});

test("under reduce, enter goes straight to zoomed & leave straight to idle", () => {
	const m = make({ term: kept(), reduce: true });
	m.update(base());
	m.enter();
	assert.equal(m.state, "zoomed");
	m.leave();
	assert.equal(m.state, "idle");
});

test("leaving & coming back keeps the windows as they were", () => {
	const m = zoomed();
	m.handlers.screen("diag");
	m.leave(); m.left();
	m.enter(); m.arrived();
	assert.equal(frontId(m), "diag");
	assert.equal(m.view().focus, "win:close");
	valid(m);
});

test("deskFocus shows on the desk only, & redraws only on a change", () => {
	const m = make({ term: kept() });
	m.update(base());
	const n = m.shown();
	m.deskFocus(true);
	m.deskFocus(true);
	assert.equal(m.shown(), n + 1);
	assert.equal(m.view().deskFocus, true);
	m.enter();
	assert.equal(m.view().deskFocus, false);
});

/* ---------------------------------------------------------------- */
// Handlers & robustness
/* ---------------------------------------------------------------- */

test("the game's handlers pass through, a missing one is a no-op, & every handler redraws", () => {
	const m = zoomed({ handlers: ["hint"] });
	let n = m.shown();
	m.handlers.hint();
	assert.deepEqual(m.calls, [["hint"]]);
	assert.ok(m.shown() > n);
	n = m.shown();
	for (const name of OUTSIDE) { m.handlers[name]("x"); }
	assert.ok(m.shown() >= n + OUTSIDE.length);
	const full = zoomed();
	assert.deepEqual(full.handlers.move("e4"), { san: "e4" });
	full.handlers.clear();
	assert.deepEqual(full.view().v.term.lines, [HINT]);
	full.handlers.exit();
	assert.equal(full.state, "leaving");
});

test("the view before any data still has the screen data, the windows & the tabs", () => {
	const m = make();
	const view = m.view();
	assert.equal(view.phase, null);
	assert.deepEqual(view.wins.map((w) => w.id), ["mail", "session"]);
	assert.deepEqual(view.tabs.map((t) => t.id), tabButtons().map((b) => b.id));
	for (const k of ["T", "term", "ui", "input", "focus", "hover", "zoomed", "reduce", "now", "box"]) { assert.ok(k in view.v, k); }
	assert.equal(view.v.now, T0);
	assert.deepEqual(view.v.T, themeFor("slateamber"));
});

test("nothing throws on sparse data, keys, drags & presses before data, or storage that fails", () => {
	const fail = () => { throw new Error("blocked"); };
	const m = make({ deps: { loadTerm: fail, saveTerm: fail, loadPrefs: fail, savePrefs: fail } });
	m.key("a");
	m.pointer("press", 10, 10);
	m.pointer("move", 10, 10);
	m.pointer("down", 10, 10);
	m.pointer("drag", 20, 20);
	m.pointer("up", 20, 20);
	m.pointer("wheel", 10, 10);
	m.update({});
	m.update({ moves: [{ number: 1, white: "e4" }] });
	m.enter(); m.arrived();
	m.clock.t += 60000;
	m.view();
	type(m, "status"); m.key("Enter");
	m.handlers.prefs({ theme: "paper" });
	for (const id of ["systems", "mail", "log", "diag", "theme", "session"]) { m.handlers.screen(id); m.view(); }
	m.pointer("wheel", 100, 100, {});
	m.pointer("down", 100, 25);
	m.pointer("drag", 120, 40);
	m.pointer("up", 120, 40);
	m.key("PageDown");
	valid(m);
});

test("the maker's screen, then the boot lines, play on every start, from the first data, then the desktop comes up; nothing is added to the console", () => {
	const first = make({ boot: true });
	assert.equal(first.view().phase, "splash");
	assert.equal(first.view().elapsed, 0); // THE CLOCK WAITS FOR THE FIRST DATA
	first.update(base());
	first.clock.t += SPLASH_MS - 1;
	assert.equal(first.view().phase, "splash");
	first.clock.t += 1;
	assert.equal(first.view().phase, "boot");
	const lines = first.view().lines;
	assert.ok(lines.length >= 8 && lines.includes("Type help for commands."));
	first.enter();
	first.arrived();
	assert.equal(first.key("h"), false); // NO TYPING DURING THE BOOT
	first.clock.t += lines.length * 400 - 1;
	assert.equal(first.view().phase, "boot");
	first.clock.t += 1;
	assert.equal(first.view().phase, null);
	assert.deepEqual(first.view().lines, []);
	const kept = first.terms[first.terms.length - 1];
	assert.ok(!kept.lines.some((l) => l[0] === "Connecting to terminal 03."));
	const again = make({ boot: true, term: kept }); // A RELOAD: IT PLAYS AGAIN
	assert.equal(again.view().phase, "splash");
});

test("no boot lines under reduced motion", () => {
	const r = make({ boot: true, reduce: true });
	assert.equal(r.view().phase, null);
});

test("the focus shows after a key & not after a pointer press, so a pressed button is not left lit", () => {
	const m = zoomed();
	m.handlers.screen("systems");
	m.key("s");
	assert.equal(m.view().keys, true);
	assert.equal(win(m, "systems").v.focus, m.view().focus);
	press(m, "sound");
	assert.equal(m.view().focus, "sound");
	assert.equal(m.view().keys, false);
	assert.equal(win(m, "systems").v.focus, null); // THE SCREEN DRAWS NO FOCUS
	m.key("s");
	assert.equal(m.view().keys, true);
	m.pointer("move", 5, 100);
	assert.equal(m.view().keys, false);
});

test("Systems opens Administrative control; its override asks once, then forfeits; closing it drops the question", () => {
	const m = zoomed();
	m.handlers.screen("systems");
	press(m, "admin");
	assert.equal(frontId(m), "admin");
	press(m, "request");
	assert.deepEqual(m.calls.map((c) => c[0]), ["takeback"]);
	press(m, "override");
	assert.deepEqual(m.calls.map((c) => c[0]), ["takeback"]);
	assert.equal(win(m, "admin").v.ui.confirm, true);
	press(m, "win:close");
	m.handlers.screen("admin");
	assert.equal(win(m, "admin").v.ui.confirm, undefined);
	press(m, "override");
	press(m, "override");
	assert.deepEqual(m.calls.map((c) => c[0]), ["takeback", "forfeit"]);
	valid(m);
});

test("terms the player sent are logged & mailed with the bot's answer", () => {
	const m = zoomed();
	m.update(base({ offers: { draw: "sent", takeback: null } }));
	const kept = m.last();
	assert.equal(kept.mail.at(-1).kind, "answer");
	assert.equal(kept.mail.at(-1).text, "Terms sent. [UNIT] declines.");
	assert.equal(kept.log.at(-1)[1], "Terms sent. [UNIT] declines.");
});

test("Control + C drops the typed line, keeps it in the console without ^C & forgets a waiting confirmation; off the console it does nothing", () => {
	const m = zoomed();
	type(m, "resign");
	m.key("Enter");
	type(m, "ye");
	assert.equal(m.key("Cancel"), true);
	assert.equal(m.view().input, "");
	assert.equal(texts(m).at(-1), "> ye");
	assert.equal(m.last().lines.at(-1)[0], "> ye"); // KEPT
	const before = texts(m);
	m.key("Cancel"); // NOTHING TYPED: NO LINE
	assert.deepEqual(texts(m), before);
	type(m, "yes");
	m.key("Enter");
	assert.deepEqual(m.calls.filter((c) => c[0] === "forfeit"), []); // THE QUESTION WAS DROPPED
	m.key("ArrowUp"); // OFF THE CONSOLE
	assert.equal(m.key("Cancel"), false);
});
