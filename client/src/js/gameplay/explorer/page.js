/*
 *  page.js  --  chess frontend
 *	Opening Explorer on a Page (#93)
 *	Puts the explorer panel (explorer/index.js) on the play page's elements, for the analysis board (/analysis) & the replay
 *	(/replay/:gameId). sameLine & createLineToken say when the analysis board's line is still the one the panel knows
 *
 */

/**
 * @description Is a new line the old one so far: every position both have is the same? Moves added at the end keep it, a new move in the
 * middle doesn't (the panel forgets where the old line ran out of games)
 * @param  {[array]} before [the old line's positions, null at first]
 * @param  {[array]} after [the new line's positions]
 * @return {[boolean]}
 */
function sameLine(before, after) {
	if (!before) { return false; }
	const shared = Math.min(before.length, after.length);
	for (let i = 0; i < shared; i++) {
		if (before[i].fen !== after[i].fen) { return false; }
	}
	return true;
}

/**
 * @description The analysis board's line token for the panel (explorer/index.js show's line): the same object while the line only grows
 * or is stepped through, a new one when a move is played from the middle. Compared with the LAST line seen, not the first
 * @return {[function]} [positions -> token]
 */
function createLineToken() {
	let last = null;
	let token = {};
	return function (positions) {
		if (last && !sameLine(last, positions)) { token = {}; }
		last = positions;
		return token;
	};
}

/**
 * @description Shows the explorer box & starts its panel
 * @param  {[object]} options [{ onPlay(move), canPlay(move, position) }: explorer/index.js]
 * @return {[object]} panel [{ show({ fen, index, line }), stop() }]
 */
function startExplorer({ onPlay, canPlay }) {
	// REQUIRED HERE: THEY ONLY LOAD IN THE BROWSER, THE TESTS LOAD THIS FILE
	const { game } = require("../state/index.js");
	const { t } = require("../../i18n/index.js");
	const { getExplorer } = require("../validate/index.js");
	const { createExplorerPanel } = require("./index.js");
	const box = document.getElementById("explorerBox");
	const panel = createExplorerPanel({
		get: function (fen, db) { return getExplorer(game.GAME_URL, fen, db); },
		elements: {
			box,
			lichess: document.getElementById("explorerLichess"),
			masters: document.getElementById("explorerMasters"),
			opening: document.getElementById("explorerOpening"),
			status: document.getElementById("explorerStatus"),
			rows: document.getElementById("explorerRows"),
		},
		t,
		createElement: function (tag) { return document.createElement(tag); },
		onPlay,
		canPlay,
		setTimer: function (run, ms) { return setTimeout(run, ms); },
		clearTimer: function (id) { clearTimeout(id); },
	});
	box.hidden = false;
	require("../movelist/folds.js").rememberOpen(box, "FOLD_EXPLORER"); // OPEN OR CLOSED AS THE PLAYER LEFT IT, AFTER THE PANEL'S toggle LISTENER SO AN OPEN BOX LOADS
	window.addEventListener("pagehide", panel.stop); // NO REQUEST IS LEFT ASKING ONCE THE PAGE IS GONE
	return panel;
}

module.exports = { sameLine, createLineToken, startExplorer };
