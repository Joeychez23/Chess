/*
 *  analysis.js  --  chess frontend
 *	The Terminal's Analysis Screen (on /analysis only)
 *	The 2D analysis panel read through v.analysis (gameplay/monitor/panels.js): the step & First, Back, Forward, Last; the engine's score,
 *	depth, Stop or Go, its max depth (- & +) & its lines (a press plays one) or why they are sealed; the bot's fields & its button; a
 *	button that brings Explorer; & where FEN or PGN loading lives (the 2D panel). Presses go to handlers.panel. It scrolls when long
 *	Pure: draws on a 2D context handed in, so no DOM & no three.js here (client/test/monitor/terminal-screens-boards.test.js)
 *
 */

import { boxW, flow, drawFlow, FLOW_PAD } from "../kit.js";
import { insideOf } from "../windows.js";
import { t } from "../../../../i18n/index.js";

const W = insideOf("analysis").w;
const LINE_ID = "engineLine:"; // AN ENGINE LINE'S BUTTON id, ITS INDEX AFTER THE COLON
const FIELDS = ["analysisBotSelect", "analysisSideSelect"];

/**
 * @description Where everything goes for the window's width
 * @param  {[object]} v [screen data, v.analysis the panel]
 * @return {[object]} the flow (kit.js)
 */
function plan(v) {
	const a = v.analysis, f = flow(boxW(v, W));
	if (!a) { f.text(t("Waiting for the board."), "dim"); return f; }
	const s = a.step || {}, e = a.engine || {};
	f.text(s.label);
	f.row([["replayFirst", t("First"), s.first], ["replayBack", t("Back"), s.back], ["replayForward", t("Forward"), s.forward], ["replayLast", t("Last"), s.last]]
		.map(([id, label, on]) => ({ id, label, enabled: Boolean(on) })));
	f.gap();
	f.text([e.score, e.depth].filter(Boolean).join("  ")); // depth IS THE PANEL'S OWN TEXT, "Depth 22"
	f.text(`${t("Max depth")}: ${e.limit ?? ""}`, "dim");
	f.row([e.toggle ? { id: "engineToggle", label: e.toggle, enabled: true } : null, { id: "engineShallower", label: "-", say: t("Less depth"), enabled: !(e.limit <= e.min) }, { id: "engineDeeper", label: "+", say: t("More depth"), enabled: !(e.limit >= e.max) }]);
	if (e.sealed) { f.text(e.sealed, "dim"); }
	else { (e.lines || []).forEach((l, i) => f.row([{ id: `${LINE_ID}${i}`, label: `${l.score}  ${l.moves}`, enabled: true }])); }
	if (a.bot) {
		f.gap();
		f.row([{ id: "analysisBotSelect", label: `${t("Play against")}: ${a.bot.level}`, enabled: true }]);
		if (a.bot.side !== null && a.bot.side !== undefined) { f.row([{ id: "analysisSideSelect", label: `${t("You play")}: ${a.bot.side}`, enabled: true }]); }
		f.text(a.bot.note, "dim");
		if (a.bot.act) { f.row([{ id: "analysisBotMove", label: a.bot.act, enabled: true }]); }
	}
	f.gap();
	f.row([{ id: "explorer", label: t("Opening explorer"), enabled: true }]);
	f.text(t("To load a FEN or PGN, switch to 2D."), "dim");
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
 * @description Draws the panel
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
 * @description A press: Explorer comes to the front, a line plays by its index, a field steps to its next option, the rest click
 * @param  {[string]} id
 * @param  {[object]} handlers
 */
function press(id, handlers) {
	if (id === "explorer") { handlers.screen("explorer"); }
	else if (id.startsWith(LINE_ID)) { handlers.panel("engineLine", Number(id.slice(LINE_ID.length))); }
	else if (FIELDS.includes(id)) { handlers.panel(id, "next"); }
	else { handlers.panel(id); }
}

/**
 * @description What a screen reader says: the step, the score & the depth
 * @param  {[object]} v [screen data]
 * @return {[string]}
 */
function speak(v) {
	const a = v.analysis;
	if (!a) { return t("Waiting for the board."); }
	const e = a.engine || {};
	return [a.step && a.step.label, e.score, e.depth].filter(Boolean).map((s) => String(s).replace(/[.!?]?$/, (end) => end || ".")).join(" ");
}

export { plan, size, draw, buttons, press, speak };
