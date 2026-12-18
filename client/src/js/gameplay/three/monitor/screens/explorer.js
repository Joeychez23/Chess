/*
 *  explorer.js  --  chess frontend
 *	The Terminal's Explorer Screen (on /analysis only, brought from Analysis)
 *	The 2D opening explorer read through v.analysis.explorer (gameplay/monitor/panels.js): Look up (it asks only while on, as the 2D box
 *	does while open), Lichess or Masters, the opening, the status & a button per move played here. Presses go to handlers.panel
 *	Pure: draws on a 2D context handed in, so no DOM & no three.js here (client/test/monitor/terminal-screens-boards.test.js)
 *
 */

import { boxW, flow, drawFlow, FLOW_PAD } from "../kit.js";
import { insideOf } from "../windows.js";
import { t } from "../../../../i18n/index.js";

const W = insideOf("explorer").w;
const ROW = "explorerRow:"; // A ROW'S BUTTON id, ITS INDEX AFTER THE COLON

// A games count as the 2D panel shows it: kept as text when it already is
const games = (n) => (typeof n !== "number" ? String(n ?? "") : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

/**
 * @description Where everything goes for the window's width
 * @param  {[object]} v [screen data, v.analysis.explorer the panel]
 * @return {[object]} the flow (kit.js)
 */
function plan(v) {
	const e = v.analysis && v.analysis.explorer, f = flow(boxW(v, W));
	if (!e) { f.text(t("Waiting for the board."), "dim"); return f; }
	f.row([
		{ id: "explorerOpen", label: t("Look up"), enabled: true, on: Boolean(e.open) },
		{ id: "explorerLichess", label: "Lichess", enabled: true, on: e.db === "lichess" },
		{ id: "explorerMasters", label: t("Masters"), enabled: true, on: e.db === "masters" },
	]);
	f.text(e.opening);
	f.text(e.status, "dim");
	(e.rows || []).forEach((r, i) => f.row([{ id: `${ROW}${i}`, label: `${r.san}  ${games(r.games)}  ${r.white}/${r.draws}/${r.black}`, enabled: true }]));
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
 * @description Draws the explorer
 * @param  {[CanvasRenderingContext2D]} ctx
 * @param  {[object]} v [screen data]
 */
function draw(ctx, v) {
	drawFlow(ctx, v, plan(v));
}

/**
 * @description The screen's buttons, in the keyboard's order
 * @param  {[object]} v [screen data]
 * @return {[object[]]}
 */
function buttons(v) {
	return plan(v).buttons;
}

/**
 * @description A press: a row clicks its move, the rest their controls
 * @param  {[string]} id
 * @param  {[object]} handlers
 */
function press(id, handlers) {
	if (id.startsWith(ROW)) { handlers.panel("explorerRow", Number(id.slice(ROW.length))); } else { handlers.panel(id); }
}

/**
 * @description What a screen reader says: the opening, the status & the moves
 * @param  {[object]} v [screen data]
 * @return {[string]}
 */
function speak(v) {
	const e = v.analysis && v.analysis.explorer;
	if (!e) { return t("Waiting for the board."); }
	const moves = (e.rows || []).map((r) => r.san).join(", ");
	return [e.opening, e.status, moves].filter(Boolean).map((s) => String(s).replace(/[.!?]?$/, (end) => end || ".")).join(" ");
}

export { plan, size, draw, buttons, press, speak };
