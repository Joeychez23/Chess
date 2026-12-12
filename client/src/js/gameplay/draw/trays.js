/*
 *  trays.js  --  chess frontend
 *	Trays
 *	How far a taken-piece tray row is drawn below its row (trayNudge): the trays (draw/taken.js), the restart slide (gameplay/animate),
 *	the move list's placement & the picker's clicks (gameplay/input) all read it. Requires only the shared state, so none of them
 *	loads gameplay/animate for it
 *
 */

const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE

/**
 * @description How far a tray row is drawn below its row, in squares. A narrow screen's bottom tray (row 9) would cover the
 * file letters on the board's border. Only the drawing moves, clicks still use the row
 * @param  {[number]} row [tray row]
 * @return {[number]} nudge [squares down]
 */
function trayNudge(row) {
	return !game.widthGreater && row === 9 ? 0.2 : 0;
}

module.exports = { trayNudge };
