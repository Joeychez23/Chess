/*
 *  commands.js  --  chess frontend
 *	The Terminal Console's Commands
 *	One typed line in, the lines the console prints out; a command may call one of the handlers. Every field of the game data may be missing.
 *	No DOM & no three.js here, so the tests load it in Node (client/test/monitor/terminal-console.test.js)
 *
 */

import { tagOf, plies, boardTag, toMove, actionOf, whoOf, freeBoard } from "./events.js";
import { available } from "./windows.js";
import { t } from "../../../i18n/index.js";

export const INPUT_MAX = 36;

const WRAP = 38;
const BARE_MOVE = /^([a-h][1-8x]|[KQRBN]|O-O|0-0)/;
const UNKNOWN = [t("Unknown command. Type help."), "hot"];
const CLOSED = [t("Session closed. Type init."), "dim"];
const WATCHING = [t("Watching only."), "dim"]; // A watched game: nothing typed plays or ends it

// [name, help line, what it does, example]; names with a help line are the ones help lists. The name & example stay as typed (English)
const COMMANDS = [
	["board", t("board     print the board"), t("Prints the board as it stands."), "board"],
	["move", t("move e2e4 or just e2e4, Nf3"), t("Plays a move by squares or by name."), "move e2e4"],
	["moves", t("moves     the moves so far"), t("Lists the moves of this session."), "moves"],
	["status", t("status    whose turn it is"), t("Shows the move and whose turn it is."), "status"],
	["hint", t("hint      request guidance"), t("Asks for guidance on a move."), "hint"],
	["takeback", t("takeback  request a reversal"), t("Asks to take back the last move."), "takeback"],
	["draw", t("draw      propose terms"), t("Proposes terms, or accepts them."), "draw"],
	["resign", t("resign    end the session"), t("Ends the session. Asks to confirm."), "resign"],
	["init", t("init      open a new session"), t("Opens a new session once closed."), "init"],
	["flip", t("flip      turn the printed board"), t("Turns the printed board around."), "flip"],
	["clock", t("clock     both players' time"), t("Shows both players' time."), "clock"],
	["whoami", t("whoami    who is seated"), t("Shows who is seated."), "whoami"],
	["clear", t("clear     wipe this window"), t("Wipes this window."), "clear"],
	["explorer", t("explorer  openings from here"), t("Opens the opening explorer."), "explorer"],
	["log", null, t("Opens the log."), "log"],
	["mail", null, t("Opens the mail."), "mail"],
	["systems", null, t("Opens the systems readout."), "systems"],
	["exit", null, t("Leaves the terminal."), "exit"],
	["help", null, t("Lists the commands, or explains one."), "help move"],
];

/* ---------------------------------------------------------------- */
// Helpers
/* ---------------------------------------------------------------- */

// The game data's entry for an action; a missing one is neither shown nor enabled
const action = (d, id) => actionOf(d, id) || {};

// hint, takeback & draw are commands only while their action is shown, explorer only where its window is (/analysis & a replay)
function hidden(d, name) {
	if (name === "explorer") { return !available("explorer", d); }
	return ["hint", "takeback", "draw"].includes(name) && !action(d, name).shown;
}

const dim = (text) => [text, "dim"];

/**
 * @description The board printed from a FEN's piece placement
 * @param {string} fen any FEN; only the first field is read, & a bad or missing one gives an empty board
 * @param {boolean} flipped true prints it from Black's side
 * @return {Array} 8 ink rows "8 r n b q k b n r" (White upper case, empty ".") then the dim file letters
 */
export function boardLines(fen, flipped) {
	let rows = String(fen || "").split(" ")[0].split("/").map((rank) => rank.replace(/[1-8]/g, (n) => ".".repeat(n)));
	if (rows.length !== 8 || !rows.every((r) => /^[pnbrqkPNBRQK.]{8}$/.test(r))) { rows = Array(8).fill("........"); }
	let out = rows.map((r, i) => [`${8 - i} ${r.split("").join(" ")}`, "ink"]);
	let files = "a b c d e f g h";
	if (flipped) {
		out = out.reverse().map(([row, tone]) => [row[0] + " " + row.slice(2).split(" ").reverse().join(" "), tone]);
		files = files.split(" ").reverse().join(" ");
	}
	return [...out, dim(`  ${files}`)];
}

// "1. e4 e5 2. Nf3" wrapped at WRAP letters; a move number stays with White's move
function moveLines(d) {
	const words = (Array.isArray(d.moves) ? d.moves : []).map((row) => row || {}).flatMap(({ number, white, black }, i) =>
		[white && `${number || i + 1}. ${white}`, black].filter(Boolean));
	if (!words.length) { return [dim(t("No moves yet."))]; }
	const lines = [""];
	for (const w of words) {
		const last = lines[lines.length - 1];
		if (last && last.length + 1 + w.length > WRAP) { lines.push(w); } else { lines[lines.length - 1] = last ? `${last} ${w}` : w; }
	}
	return lines.map((t) => [t, "ink"]);
}

function status(d) {
	const n = Math.floor(plies(d).length / 2) + 1;
	const tag = freeBoard(d) || d.watching ? boardTag(d, toMove(d)) : d.yourTurn ? `[${whoOf(d)}]` : tagOf(d);
	const out = [[d.over ? t("Session closed.") : t("Move {n}. Awaiting {tag}.", { n, tag }), "ink"]];
	if (d.check) { out.push([t("Notice: check."), "hot"]); }
	if (d.opening && d.opening.name) { out.push(dim(t("Opening: {name}", { name: [d.opening.eco, d.opening.name].filter(Boolean).join(" ") }))); }
	if (d.watching) { out.push(dim(t("White: {name}", { name: d.white || t("Player") })), dim(t("Black: {name}", { name: d.black || t("Player") }))); } else if (!d.ai && d.opponent) { out.push(dim(t("Remote: {name}", { name: d.opponent }))); }
	return out;
}

function move(m, d, h) {
	if (!m) { return [dim(t("Usage: move e2e4"))]; }
	if (d.over) { return [CLOSED]; }
	if (d.watching) { return [WATCHING]; }
	if (!d.yourTurn) { return [dim(t("Awaiting {tag}.", { tag: freeBoard(d) ? boardTag(d, toMove(d)) : tagOf(d) }))]; }
	if (d.cards) { return [dim(t("Moves are made on the board here."))]; }
	let r;
	try { r = (typeof h.move === "function" && h.move(m)) || { reason: "Not available." }; } catch { r = { reason: "Not available." }; } // A HANDLER THAT'S MISSING, ANSWERS NOTHING OR THROWS IS A REFUSAL, NEVER SILENCE
	if (!r.reason) { return []; }
	if (r.reason === "Illegal move") { return [[t("Rejected: {move} is not legal.", { move: m }), "hot"]]; }
	const reason = r.square ? t("Add the piece, like {square}=Q", { square: r.square }) : t(r.reason); // THE MOVE BOX'S REASONS ARE ENGLISH (movebox typeMove), LOOKED UP HERE
	return [[t("Rejected: {reason}", { reason }), "hot"]];
}

/* ---------------------------------------------------------------- */
// Run
/* ---------------------------------------------------------------- */

/**
 * @description Run one typed line
 * @param {string} line what was typed
 * @param {object} ctx { data, handlers, term }: the game data, the handlers a command may call, & { flipped, confirm }, which this changes
 * @return {Array} the lines to print, each [text, tone]
 */
export function run(line, { data, handlers, term } = {}) {
	const d = data || {};
	const h = handlers || {};
	const st = term || {};
	const call = (name, ...args) => { if (typeof h[name] === "function") { h[name](...args); } };
	const words = String(line ?? "").trim().split(/\s+/).filter(Boolean);
	if (!words.length) { return []; }
	const known = COMMANDS.some(([name]) => name === words[0].toLowerCase());
	const [cmd, arg] = !known && BARE_MOVE.test(words[0]) ? ["move", words[0]] : [words[0].toLowerCase(), words[1]];
	const pending = st.confirm;
	st.confirm = null;

	switch (cmd) {
	case "help": {
		if (arg) {
			const name = arg.toLowerCase();
			const entry = COMMANDS.find(([n]) => n === name);
			return entry && !hidden(d, name) ? [dim(entry[2]), dim(t("Example: {command}", { command: entry[3] }))] : [UNKNOWN];
		}
		return COMMANDS.filter(([name, text]) => text && !hidden(d, name)).map(([, text]) => dim(text))
			.concat([dim(t("Also: log mail systems exit help [cmd]"))]);
	}
	case "board": return boardLines(d.fen, st.flipped);
	case "move": return move(arg, d, h);
	case "moves": return moveLines(d);
	case "status": return status(d);
	case "hint":
		if (!action(d, "hint").enabled) { return [dim(t("No guidance available."))]; }
		call("hint");
		return [dim(t("Guidance requested."))];
	case "takeback":
		if (!action(d, "takeback").enabled) { return [[t("Reversal not permitted."), "hot"]]; }
		call("takeback");
		return [dim((d.offers || {}).takeback === "incoming" ? t("Reversal granted.") : t("Reversal requested."))];
	case "draw":
		if (d.over) { return [CLOSED]; }
		if (!action(d, "draw").enabled) { return [dim(t("Terms not available."))]; }
		if ((d.offers || {}).draw === "incoming") { call("draw"); return [dim(t("Terms accepted."))]; }
		if (pending !== "draw") { st.confirm = "draw"; return [[t("Propose a draw? Type draw again to confirm."), "hot"]]; }
		call("draw");
		return [dim(t("Terms sent."))];
	case "resign":
		if (freeBoard(d)) { return [dim(t("Not available."))]; } // A PUZZLE OR THE ANALYSIS BOARD: NO GAME TO END
		if (d.over) { return [CLOSED]; }
		if (d.watching) { return [WATCHING]; }
		if (pending !== "resign") { st.confirm = "resign"; return [[t("End the session? Type resign again to confirm."), "hot"]]; }
		call("forfeit");
		return [];
	case "init":
		if (freeBoard(d)) { return [dim(t("Not available."))]; }
		if (!d.over) { return [d.watching ? WATCHING : dim(t("Session open. Type resign first."))]; }
		if (!action(d, "restart").enabled) { return [dim(t("Not available."))]; }
		call("restart");
		return d.ai ? [] : [dim(t("Rematch requested."))];
	case "flip":
		st.flipped = !st.flipped;
		return boardLines(d.fen, st.flipped);
	case "clock":
		// shortcut: the app has no timed games, read the clocks here when it does
		return [dim(t("No clock in this session."))];
	case "whoami": return [[d.signedIn ? t("{name} [clearance: standard]", { name: whoOf(d) }) : t("GUEST [clearance: none]"), "ink"]];
	case "clear": call("clear"); return [];
	case "explorer": case "log": case "mail": case "systems": // THE COMMANDS NAMED FOR A WINDOW
		if (!available(cmd, d)) { return [dim(t("Not available."))]; } // EXPLORER, OFF ITS PAGES
		call("screen", cmd);
		return [];
	case "exit": call("exit"); return [];
	default: return [UNKNOWN];
	}
}
