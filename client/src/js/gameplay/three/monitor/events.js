/*
 *  events.js  --  chess frontend
 *	The Terminal's Session Events
 *	Two game data snapshots in, the lines the terminal prints (& the ones it mails) out. Every field of the data may be missing.
 *	No DOM & no three.js here, so the tests load it in Node (client/test/monitor/terminal-console.test.js)
 *
 */

import { sentence } from "./kit.js";
import { t } from "../../../i18n/index.js";

export const REVERSAL_GRANTED = t("Reversal granted. Noted."); // THE LOG LINE OF A TAKEBACK; admin.js LIGHTS ITS LAMP ON IT

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

/**
 * @description The other side's tag
 * @param {object} d game data
 * @return {string} "[UNIT]" against a bot, "[REMOTE]" against a friend
 */
export function tagOf(d) {
	return d.ai ? t("[UNIT]") : t("[REMOTE]");
}

/**
 * @description A free board (/puzzles, /analysis): no game, so no remote side, no loss & no session to end. A data without page is a game's
 * @param {object} d game data
 * @return {boolean}
 */
export function freeBoard(d) {
	return Boolean(d.page) && d.page !== "game";
}

/**
 * @description The game's moves as one list
 * @param {object} d game data
 * @return {string[]} SAN in order, White's first
 */
export function plies(d) {
	return sided(d).map(({ san }) => san);
}

// Each ply with its colour; a game set up with Black to move has "…" in the first row's White cell, which is no ply
function sided(d) {
	const rows = Array.isArray(d.moves) ? d.moves.filter((row) => row && typeof row === "object") : [];
	return rows.flatMap(({ white, black }) => [{ san: white, side: "w" }, { san: black, side: "b" }])
		.filter(({ san }) => san && san !== "…").map(({ san, side }) => ({ san: String(san), side }));
}

/**
 * @description The game data's entry for an action; a missing actions list or entry gives undefined
 * @param {object} d game data (or screen data)
 * @param {string} id "hint", "takeback", "draw", ...
 * @return {object|undefined} { id, label, shown, enabled }
 */
export function actionOf(d, id) {
	return (Array.isArray(d.actions) ? d.actions : []).find((a) => a && a.id === id);
}

/**
 * @description The seated player's name
 * @param {object} d game data
 * @return {string} the name, GUEST when there is none
 */
export function whoOf(d) {
	return d.who || t("GUEST");
}

/**
 * @description A watched game's tag for one side: its player's name
 * @param {object} d game data (watching, white, black)
 * @param {string} side "w" or "b"
 * @return {string} "[alice]"; a missing name is "[Player]"
 */
export function sideTag(d, side) {
	return `[${(side === "w" ? d.white : d.black) || t("Player")}]`;
}

/**
 * @description The tag of a side no player owns against a rival: a free board's by its colour (both sides are the player's board),
 * a watched game's by its player's name
 * @param {object} d game data
 * @param {string} side "w" or "b"
 * @return {string} "[White]" on a free board, else sideTag's
 */
export function boardTag(d, side) {
	return freeBoard(d) ? `[${side === "w" ? t("White") : t("Black")}]` : sideTag(d, side);
}

/**
 * @description The colour to move, from the FEN's second field; without one, by whose turn it is
 * @param {object} d game data
 * @return {string} "w" or "b"
 */
export function toMove(d) {
	const side = String(d.fen || "").split(" ")[1];
	if (side === "w" || side === "b") { return side; }
	return d.yourTurn ? d.playerColor : (d.playerColor === "w" ? "b" : "w");
}

/* ---------------------------------------------------------------- */
// Events
/* ---------------------------------------------------------------- */

/**
 * @description What changed between two snapshots, as terminal events
 * @param {object|null} prev the snapshot before; null gives no events
 * @param {object} next the snapshot now
 * @return {object[]} [{ text, tone, mail }], mail one of "check", "lost", "terms", "reversal", "guidance", "fault", "answer" or null
 */
export function eventsFrom(prev, next) {
	if (!prev) { return []; }
	next = next || {};
	const out = [];
	const say = (text, tone, mail = null) => out.push({ text, tone, mail });
	if (prev.gameId !== next.gameId) {
		say(t("New session opened."), "ink");
		return out;
	}
	const tag = tagOf(next);
	const before = sided(prev);
	const after = sided(next);
	// The first ply that differs: anything before the old end changed is a takeback, everything after it is new
	let from = 0;
	while (from < before.length && from < after.length && before[from].san === after[from].san) { from++; }
	// A PUZZLE'S FIRST PLY IS THE OPPONENT'S, PLAYED FOR IT: ONLY NEXT OR RETRY STARTS THE LIST OVER
	if (next.page === "puzzle" && prev.page === "puzzle" && from === 0 && before.length) {
		say(t("Puzzle loaded."), "ink");
		return out;
	}
	const reversal = from < before.length && !next.over && !freeBoard(next); // A FREE BOARD'S STEP BACK OR CUT LINE IS NO TAKEBACK
	for (const { san, side } of after.slice(from)) {
		if (next.watching || freeBoard(next)) {
			say(`${boardTag(next, side)} ${san}`, "ink"); // A watcher owns no side, & a free board's are both the player's: no loss is theirs
		} else if (side === next.playerColor) {
			say(`[${whoOf(next)}] ${san}`, "ink");
		} else {
			say(`${tag} ${san}`, "ink");
			if (san.includes("x")) { say(t("Asset lost."), "ink", "lost"); }
		}
	}
	// Mate is told by the closing line; a takeback onto check is not a new check, so it is not mailed
	const moved = next.fen !== prev.fen || from < Math.max(before.length, after.length);
	if (next.check && moved && !next.over) { say(t("Notice: check."), "hot", toMove(next) === next.playerColor && !reversal && !next.watching && !freeBoard(next) ? "check" : null); }
	if (reversal) { say(next.watching ? t("Moves taken back. Noted.") : REVERSAL_GRANTED, "ink"); }
	if (next.over && !prev.over) {
		const result = next.result ? sentence(next.result).replace(/[.\s]+$/, "") : "";
		say(result ? t("{result}. Session closed.", { result }) : t("Session closed."), "hot");
	}
	if (next.offline && !prev.offline) { say(t("Line fault."), "hot", "fault"); }
	if (!next.offline && prev.offline) { say(t("Link restarted."), "ink"); }
	const was = prev.offers || {};
	const now = next.offers || {};
	if (now.draw === "incoming" && was.draw !== "incoming") { say(t("{tag} proposes terms.", { tag }), "hot", "terms"); }
	// The player's own terms went out: a bot answers at once (an accepted offer ends the game instead, told by the closing line)
	if (now.draw === "sent" && was.draw !== "sent" && !next.over) { say(next.ai ? t("Terms sent. {tag} declines.", { tag }) : t("Terms sent to {tag}.", { tag }), "ink", "answer"); }
	if (now.takeback === "incoming" && was.takeback !== "incoming") { say(t("{tag} requests a reversal.", { tag }), "hot", "reversal"); }
	if (Array.isArray(next.hint) && next.hint.length === 2 && next.hint.every((sq) => typeof sq === "string") && String(next.hint) !== String(prev.hint)) { say(t("Guidance: {move}", { move: next.hint[0] + next.hint[1] }), "dim", "guidance"); }
	return out;
}
