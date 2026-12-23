/*
 *  tree.js  --  chess frontend
 *	Analysis Tree (#574)
 *	The analysis board's moves with their side lines. A position (replay/positions.js) also holds its children: the positions its moves
 *	lead to, the first is the main one. A line (freeboard/line.js) is one way through the tree from the start: up to the position shown it
 *	is the moves that led there, after it always the main ones, so stepping back out of a side line goes on along the main line.
 *	No page state, nothing here changes a tree in place: a new move makes a new one (grow)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { buildPositions } = require("../replay/positions.js");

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
 * @description The position a move leads to: the one already in the tree when the move was played there before, else a new one that isn't in it yet
 * @param  {[object]} position [one of the tree's]
 * @param  {[string|object]} move [SAN, or { from, to, promotion }]
 * @return {[object]} position [throws when the move isn't legal there]
 */
function after(position, move) {
	const [, built] = buildPositions([move], position.fen, position.facing); // chess.js THROWS ON AN ILLEGAL MOVE
	return position.children.find((child) => child.move.san === built.move.san) || { ...built, children: [] };
}

/**
 * @description Adds a position after the last of these: the main one when it's the first there, else a side line's. The positions on the way
 * are copies, the old tree stays as it was
 * @param  {[array]} path [positions from the start]
 * @param  {[object]} added [a new one from after()]
 * @return {[object]} line [showing it]
 */
function grow(path, added) {
	const grown = [added];
	for (let i = path.length - 1; i >= 0; i--) {
		const child = grown[0];
		const { children } = path[i];
		grown.unshift({ ...path[i], children: i === path.length - 1 ? [...children, child] : children.map((old) => old === path[i + 1] ? child : old) });
	}
	return lineAt(grown);
}

module.exports = { chain, mainLine, lineAt, settle, lineTo, after, grow };
