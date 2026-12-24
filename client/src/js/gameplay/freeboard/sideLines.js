/*
 *  sideLines.js  --  chess frontend
 *	PGN Side Lines (#574)
 *	Reads the side lines of a pasted PGN, "1. e4 e5 (1... c5 2. Nf3)", into the tree its main moves made (freeboard/tree.js): chess.js reads
 *	only the main ones. No page state. The one place that changes a tree in place, before it's on the board
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { mainLine, after } = require("./tree.js");

const HEADERS = /^(?:\s*\[\s*\w+\s+"[^"]*"\s*\])*/; // A PGN'S [Name "value"] LINES
const COMMENTS = /\{[^}]*\}|;[^\n]*|\$\d+/g; // & "$1" MARKS
const TOKENS = /[()]|[^\s()]+/g;
const NOT_A_MOVE = /^(?:[\d.]*|1-0|0-1|1\/2-1\/2|\*)$/; // A MOVE NUMBER, "..." OR THE RESULT

/* ---------------------------------------------------------------- */
// Text
/* ---------------------------------------------------------------- */
/**
 * @description A PGN without its comments & marks: the board shows none, & chess.js 1.4 refuses one right before or after a side line
 * @param  {[string]} pgn
 * @return {[string]} pgn
 */
function withoutComments(pgn) {
	const [headers] = pgn.match(HEADERS);
	return headers + pgn.slice(headers.length).replace(COMMENTS, " ").replace(/\(\s*\)/g, " "); // A SIDE LINE THAT WAS ONLY A COMMENT GOES TOO
}

/**
 * @description The move in a piece of a PGN's text, without its number & marks: "4.0-0!" is one piece, its move is "O-O"
 * @param  {[string]} token [no spaces or brackets in it]
 * @return {[string]} san [not checked, null for a move number, "..." or the result]
 */
function sanOf(token) {
	if (NOT_A_MOVE.test(token)) { return null; }
	return token.replace(/^\d+\.+/, "").replace(/[!?]+$/, "").replace(/^0-0(-0)?/, (zeros) => zeros.replaceAll("0", "O"));
}

/* ---------------------------------------------------------------- */
// Tree
/* ---------------------------------------------------------------- */
/**
 * @description Puts a PGN's side lines on the tree its main moves made. chess.js reads the main moves only (chess.js 1.4 drops the rest), but it
 * has checked the text's grammar. A side line stops at a move that isn't legal, or that would go on from the game's last one
 * @param  {[object]} root [the main line's start, not on the board yet: its tree is changed in place]
 * @param  {[string]} pgn [from withoutComments]
 */
function addSideLines(root, pgn) {
	let at = root; // null: NOTHING CAN BE PLAYED UNTIL THE SIDE LINE ENDS
	let before = null; // THE POSITION at'S MOVE WAS PLAYED FROM: A SIDE LINE STARTS THERE
	const open = [];
	const end = mainLine(root).at(-1);
	function play(san) {
		if (!open.length) { return at.children[0]; }
		if (at === end) { return null; } // A SIDE LINE GOING ON FROM THE LAST MOVE WOULD MAKE THE GAME LONGER
		let next;
		try { next = after(at, san); } catch { return null; } // NOT LEGAL THERE
		if (!at.children.includes(next)) { at.children.push(next); }
		return next;
	}
	for (const [token] of pgn.replace(HEADERS, "").matchAll(TOKENS)) {
		if (token === "(") {
			open.push({ at, before });
			at = before;
			before = null;
		} else if (token === ")") {
			({ at, before } = open.pop());
		} else {
			const san = sanOf(token);
			if (san === null) { continue; }
			before = at;
			at = at && play(san);
		}
	}
}

module.exports = { withoutComments, addSideLines };
