/*
 *  windows.js  --  chess frontend
 *	The Meridian Desktop's Window Geometry
 *	The ten windows' records & every rect the desktop needs from one: where it sits, its title bar & close box,
 *	the view its content shows in, its scroll bars & thumbs, its resize grip. A list of windows runs back to front
 *	Pure: no DOM, no three.js, no storage, no time; every function returns new objects. Tested in client/test/monitor/terminal-state.test.js
 *
 */

import { t } from "../../../i18n/index.js";

const IDS = ["session", "log", "mail", "systems", "diag", "theme", "admin", "puzzle", "analysis", "explorer"]; // THE LAST THREE ONLY ON THEIR PAGES (PAGE_WINDOWS)
const TABBED = ["session", "log", "mail", "systems"]; // THE ONES WITH A FOOTER TAB
const TITLES = { session: t("SESSION"), log: t("LOG"), mail: t("MAIL"), systems: t("SYSTEMS"), diag: t("DIAGNOSTICS"), theme: t("THEME"), admin: t("ADMIN CONTROL"), puzzle: t("PUZZLE"), analysis: t("ANALYSIS"), explorer: t("EXPLORER") };
const PAGE_WINDOWS = { puzzle: ["puzzle"], analysis: ["analysis", "explorer"], replay: ["explorer"] }; // A PAGE'S OWN WINDOWS; THE FIRST HAS FOOTER TAB 5
const ON_A_PAGE = new Set(Object.values(PAGE_WINDOWS).flat());
const DESK = { x: 8, y: 16, w: 410, h: 202 }; // BETWEEN THE TOP BAR & THE FOOTER, & IN FROM THE SIDES: THE BEZEL HIDES THE GRID'S OUTER 8 px
const MIN_W = 60, MIN_H = 40;
const TITLE_H = 13;
const BAR = 7; // A SCROLL BAR'S THICKNESS
const GRIP = 7;
const THUMB_MIN = 6;

const LOG_WIN = { x: 73, y: 20, w: 280, h: 194 };
const START = [ // BACK TO FRONT
	{ id: "explorer", x: 133, y: 24, w: 240, h: 170, open: false },
	{ id: "analysis", ...LOG_WIN, open: false },
	{ id: "puzzle", ...LOG_WIN, open: false },
	{ id: "admin", x: 109, y: 62, w: 208, h: 106, open: false },
	{ id: "systems", ...LOG_WIN, open: false },
	{ id: "log", ...LOG_WIN, open: false },
	{ id: "diag", x: 79, y: 70, w: 268, h: 80, open: false },
	{ id: "theme", x: 133, y: 60, w: 160, h: 100, open: false },
	{ id: "mail", ...LOG_WIN, open: true },
	{ id: "session", x: 93, y: 38, w: 252, h: 172, open: true },
];

/* ---------------------------------------------------------------- */
// Records
/* ---------------------------------------------------------------- */

/**
 * @description The start layout: all ten windows, back to front, Mail & Session open
 * @return {[Array]} [fresh { id, x, y, w, h, open, min } records]
 */
function defaults() {
	return START.map((win) => ({ ...win, min: false }));
}

const fit = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const num = (v, def) => Math.round(Number.isFinite(v) ? v : def);

/**
 * @description A window kept on the desk: at least MIN_W x MIN_H, no larger than the desk, whole numbers
 * @param  {[Object]} win [a window record; a non-finite number falls back to that id's default]
 * @return {[Object]}
 */
function clamp(win) {
	const def = START.find((s) => s.id === win.id) || DESK;
	const w = fit(num(win.w, def.w), MIN_W, DESK.w), h = fit(num(win.h, def.h), MIN_H, DESK.h);
	return { ...win, w, h, x: fit(num(win.x, def.x), DESK.x, DESK.x + DESK.w - w), y: fit(num(win.y, def.y), DESK.y, DESK.y + DESK.h - h) };
}

/**
 * @description A valid window list from anything (kept state from storage): each known id once, the first wins & keeps its place,
 * missing ids added at the back at their defaults. Never throws
 * @param  {[any]} raw
 * @return {[Array]}
 */
function clean(raw) {
	const out = [];
	for (const item of Array.isArray(raw) ? raw : []) {
		try {
			if (!item || typeof item !== "object" || !IDS.includes(item.id) || out.some((x) => x.id === item.id)) continue;
			const open = item.open === true;
			out.push(clamp({ id: item.id, x: item.x, y: item.y, w: item.w, h: item.h, open, min: false })); // NOTHING MINIMIZES ANY MORE: min STAYS IN THE RECORD, ALWAYS false
		} catch { /* A RECORD THAT THROWS IS DROPPED */ }
	}
	return [...defaults().filter((d) => !out.some((x) => x.id === d.id)), ...out];
}

/**
 * @description The inside of a window at its start size: the view parts() gives it with no bars (a screen's default box)
 * @param  {[string]} id
 * @return {[Object]} { w, h }
 */
function insideOf(id) {
	const win = START.find((s) => s.id === id);
	return { w: win.w - 2, h: win.h - TITLE_H - 1 };
}

/* ---------------------------------------------------------------- */
// Stacking
/* ---------------------------------------------------------------- */

// THE LIST WITH ONE WINDOW CHANGED, & MOVED TO THE FRONT WHEN toFront
function change(wins, id, patch, toFront) {
	const out = wins.map((x) => (x.id === id ? { ...x, ...patch } : { ...x }));
	const i = out.findIndex((x) => x.id === id);
	if (toFront && i >= 0) out.push(out.splice(i, 1)[0]);
	return out;
}

/** @description Opens a window at the front */
const open = (wins, id) => change(wins, id, { open: true }, true);
/** @description Brings a window to the front, nothing else changed */
const raise = (wins, id) => change(wins, id, {}, true);
/** @description Closes a window, order kept */
const close = (wins, id) => change(wins, id, { open: false }, false);

/** @description The windows showing (open), back to front */
const shown = (wins) => wins.filter((x) => x.open).map((x) => ({ ...x }));
/** @description The front window showing, or null */
const front = (wins) => shown(wins).pop() || null;
/** @description The topmost window showing whose frame holds the grid pixel (x, y), or null */
const at = (wins, x, y) => shown(wins).reverse().find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || null;

/* ---------------------------------------------------------------- */
// Dragging
/* ---------------------------------------------------------------- */

/**
 * @description A window dragged by its title bar, kept on the desk
 * @param  {[Object]} win
 * @param  {[number]} dx [grid pixels]
 * @param  {[number]} dy
 * @return {[Object]}
 */
function move(win, dx, dy) {
	return clamp({ ...win, x: win.x + (+dx || 0), y: win.y + (+dy || 0) });
}

/**
 * @description A window resized by its grip: x & y stay, it grows right & down, stopping at the minimum & the desk's edges
 * @param  {[Object]} win
 * @param  {[number]} dw [grid pixels]
 * @param  {[number]} dh
 * @return {[Object]}
 */
function resize(win, dw, dh) {
	const c = clamp(win);
	return clamp({ ...c, w: Math.min(c.w + (+dw || 0), DESK.x + DESK.w - c.x), h: Math.min(c.h + (+dh || 0), DESK.y + DESK.h - c.y) });
}

/* ---------------------------------------------------------------- */
// Parts & scrolling
/* ---------------------------------------------------------------- */

// A THUMB'S START & LENGTH ALONG A BAR OF len PIXELS
function thumb(len, view, content, s, max) {
	const size = Math.min(len, Math.max(THUMB_MIN, Math.round((len * view) / content)));
	return { at: max > 0 ? Math.round(((len - size) * s) / max) : 0, size };
}

/**
 * @description Every rect of a window, in grid pixels; a part that is not there is null
 * @param  {[Object]} win
 * @param  {[Object]} content [{ w, h }: the content's size; missing or bad counts as the view's own size]
 * @param  {[Object]} scroll [{ x, y }, clamped to 0 .. max in the result]
 * @return {[Object]} [{ frame, title, close, view, grip, vbar, hbar, vthumb, hthumb, max, scroll }]
 */
function parts(win, content, scroll = { x: 0, y: 0 }) {
	const { x, y, w, h } = win;
	const ix = x + 1, iy = y + TITLE_H, iw = w - 2, ih = h - TITLE_H - 1; // THE INSIDE, IN FROM THE BORDER
	const c = content && typeof content === "object" ? content : {};
	const cw = Number.isFinite(c.w) ? c.w : iw, ch = Number.isFinite(c.h) ? c.h : ih;
	let vb = ch > ih;
	const hb = cw > iw - (vb ? BAR : 0);
	vb = vb || ch > ih - (hb ? BAR : 0); // THE SECOND PASS: A HORIZONTAL BAR CAN MAKE THE VERTICAL ONE NEEDED
	const view = { x: ix, y: iy, w: iw - (vb ? BAR : 0), h: ih - (hb ? BAR : 0) };
	const max = { x: Math.max(0, Math.round(cw - view.w)), y: Math.max(0, Math.round(ch - view.h)) };
	const s = scroll && typeof scroll === "object" ? scroll : {};
	const sc = { x: fit(num(s.x, 0), 0, max.x), y: fit(num(s.y, 0), 0, max.y) };
	// A LONE BAR STOPS SHORT OF THE CORNER, WHICH IS THE GRIP'S; WITH BOTH, THE GRIP IS THE SQUARE WHERE THEY MEET
	const vbar = vb ? { x: ix + view.w, y: iy, w: BAR, h: view.h - (hb ? 0 : GRIP) } : null;
	const hbar = hb ? { x: ix, y: iy + view.h, w: view.w - (vb ? 0 : GRIP), h: BAR } : null;
	const vt = vb && thumb(vbar.h, view.h, ch, sc.y, max.y), ht = hb && thumb(hbar.w, view.w, cw, sc.x, max.x);
	return {
		frame: { x, y, w, h },
		title: { x, y, w, h: TITLE_H },
		close: { x: x + w - 13, y: y + 2, w: 10, h: 10 },
		view,
		grip: { x: x + w - 1 - GRIP, y: y + h - 1 - GRIP, w: GRIP, h: GRIP },
		vbar,
		hbar,
		vthumb: vb ? { x: vbar.x, y: vbar.y + vt.at, w: BAR, h: vt.size } : null,
		hthumb: hb ? { x: hbar.x + ht.at, y: hbar.y, w: ht.size, h: BAR } : null,
		max,
		scroll: sc,
	};
}

/** @description How far a window's content scrolls: { x, y } */
const scrollMax = (win, content) => parts(win, content).max;

/**
 * @description The scroll value that puts a thumb's leading edge at a grid pixel (the inverse of parts' thumb, to within a pixel)
 * @param  {[Object]} win
 * @param  {[Object]} content
 * @param  {[string]} axis ["x" | "y"]
 * @param  {[number]} pos [grid pixels]
 * @return {[number]} [clamped to 0 .. max; 0 with no bar]
 */
function thumbTo(win, content, axis, pos) {
	const p = parts(win, content);
	const bar = axis === "x" ? p.hbar : p.vbar, th = axis === "x" ? p.hthumb : p.vthumb;
	if (!bar) return 0;
	const len = axis === "x" ? "w" : "h";
	const travel = bar[len] - th[len];
	return travel > 0 ? fit(Math.round(((pos - bar[axis]) * p.max[axis]) / travel), 0, p.max[axis]) : 0;
}

/**
 * @description The scroll value one view length further along an axis, clamped
 * @param  {[Object]} win
 * @param  {[Object]} content
 * @param  {[Object]} scroll [{ x, y }]
 * @param  {[string]} axis ["x" | "y"]
 * @param  {[number]} dir [-1 | 1]
 * @return {[number]}
 */
function page(win, content, scroll, axis, dir) {
	const p = parts(win, content, scroll);
	const next = { ...p.scroll, [axis]: p.scroll[axis] + dir * p.view[axis === "x" ? "w" : "h"] };
	return parts(win, content, next).scroll[axis];
}

/* ---------------------------------------------------------------- */
// Pages
/* ---------------------------------------------------------------- */

// A page's own windows: Puzzle on /puzzles, Analysis & Explorer on /analysis, Explorer on a replay, none on a game (hasOwn: "toString" is no page)
function ownWindows(data) {
	const page = data && (data.replay ? "replay" : data.page); // A REPLAY'S data.page IS "game"
	return page && Object.hasOwn(PAGE_WINDOWS, page) ? PAGE_WINDOWS[page] : [];
}

/**
 * @description Whether a window is on this page: Puzzle only on /puzzles, Analysis only on /analysis, Explorer there & on a replay, every other always
 * @param  {[string]} id [a window id]
 * @param  {[object]} data [the game data; a missing data.page is a game]
 * @return {[boolean]}
 */
function available(id, data) {
	return !ON_A_PAGE.has(id) || ownWindows(data).includes(id);
}

// The page's own window, footer tab 5: Puzzle on /puzzles, Analysis on /analysis, Explorer on a replay, none on a game
const pageTab = (data) => ownWindows(data)[0] || null;

// The footer's tabs in its order, keys 1 to 5: the four screens & the page's window when there is one
const tabIds = (pageWin) => [...TABBED, ...(pageWin ? [pageWin] : [])];

export { IDS, TABBED, TITLES, DESK, MIN_W, MIN_H, TITLE_H, BAR, GRIP, defaults, insideOf, clean, clamp, open, raise, close, shown, front, at, move, resize, parts, scrollMax, thumbTo, page, available, pageTab, tabIds };
