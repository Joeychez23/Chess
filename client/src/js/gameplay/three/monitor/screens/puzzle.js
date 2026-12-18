/*
 *  puzzle.js  --  chess frontend
 *	The Terminal's Puzzle Screen (on /puzzles only)
 *	The 2D puzzle panel read through v.puzzle (gameplay/monitor/panels.js): the mode tabs, the gauntlet's count, line & boxes, the status &
 *	info, the shown buttons, the three fields (a press steps to the next option), the notes & the result card. Every press goes to
 *	handlers.panel, which clicks or changes the real control. It lays itself out for its window's width & scrolls when long
 *	Pure: draws on a 2D context handed in, so no DOM & no three.js here (client/test/monitor/terminal-screens-boards.test.js)
 *
 */

import { px, box, boxW, flow, drawFlow, FLOW_PAD } from "../kit.js";
import { insideOf } from "../windows.js";
import { t } from "../../../../i18n/index.js";

const W = insideOf("puzzle").w;
const TABS = ["modeGauntlet", "modeUnlimited"];
const CARD = ["gauntletSave", "gauntletFeature", "gauntletNew"];
const FIELDS = ["puzzleRange", "puzzleLength", "puzzleTheme"];
const SQ = 7, SQ_PITCH = 9, SQ_ROW = 10; // A GAUNTLET BOX, ITS PITCH ACROSS & DOWN (THE CURRENT ONE'S BAR SITS UNDER IT)

const as = (b) => ({ id: b.id, label: b.label, enabled: b.enabled !== false });
const label = (f) => `${String(f.label || "").replace(/:\s*$/, "")}: ${f.text}`;

// The boxes as squares at the flow's y, wrapped to its room; the flow moves below them
function squares(f, list, marks) {
	const per = Math.max(1, Math.floor((f.room + SQ_PITCH - SQ) / SQ_PITCH));
	(list || []).forEach((b, i) => marks.push({ ...b, x: FLOW_PAD + (i % per) * SQ_PITCH, y: f.y + Math.floor(i / per) * SQ_ROW }));
	if (list && list.length) { f.y += Math.ceil(list.length / per) * SQ_ROW + 2; }
}

/**
 * @description Where everything goes for the window's width
 * @param  {[object]} v [screen data, v.puzzle the panel]
 * @return {[object]} the flow (kit.js) with marks: the boxes [{ state, current, x, y }]
 */
function plan(v) {
	const p = v.puzzle, f = flow(boxW(v, W)), marks = [];
	f.marks = marks;
	if (!p) { f.text(t("Waiting for the puzzle."), "dim"); return f; }
	const shown = (p.buttons || []).filter((b) => b.shown);
	f.row(shown.filter((b) => TABS.includes(b.id)).map((b) => ({ ...as(b), on: p.tab === (b.id === "modeGauntlet" ? "gauntlet" : "unlimited") })));
	f.text(p.count, "dim");
	f.text(p.line, "dim");
	squares(f, p.boxes, marks);
	f.text(p.status);
	f.text(p.info, "dim");
	if (p.card) {
		f.gap();
		f.text(p.card.name);
		squares(f, p.card.boxes, marks);
		f.text([p.card.accuracy && t("Accuracy {value}", { value: p.card.accuracy }), p.card.length, p.card.date].filter(Boolean).join("  "), "dim");
		f.text(p.card.keep, "dim");
	}
	const acts = shown.filter((b) => !TABS.includes(b.id) && !CARD.includes(b.id)).map(as);
	for (let i = 0; i < acts.length; i += 2) { f.row(acts.slice(i, i + 2)); }
	f.row(shown.filter((b) => CARD.includes(b.id)).map(as));
	for (const field of (p.fields || []).filter((x) => x.shown && FIELDS.includes(x.id))) { f.row([{ id: field.id, label: label(field), enabled: true }]); }
	if (p.showNote) { f.text(t("Seeing the move marks the box missed."), "dim"); }
	f.text(p.note, "dim");
	return f;
}

/**
 * @description The content's size for the window's width
 * @param  {[object]} v [screen data]
 * @return {[object]} { w, h }
 */
function size(v) {
	const f = plan(v);
	return { w: f.w, h: f.y + FLOW_PAD };
}

/**
 * @description Draws the panel; a box is told apart by its mark, not only its colour: solved filled, missed crossed, forfeited a dash,
 * the current one underlined
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} v [screen data]
 */
function draw(ctx, v) {
	const T = v.T || {}, f = plan(v);
	drawFlow(ctx, v, f);
	for (const { state, current, x, y } of f.marks) {
		box(ctx, x, y, SQ, SQ, current ? T.hot : T.dim);
		if (state === "solved") { px(ctx, x + 1, y + 1, SQ - 2, SQ - 2, T.ink); }
		else if (state === "missed") { for (let d = 0; d < SQ - 2; d++) { px(ctx, x + 1 + d, y + 1 + d, 1, 1, T.hot); px(ctx, x + SQ - 2 - d, y + 1 + d, 1, 1, T.hot); } }
		else if (state === "forfeited") { px(ctx, x + 2, y + 3, SQ - 4, 1, T.dim); }
		if (current) { px(ctx, x, y + SQ + 1, SQ, 1, T.hot); }
	}
}

/**
 * @description The screen's buttons, in the keyboard's order
 * @param  {[object]} v [screen data]
 * @return {[object[]]} [{ id, x, y, w, h, label, enabled, on }]
 */
function buttons(v) {
	return plan(v).buttons;
}

/**
 * @description A press: a field steps to its next option, anything else clicks its control
 * @param  {[string]} id
 * @param  {[object]} handlers
 */
function press(id, handlers) {
	if (FIELDS.includes(id)) { handlers.panel(id, "next"); } else { handlers.panel(id); }
}

/**
 * @description What a screen reader says: the status, the info & the count
 * @param  {[object]} v [screen data]
 * @return {[string]}
 */
function speak(v) {
	const p = v.puzzle;
	if (!p) { return t("Waiting for the puzzle."); }
	return [p.status, p.info, p.count].filter(Boolean).map((s) => String(s).replace(/[.!?]?$/, (end) => end || ".")).join(" ");
}

export { plan, size, draw, buttons, press, speak };
