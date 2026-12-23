/*
 *  treeRows.js  --  chess frontend
 *	Analysis Tree Rows (#574)
 *	The analysis board's moves for the move list (movelist/index.js): the main line in numbered pairs & under each pair a row for every
 *	side line that starts there, its own side lines after it. No page state
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { moveRows } = require("../movelist/rows.js");
const { moveLabel } = require("../replay/positions.js"); // "8. Nf3", "8... Nxe4"
const { mainLine } = require("./tree.js");

/**
 * @description The tree as rows
 * @param  {[object]} line [freeboard/line.js]
 * @return {[array]} rows [{ number, cells } for a pair, { level, cells } for a side line (level 1 is off the main line, 2 off one of those), cells:
 * { text, ply, position }: ply is its place on the line when it's on it, null when it isn't; both are left out for a blank cell]
 */
function treeRows({ positions }) {
	const plies = new Map(positions.map((position, i) => [position, i]));
	const cell = (position, text) => ({ text, position, ply: plies.get(position) ?? null });
	const main = mainLine(positions[0]);
	const rows = [];

	function addSides(from, level) { // EVERY MOVE BUT THE MAIN ONE FROM A POSITION
		for (const side of from.children.slice(1)) {
			const line = mainLine(side);
			rows.push({
				level,
				cells: line.map(function (position, i) {
					const numbered = i === 0 || position.move.color === "w"; // "8... Nf6 9. O-O Be7"
					return cell(position, numbered ? moveLabel([i ? line[i - 1] : from, position], 1) : position.move.san);
				}),
			});
			for (const position of line) { addSides(position, level + 1); }
		}
	}

	for (const row of moveRows(main.slice(1).map((position) => position.move.san), main[0].fen)) {
		const { number, white, black, whitePly, blackPly } = row;
		rows.push({ number, cells: [whitePly ? cell(main[whitePly], white) : { text: white }, blackPly ? cell(main[blackPly], black) : { text: black }] });
		for (const ply of [whitePly, blackPly]) { if (ply) { addSides(main[ply - 1], 1); } }
	}
	return rows;
}

module.exports = { treeRows };
