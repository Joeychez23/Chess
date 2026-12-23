/*
 *  explorer.js  --  chess frontend
 *	The Terminal's Explorer Screen (on /analysis, brought from Analysis, & on a replay, footer tab 5)
 *	The 2D opening explorer read through v.analysis or v.replay (gameplay/monitor/panels.js): Look up (it asks only while on, as the 2D box
 *	does while open), Lichess or Masters, the opening, the status & a row per move played here, a button when it can be pressed. A replay
 *	has First, Back, Forward & Last on top (its keys are the terminal's while zoomed in). Presses go to handlers.panel
 *	Pure: draws on a 2D context handed in, so no DOM & no three.js here (client/test/monitor/terminal-screens-boards.test.js)
 *
 */

import { boxW, flow, flowScreen, spoken, stepRow } from "../kit.js";
import { insideOf } from "../windows.js";
import { t } from "../../../../i18n/index.js";

const W = insideOf("explorer").w;

// A games count as the 2D panel shows it: kept as text when it already is
const games = (n) => (typeof n !== "number" ? String(n ?? "") : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));

// The panel the explorer is on
const panelOf = (v) => v.replay || v.analysis;

/**
 * @description Where everything goes for the window's width
 * @param  {[object]} v [screen data, v.analysis or v.replay the panel]
 * @return {[object]} the flow (kit.js)
 */
function plan(v) {
	const e = panelOf(v)?.explorer, f = flow(boxW(v, W));
	if (!e) { f.text(t("Waiting for the board."), "dim"); return f; }
	if (v.replay) { f.row(stepRow(v.replay.step)); f.text(v.replay.step?.label); }
	f.row([
		{ id: "explorerOpen", label: t("Look up"), enabled: true, on: Boolean(e.open) },
		{ id: "explorerLichess", label: "Lichess", enabled: true, on: e.db === "lichess" },
		{ id: "explorerMasters", label: t("Masters"), enabled: true, on: e.db === "masters" },
	]);
	f.text(e.opening);
	f.text(e.status, "dim");
	(e.rows || []).forEach(function (r, i) {
		const label = `${r.san}  ${games(r.games)}  ${r.white}/${r.draws}/${r.black}`;
		if (!r.play) { f.text(label); return; }
		f.row([{ id: `explorerRow:${i}`, label: v.replay ? `${label}  ${t("played")}` : label, enabled: true }]); // A REPLAY'S ONE BUTTON IS THE GAME'S OWN MOVE
	});
	return f;
}

const { size, draw, buttons, press } = flowScreen(plan); // A ROW'S PRESS CLICKS ITS MOVE BY ITS INDEX

/**
 * @description What a screen reader says: a replay's step, the opening, the status & the moves
 * @param  {[object]} v [screen data]
 * @return {[string]}
 */
function speak(v) {
	const e = panelOf(v)?.explorer;
	if (!e) { return t("Waiting for the board."); }
	const moves = (e.rows || []).map((r) => r.san).join(", ");
	return spoken([v.replay?.step?.label, e.opening, e.status, moves]);
}

export { plan, size, draw, buttons, press, speak };
