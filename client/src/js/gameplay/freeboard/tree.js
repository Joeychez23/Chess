/*
 *  tree.js  --  chess frontend
 *	Analysis Tree (#574)
 *	The analysis board's moves with their side lines. A position (replay/positions.js) also holds its children: the positions its moves
 *	lead to, the first is the main one. A line (freeboard/line.js) is one way through the tree from the start: up to the position shown it
 *	is the moves that led there, after it always the main ones, so stepping back out of a side line goes on along the main line.
 *	No page state, a tree is never changed in place once it's on the board
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { buildPositions } = require("../replay/positions.js");

const HEADERS = /^(?:\s*\[\s*\w+\s+"[^"]*"\s*\])*/; // A PGN'S [Name "value"] LINES
const COMMENTS = /\{[^}]*\}|;[^\n]*|\$\d+/g; // & "$1" MARKS
const TOKENS = /[()]|[^\s()]+/g;
const NOT_A_MOVE = /^(?:[\d.]*|1-0|0-1|1\/2-1\/2|\*)$/; // A MOVE NUMBER, "..." OR THE RESULT

/* ---------------------------------------------------------------- */
// Lines
/* ---------------------------------------------------------------- */
/**
 * @description Links a game's positions into a tree with no side lines
 * @param  {[array]} positions [replay/positions.js buildPositions()]
 * @return {[array]} positions [the same ones, each with its children]
 */
function chain(positions) {
	positions.forEach(function (position, i) { position.children = positions.slice(i + 1, i + 2); });
	return positions;
}

/**
 * @description A position & the main moves after it
 * @param  {[object]} from
 * @return {[array]} positions
 */
function mainLine(from) {
	const positions = [from];
	for (let next = from.children[0]; next; next = next.children[0]) { positions.push(next); }
	return positions;
}

/**
 * @description The line that shows the last of these positions
 * @param  {[array]} path [positions from the start, each one a child of the one before]
 * @return {[object]} line [{ positions, index }]
 */
function lineAt(path) {
	return { positions: [...path.slice(0, -1), ...mainLine(path.at(-1))], index: path.length - 1 };
}

/**
 * @description The line after a step: stepped back out of a side line, the moves after it are the main ones again
 * @param  {[object]} line
 * @return {[object]} line [the same object when they already are]
 */
function settle(line) {
	const { positions, index } = line;
	const settled = positions.slice(index).every((position, i) => position.children[0] === positions[index + i + 1]);
	return settled ? line : lineAt(positions.slice(0, index + 1));
}

/**
 * @description The line that shows a position anywhere in the tree
 * @param  {[object]} line
 * @param  {[object]} position [one of the tree's]
 * @return {[object]} line
 */
function lineTo(line, position) {
	const parents = new Map();
	const todo = [line.positions[0]];
	while (todo.length) {
		const parent = todo.pop();
		for (const child of parent.children) { parents.set(child, parent); todo.push(child); }
	}
	const path = [];
	for (let at = position; at; at = parents.get(at)) { path.unshift(at); }
	return lineAt(path);
}

/* ---------------------------------------------------------------- */
// Growing
/* ---------------------------------------------------------------- */
/**
 * @description Adds a position after the last of these: the main one when it's the first there, else a side line's. The positions on the way
 * are copies, the old tree stays as it was
 * @param  {[array]} path [positions from the start]
 * @param  {[object]} added [from buildPositions, without children]
 * @return {[object]} line [showing it]
 */
function grow(path, added) {
	const grown = [{ ...added, children: [] }];
	for (let i = path.length - 1; i >= 0; i--) {
		const child = grown[0];
		const { children } = path[i];
		grown.unshift({ ...path[i], children: i === path.length - 1 ? [...children, child] : children.map((old) => old === path[i + 1] ? child : old) });
	}
	return lineAt(grown);
}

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
 * @description Puts a PGN's side lines on the tree its main moves made. chess.js reads the main moves only (chess.js 1.4 drops the rest), but it
 * has checked the text's grammar. A side line stops at a move that isn't legal, or that would go on from the game's last one
 * @param  {[object]} root [the main line's start: only here, before it's on the board, is a tree changed in place]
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
		let added;
		try { added = buildPositions([san], at.fen, at.facing)[1]; } catch { return null; } // chess.js THROWS ON AN ILLEGAL MOVE
		const known = at.children.find((child) => child.move.san === added.move.san);
		if (!known) { at.children.push({ ...added, children: [] }); }
		return known || at.children.at(-1);
	}
	for (const [token] of pgn.replace(HEADERS, "").matchAll(TOKENS)) {
		if (token === "(") {
			open.push({ at, before });
			at = before;
			before = null;
		} else if (token === ")") {
			({ at, before } = open.pop());
		} else {
			if (NOT_A_MOVE.test(token)) { continue; }
			before = at;
			at = at && play(token.replace(/^\d+\.+/, "").replace(/[!?]+$/, "").replace(/^0-0(-0)?/, (zeros) => zeros.replaceAll("0", "O"))); // "4.0-0!" IS ONE TOKEN
		}
	}
}

module.exports = { chain, mainLine, lineAt, settle, lineTo, grow, withoutComments, addSideLines };
