/*
 *  kit.js  --  chess frontend
 *	The Meridian Terminal's Drawing Kit
 *	What every screen shares: the 426 x 240 grid, its layout, pixel text, the wall, the top bar, the footer tabs, windows (the desktop's
 *	chrome drawn from windows.js parts), buttons,
 *	meters, lamps & the pointer. Every part takes the theme T it draws in; nothing reads a global theme
 *	Everything draws on a 2D context handed in, so no DOM & no three.js here: the tests load it in Node (client/test/monitor/terminal-kit.test.js)
 *
 */

import { HEIGHT as FONT_HEIGHT, textWidth, textCells, fitText } from "../pixelFont.js";
import { t } from "../../../i18n/index.js";

const W = 426, H = 240; // THE SCREEN'S GRID
const LINE = 9; // THE LINE PITCH
const BAR = { x: 16, y: 4, w: 394, h: 11 }; // THE TOP BAR
const FOOT = { x: 16, y: 219, tabW: 55, pitch: 56, h: 12, brand: { x: 350, y: 219, w: 60, h: 12 } }; // TAB i SITS AT x + i * pitch; THE MAKER'S BLOCK AT THE RIGHT
const POINTER = ["XX........", "XoXXX.....", ".XoooXXX..", ".XooooooXX", ".XooooXXX.", "..XooX....", "..XoX.....", "..XoX.....", "...XX.....", "...X......"]; // A DART: X THE THIN WHITE EDGE, o THE BLACK FILL

/* ---------------------------------------------------------------- */
// Pixels & text
/* ---------------------------------------------------------------- */

/**
 * @description A filled rectangle on whole pixels
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[number]} x [grid pixels, rounded]
 * @param  {[number]} y
 * @param  {[number]} w
 * @param  {[number]} h
 * @param  {[string]} color
 */
function px(ctx, x, y, w, h, color) {
	ctx.fillStyle = color;
	ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/**
 * @description A line of pixel text, on whole pixels for every align & size
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[string]} text
 * @param  {[number]} x [grid pixels]
 * @param  {[number]} y [the text's top]
 * @param  {[string]} color
 * @param  {[number]} align [-1 from x rightward, 0 centred on x, 1 ending at x]
 * @param  {[number]} size [a whole number; the font's pixels stay one grid pixel, the extra ones smooth the steps]
 */
function drawText(ctx, text, x, y, color, align = -1, size = 1) {
	const width = textWidth(text) * size;
	const ox = Math.round(align < 0 ? x : align > 0 ? x - width : x - width / 2), oy = Math.round(y);
	ctx.fillStyle = color;
	for (const [cx, cy] of textCells(text, size)) { ctx.fillRect(ox + cx, oy + cy, 1, 1); }
}

/**
 * @description A one pixel frame inside a rectangle
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[number]} x
 * @param  {[number]} y
 * @param  {[number]} w
 * @param  {[number]} h
 * @param  {[string]} color
 */
function box(ctx, x, y, w, h, color) {
	px(ctx, x, y, w, 1, color);
	px(ctx, x, y + h - 1, w, 1, color);
	px(ctx, x, y + 1, 1, h - 2, color);
	px(ctx, x + w - 1, y + 1, 1, h - 2, color);
}

/* ---------------------------------------------------------------- */
// The frame: wall, top bar & footer
/* ---------------------------------------------------------------- */

/**
 * @description The wall behind the windows: the background, a faint dot grid & a few big faint arcs
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T [the theme]
 */
function wall(ctx, T) {
	px(ctx, 0, 0, W, H, T.bg);
	for (let y = 12; y < H; y += 16) { for (let x = 8; x < W; x += 16) { px(ctx, x, y, 1, 1, T.faint); } }
	for (const r of [50, 85, 120, 155, 190]) {
		for (let a = 0; a < 6.3; a += 0.006) {
			const x = Math.round(368 + Math.cos(a) * r), y = Math.round(196 + Math.sin(a) * r);
			if (x >= 0 && x < W && y >= 0 && y < H) { px(ctx, x, y, 1, 1, T.faint); } // ONLY WHAT LANDS ON THE GRID
		}
	}
}

/**
 * @description The top bar: T.bar, a notch near each end & the label centred in T.bg
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[string]} label ["TERMINAL 03 - READING ROOM"]
 */
function station(ctx, T, label) {
	const { x, y, w, h } = BAR;
	px(ctx, x, y, w, h, T.bar);
	px(ctx, x + 5, y + 3, 10, 5, T.bg);
	px(ctx, x + w - 15, y + 3, 10, 5, T.bg);
	drawText(ctx, fitText(label, w - 40), x + w / 2, y + 2, T.bg, 0);
}

/**
 * @description The footer: each tab boxed in T.bar with a tick at both ends, the lit ones filled; the maker's block at the right. Leaves fillStyle as it found it
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[object[]]} tabs [{ id: "tab:<screen>", x, y, w, h, label, lit }, in grid pixels; lit optional]
 */
function footer(ctx, T, tabs) {
	const was = ctx.fillStyle;
	for (const { x, y, w, h, label, lit: on } of tabs) {
		const lit = on === true, mark = lit ? T.bg : T.bar;
		px(ctx, x, y, w, h, lit ? T.bar : T.bg);
		box(ctx, x, y, w, h, T.bar);
		px(ctx, x + 3, y + 3, 1, h - 6, mark);
		px(ctx, x + w - 4, y + 3, 1, h - 6, mark);
		drawText(ctx, fitText(label, w - 10), x + (w - 1) / 2, y + Math.floor((h - FONT_HEIGHT) / 2), mark, 0);
	}
	const b = FOOT.brand;
	px(ctx, b.x, b.y, b.w, b.h, T.brand);
	drawText(ctx, "MERIDIAN", b.x + b.w / 2, b.y + Math.floor((b.h - FONT_HEIGHT) / 2), T.bg, 0);
	ctx.fillStyle = was;
}

/* ---------------------------------------------------------------- */
// Windows & controls
/* ---------------------------------------------------------------- */

/**
 * @description An X in a box: a 1 px frame & a cross corner to corner inside it, 2 px in from the frame
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} r [{ x, y, w, h }]
 * @param  {[string]} color
 */
function crossBox(ctx, r, color) {
	box(ctx, r.x, r.y, r.w, r.h, color);
	for (let d = 0; d < Math.min(r.w, r.h) - 4; d++) { px(ctx, r.x + 2 + d, r.y + 2 + d, 1, 1, color); px(ctx, r.x + r.w - 3 - d, r.y + 2 + d, 1, 1, color); }
}

/**
 * @description One desktop window from its parts: the frame filled T.bg (it covers what is under it) & bordered T.ink, the title bar (front:
 * striped, the title on a plain plate in T.ink; behind: no stripes, the title in T.dim) with a T.ink line under it, the close
 * box, the scroll tracks (T.faint) & thumbs (T.ink) that are not null & the grip (T.dim). Nothing inside p.view but the fill.
 * Leaves fillStyle as it found it
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[string]} title
 * @param  {[object]} p [windows.js parts(): { frame, title, close, view, grip, vbar, hbar, vthumb, hthumb }, each { x, y, w, h } or null]
 * @param  {[object]} opts [{ front }, true for the window in front]
 */
function chrome(ctx, T, title, p, { front } = {}) {
	const was = ctx.fillStyle, f = p.frame, t = p.title, line = front ? T.ink : T.dim;
	px(ctx, f.x, f.y, f.w, f.h, T.bg);
	box(ctx, f.x, f.y, f.w, f.h, T.ink);
	px(ctx, f.x + 1, t.y + t.h - 1, f.w - 2, 1, T.ink); // THE LINE UNDER THE TITLE BAR
	const sx = t.x + 3, sw = p.close.x - 2 - sx; // THE ROOM LEFT OF THE CLOSE BOX
	if (front) { for (let r = 3; r < t.h - 1; r += 2) { px(ctx, sx, t.y + r, sw, 1, T.ink); } }
	const name = fitText(title, sw - 8), tw = textWidth(name), cx = sx + sw / 2;
	if (front) { px(ctx, Math.round(cx - tw / 2) - 4, t.y + 2, tw + 8, t.h - 3, T.bg); }
	drawText(ctx, name, cx, t.y + Math.floor((t.h - FONT_HEIGHT) / 2), line, 0);
	crossBox(ctx, p.close, line);
	for (const [bar, thumb] of [[p.vbar, p.vthumb], [p.hbar, p.hthumb]]) {
		if (bar) { px(ctx, bar.x, bar.y, bar.w, bar.h, T.faint); }
		if (thumb) { px(ctx, thumb.x, thumb.y, thumb.w, thumb.h, T.ink); }
	}
	grip(ctx, T, p.grip);
	ctx.fillStyle = was;
}

/**
 * @description A window's resize grip: three short diagonals of dots toward its bottom right corner, in T.dim. chrome() draws it; with no
 * scroll bar the grip sits over the content's corner, so the desktop draws it once more after the content (screen.js)
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T [the theme]
 * @param  {[object]} g [{ x, y, w, h }]
 */
function grip(ctx, T, g) {
	const n = Math.min(g.w, g.h);
	for (const s of [2 * n - 3, 2 * n - 5, 2 * n - 7]) {
		for (let i = Math.max(0, s - n + 1); i <= Math.min(n - 1, s); i++) { px(ctx, g.x + g.w - n + i, g.y + g.h - n + s - i, 1, 1, T.dim); }
	}
}

/**
 * @description A button: a T.dim shadow 1 px down & right, a frame & its label centred. Lit: filled T.hot, the label in T.bg (lit wins
 * over not enabled). Not lit: T.bg inside, frame & label T.ink, or T.dim when not enabled. A button that is switched on or picked keeps
 * these colours: it says so with a 6 x 5 box at its right end, solid when button.on is true, an outline when false, none when undefined
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[object]} button [{ id, x, y, w, h, label, enabled, on }, in grid pixels]
 * @param  {[boolean]} lit [hovered or focused by the keyboard]
 */
function btn(ctx, T, button, lit) {
	const { x, y, w, h, label, enabled, on } = button;
	const line = lit ? T.hot : enabled ? T.ink : T.dim, mark = lit ? T.bg : line;
	px(ctx, x + 1, y + 1, w, h, T.dim);
	px(ctx, x, y, w, h, lit ? T.hot : T.bg);
	box(ctx, x, y, w, h, line);
	drawText(ctx, fitText(label, w - (on === undefined ? 4 : 24)), x + w / 2, y + Math.round((h - FONT_HEIGHT) / 2), mark, 0); // THE BOX'S ROOM IS LEFT ON BOTH SIDES: THE LABEL STAYS CENTRED
	const bx = x + w - 10, by = y + Math.floor((h - 5) / 2);
	if (on === true) { px(ctx, bx, by, 6, 5, mark); } else if (on === false) { box(ctx, bx, by, 6, 5, mark); }
}

/**
 * @description The width a window's content lays itself out for: its view's, never under `min`; `def` with no view
 * @param  {[object]} v [screen data, v.box the view]
 * @param  {[number]} def
 * @param  {[number]} min
 * @return {[number]} grid pixels
 */
function boxW(v, def, min = 58) {
	return Math.max(min, Math.floor(Number(v && v.box && v.box.w) || def));
}

/**
 * @description A meter: n cells 4 x 7, 5 px apart; the first `filled` solid T.ink, the rest boxed in T.dim
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[number]} x
 * @param  {[number]} y
 * @param  {[number]} n
 * @param  {[number]} filled
 */
function meter(ctx, T, x, y, n, filled) {
	for (let i = 0; i < n; i++) {
		if (i < filled) { px(ctx, x + i * 5, y, 4, 7, T.ink); } else { box(ctx, x + i * 5, y, 4, 7, T.dim); }
	}
}

/**
 * @description A lamp 6 x 5: solid T.hot when on, a T.dim box when off
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} T
 * @param  {[number]} x
 * @param  {[number]} y
 * @param  {[boolean]} on
 */
function lamp(ctx, T, x, y, on) {
	if (on) { px(ctx, x, y, 6, 5, T.hot); } else { box(ctx, x, y, 6, 5, T.dim); }
}

/**
 * @description The pointer: a 10 x 10 dart, its tip at (x, y), its own pure white edge & black fill in every theme
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[number]} x
 * @param  {[number]} y
 */
function drawPointer(ctx, x, y) {
	POINTER.forEach(function (row, j) {
		[...row].forEach(function (ch, i) { if (ch !== ".") { px(ctx, x + i, y + j, 1, 1, ch === "X" ? "#ffffff" : "#000000"); } });
	});
}

/**
 * @description A line's colour: only the three tones are colours, anything else is ink
 * @param  {[object]} T
 * @param  {[string]} tone ["ink" | "dim" | "hot"]
 * @return {[string]}
 */
function toneColor(T, tone) {
	return tone === "dim" || tone === "hot" ? T[tone] : T.ink;
}

/** @description Whether a button is lit: focused or hovered */
const isLit = (v, id) => id === v.focus || id === v.hover;

/* ---------------------------------------------------------------- */
// Speech
/* ---------------------------------------------------------------- */

/**
 * @description Text in sentence case for the screen reader: the pixel font's capitals lowered, each sentence's first letter raised & the arrows dropped
 * @param  {[string]} text ["WHITE WINS! BY CHECKMATE"]
 * @return {[string]} ["White wins! By checkmate"]
 */
function sentence(text) {
	return String(text || "").replace(/[◀▶]/g, "").trim().toLowerCase().replace(/(^|[.!?]\s+)([¡¿]?\p{Ll})/gu, (_, gap, letter) => gap + letter.toUpperCase()); // "¡" & "¿" LEAD, SO THE LETTER AFTER THEM IS RAISED
}

/**
 * @description Short texts read one after another, each ended with a stop unless it has one; empty ones are left out
 * @param  {[string[]]} parts [["Box 3 of 10", "Rating 1500."]]
 * @return {[string]} ["Box 3 of 10. Rating 1500."]
 */
function spoken(parts) {
	return parts.filter(Boolean).map((s) => String(s).replace(/[.!?]?$/, (end) => end || ".")).join(" ");
}

/* ---------------------------------------------------------------- */
// Flowing content
/* ---------------------------------------------------------------- */

/**
 * @description Text word wrapped to a width by textWidth; a word wider than the width alone is cut with fitText
 * @param  {[string]} text
 * @param  {[number]} width [grid pixels]
 * @return {[string[]]} [the lines; none for empty text]
 */
function wrapText(text, width) {
	const lines = [];
	let line = "";
	for (const word of String(text ?? "").split(/\s+/).filter(Boolean)) {
		const next = line ? `${line} ${word}` : word;
		if (textWidth(next) <= width) { line = next; continue; }
		if (line) { lines.push(line); }
		line = textWidth(word) <= width ? word : fitText(word, width);
	}
	if (line) { lines.push(line); }
	return lines;
}

const FLOW_PAD = 6, FLOW_BTN = 12, FLOW_GAP = 3;

/**
 * @description A window's content laid out top to bottom, FLOW_PAD in from the sides: wrapped text & rows of buttons sharing the width.
 * The board windows (screens/puzzle.js, analysis.js, explorer.js) build theirs with it; f.y ends below the last thing placed
 * @param  {[number]} w [the content's width]
 * @return {[object]} { w, y, room, texts ([{ text, x, y, tone }]), buttons ([{ ...item, x, y, w, h }]), text(text, tone), row(items), gap(n) }
 */
function flow(w) {
	const f = { w, y: FLOW_PAD, room: w - 2 * FLOW_PAD, texts: [], buttons: [] };
	f.text = function (text, tone = "ink") {
		for (const line of wrapText(text, f.room)) { f.texts.push({ text: line, x: FLOW_PAD, y: f.y, tone }); f.y += LINE; }
	};
	f.row = function (items) {
		const list = items.filter(Boolean);
		if (!list.length) { return; }
		const bw = Math.floor((f.room - FLOW_GAP * (list.length - 1)) / list.length);
		list.forEach((b, i) => f.buttons.push({ ...b, x: FLOW_PAD + i * (bw + FLOW_GAP), y: f.y, w: bw, h: FLOW_BTN }));
		f.y += FLOW_BTN + FLOW_GAP;
	};
	f.gap = function (n = FLOW_GAP) { f.y += n; };
	return f;
}

/**
 * @description The step keys' row, for a flow: First, Back, Forward & Last, those that work enabled (Analysis, & Explorer on a replay)
 * @param  {[object]} step [{ first, back, forward, last }]
 * @return {[object[]]} [{ id, label, enabled }]
 */
function stepRow(step) {
	return [["replayFirst", t("First"), step?.first], ["replayBack", t("Back"), step?.back], ["replayForward", t("Forward"), step?.forward], ["replayLast", t("Last"), step?.last]]
		.map(([id, label, on]) => ({ id, label, enabled: Boolean(on) }));
}

/**
 * @description Draws a flow's texts in their tones & its buttons, lit when focused or hovered
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} v [screen data]
 * @param  {[object]} f [flow()]
 */
function drawFlow(ctx, v, f) {
	const T = v.T || {};
	for (const { text, x, y, tone } of f.texts) { drawText(ctx, text, x, y, toneColor(T, tone)); }
	for (const b of f.buttons) { btn(ctx, T, b, isLit(v, b.id)); }
}

/**
 * @description A board window's press as handlers.panel takes it: an indexed button ("engineLine:2") sends its control & index, the rest their id alone
 * @param  {[string]} id
 * @param  {[object]} handlers
 */
function pressPanel(id, handlers) {
	const [control, index] = id.split(":");
	if (index !== undefined) { handlers.panel(control, Number(index)); } else { handlers.panel(id); }
}

/**
 * @description A screen laid out by a flow (the board windows): its size, its drawing (then after(ctx, v, f), e.g. Puzzle's boxes), its
 * buttons, all from plan(v), & its press
 * @param  {[function]} plan [v => flow()]
 * @param  {[function]} after [null or (ctx, v, f) => drawn over the flow]
 * @return {[object]} { size(v) => { w, h }, draw(ctx, v), buttons(v) => [{ id, x, y, w, h, label, enabled, on }], press: pressPanel }
 */
function flowScreen(plan, after = null) {
	return {
		size(v) { const f = plan(v); return { w: f.w, h: f.y + FLOW_PAD }; },
		draw(ctx, v) { const f = plan(v); drawFlow(ctx, v, f); if (after) { after(ctx, v, f); } },
		buttons(v) { return plan(v).buttons; },
		press: pressPanel,
	};
}

export { W, H, LINE, BAR, FOOT, px, drawText, box, wall, station, footer, crossBox, chrome, grip, btn, boxW, meter, lamp, toneColor, isLit, drawPointer, sentence, spoken, wrapText, flow, stepRow, drawFlow, FLOW_PAD, pressPanel, flowScreen };
