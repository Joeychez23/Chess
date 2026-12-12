/*
 *  boot.js  --  chess frontend
 *	The Meridian Terminal's Boot
 *	The boot lines typed out each time the terminal starts (every page load), & the fault text & the maker's screen shown before them after a
 *	dropped link: when each gives way to the next, & how each draws
 *	Everything draws on a 2D context handed in, so no DOM & no three.js here: the tests load it in Node (client/test/monitor/terminal-console.test.js)
 *
 */

import { W, H, LINE, px, drawText, box, crossBox } from "./kit.js";
import { fitText, textWidth } from "../pixelFont.js";
import { plies, whoOf } from "./events.js";
import { t } from "../../../i18n/index.js";

const FAULT_MS = 5000, SPLASH_MS = 3000, LINE_MS = 400, CHAR_MS = 45; // HOW LONG EACH PART HOLDS, ONE BOOT LINE & ONE TYPED LETTER OF THE FAULT
const BOOT_WIN = { x: 93, y: 38, w: 252, h: 172 }; // THE FRAME THE BOOT LINES TYPE INTO, BEFORE THE DESKTOP COMES UP
const BOOT_X = BOOT_WIN.x + 7, BOOT_Y = BOOT_WIN.y + 19, BOOT_W = BOOT_WIN.w - 10, NAME_MAX = 12; // THE BOOT LINES' PLACE INSIDE THE FRAME & THE LONGEST NAME THAT LEAVES THE CLEARANCE WHOLE
const FAULT = [[t("A fault has occurred."), 113, 44, 500], [t("The session will resume shortly."), 113, 56, 2500]]; // TEXT, x, y, WHEN IT STARTS TYPING (ms)

// How long a phase runs once begun: the fault FAULT_MS (and on for as long as the link is down), the maker's screen SPLASH_MS, the boot
// LINE_MS for each of its `lines`. nextPhase and createPhases' endOf both read it
const lasts = (phase, lines) => (phase === "fault" ? FAULT_MS : phase === "splash" ? SPLASH_MS : lines * LINE_MS);

// The phase after `phase`, `elapsed` ms after it began: fault, splash, boot (`lines` of them, LINE_MS each), then none; the fault holds for
// as long as the link is down
// A bad number never holds a phase: a bad elapsed waits out the fault (0 ms) but ends the maker's screen
function nextPhase(phase, elapsed, opts) {
	const { offline = false, lines = 0 } = opts || {};
	const n = Number.isFinite(lines) && lines > 0 ? lines : 0; // NO LINES: NO BOOT
	if (phase === "fault") { return !offline && typeof elapsed === "number" && elapsed >= lasts(phase) ? "splash" : "fault"; }
	if (phase === "splash") { return typeof elapsed === "number" && elapsed < lasts(phase) ? "splash" : n ? "boot" : null; } // NaN AND NON-NUMBERS COUNT AS OVER
	if (phase === "boot") { return typeof elapsed === "number" && elapsed < lasts(phase, n) ? "boot" : null; }
	return null;
}

/**
 * @description The phases' clock: which one shows & since when, each starting where the last ended (nextPhase says when that is)
 * @param  {[object]} opts [{ now() ms, on (start in the maker's screen, from the first data), lines() the boot's line count, read live }]
 * @return {[object]} { phase, start(), fault(), online(), advance(offline), elapsed() }
 */
function createPhases({ now, on, lines }) {
	let phase = on ? "splash" : null;
	let at = null; // WHEN THE PHASE BEGAN; null UNTIL THE FIRST DATA
	let onlineAt = -Infinity; // WHEN THE LINK LAST CAME BACK: A FAULT ENDS NO SOONER
	// When a phase ends, from its start: as long as it lasts, and a fault no sooner than the link came back
	const endOf = (p, from) => (p === "fault" ? Math.max(from + lasts(p), onlineAt) : from + lasts(p, p === "boot" ? lines() : 0)); // lines() READ ONLY FOR THE BOOT, AS BEFORE
	return {
		get phase() { return phase; },
		/** The first data: the start's clock runs from here */
		start() { if (phase) { at = now(); } },
		/** The link dropped: the fault starts again from zero */
		fault() { phase = "fault"; at = now(); },
		/** The link came back */
		online() { onlineAt = now(); },
		/** Runs the phases on to now: fault, splash, the boot lines, then none */
		advance(offline) {
			while (phase && at !== null) {
				const next = nextPhase(phase, now() - at, { offline, lines: lines() });
				if (next === phase) { return; }
				at = endOf(phase, at);
				phase = next;
			}
		},
		/** ms into the phase, 0 with none */
		elapsed() { return phase && at !== null ? now() - at : 0; },
	};
}

// The lines the terminal types as it starts
function bootLines(d) {
	const data = d || {};
	const who = [...String(whoOf(data))];
	const name = who.length > NAME_MAX ? who.slice(0, NAME_MAX - 1).join("") + "." : who.join(""); // CUT THE NAME, NEVER THE CLEARANCE
	const lines = [t("Connecting to terminal 03."), ". .", t("Connection established."), t("Validating user."), data.signedIn ? t("User: {name} [clearance: standard]", { name }) : t("User: {name} [clearance: none]", { name }), t("Session opened."), t("All activity is recorded."), t("Type help for commands.")];
	const moves = plies(data).length;
	if (moves) { lines.push(t("Session restored at move {n}.", { n: Math.floor(moves / 2) + 1 })); }
	return lines;
}

// The boot's rows as they stand: one more line every LINE_MS, the newest typed across its own LINE_MS (whole when the next one starts)
function bootRows(lines, elapsed, reduce) {
	const all = Array.isArray(lines) ? lines : [];
	const ms = typeof elapsed === "number" && elapsed > 0 ? elapsed : 0;
	const n = reduce ? all.length : Math.min(all.length, Math.floor(ms / LINE_MS) + 1);
	return all.slice(0, n).map(function (line, i) {
		const chars = [...fitText(String(line), BOOT_W)];
		const part = !reduce && i === n - 1 ? chars.slice(0, Math.ceil(chars.length * Math.min(1, (ms - i * LINE_MS) / LINE_MS))) : chars;
		return { text: part.join(""), x: BOOT_X, y: BOOT_Y + i * LINE };
	});
}

/**
 * @description Where a window's close box is
 * @param  {[object]} rect [{ x, y, w, h }, the window]
 * @return {[object]} box [{ x, y, w, h }, in grid pixels]
 */
function closeBox(rect) {
	return { x: rect.x + rect.w - 13, y: rect.y + 2, w: 10, h: 10 };
}

/**
 * @description A window: a T.faint shadow 3 px down & right, a T.bg body, a T.ink frame & a T.dim inner frame, a lined title bar with the
 * title in a gap, a shrink box & a close box (closeBox(rect)) with its cross. Only the boot's frame is drawn this way; the desktop's windows are kit.js chrome()
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[object]} rect [{ x, y, w, h }, in grid pixels]
 * @param  {[string]} title
 */
function win(ctx, T, rect, title) {
	const { x, y, w, h } = rect;
	px(ctx, x + 3, y + 3, w, h, T.faint);
	px(ctx, x, y, w, h, T.bg);
	box(ctx, x, y, w, h, T.ink);
	box(ctx, x + 2, y + 14, w - 4, h - 16, T.dim);
	for (let r = 3; r < 12; r += 2) { px(ctx, x + 3, y + r, w - 29, 1, T.ink); }
	const name = fitText(title, w - 44), tw = textWidth(name);
	px(ctx, x + Math.round((w - 26 - tw) / 2) - 2, y + 2, tw + 8, 10, T.bg);
	drawText(ctx, name, x + (w - 26) / 2 + 2, y + 3, T.ink, 0);
	box(ctx, x + w - 24, y + 2, 10, 10, T.ink);
	px(ctx, x + w - 22, y + 9, 6, 1, T.ink);
	crossBox(ctx, closeBox(rect), T.ink);
}

// The boot: its frame, then the lines in the dim colour
function drawBoot(ctx, T, lines, elapsed, reduce) {
	win(ctx, T, BOOT_WIN, "MERIDIAN");
	for (const { text, x, y } of bootRows(lines, elapsed, reduce)) { drawText(ctx, text, x, y, T.dim); }
}

// What of `text` has been typed `elapsed` ms after it started, in whole characters
function typed(text, elapsed) {
	return [...text].slice(0, Math.max(0, Math.floor(elapsed / CHAR_MS))).join("");
}

// The fault's two rows as they stand: [{ text, x, y }]
function faultRows(elapsed, reduce) {
	return FAULT.map(([text, x, y, at]) => ({ text: reduce ? text : typed(text, elapsed - at), x, y }));
}

// The fault screen: the whole grid in the background, the two lines typed out in ink
function drawFault(ctx, T, elapsed, reduce) {
	px(ctx, 0, 0, W, H, T.bg);
	for (const { text, x, y } of faultRows(elapsed, reduce)) { drawText(ctx, text, x, y, T.ink); }
}

// The maker's screen: a splash block, MERIDIAN & its version in the background colour
function drawSplash(ctx, T) {
	px(ctx, 0, 0, W, H, T.bg);
	px(ctx, 16, 4, W - 32, 228, T.splash);
	drawText(ctx, "MERIDIAN", 213, 102, T.bg, 0, 3);
	drawText(ctx, t("VERSION 4.02"), 287, 132, T.bg, 1);
}

export { FAULT_MS, SPLASH_MS, LINE_MS, CHAR_MS, nextPhase, createPhases, bootLines, bootRows, win, closeBox, drawBoot, typed, faultRows, drawFault, drawSplash };
