/*
 *  page.js  --  chess frontend
 *	Opening Explorer on a Page (#93)
 *	Puts the explorer panel (explorer/index.js) on the play page's elements, for the analysis board (/analysis) & the replay
 *	(/replay/:gameId). followLine keeps the panel on the analysis board's line (sameLine & createLineToken say when it is still the one
 *	the panel knows), replayClicks says what a click does on a replay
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
 * @description The analysis board's line-change handler: the panel shows the line's position, with a new token on a new line (it forgets
 * where the old one ran out of games)
 * @param  {[object]} panel [startExplorer()]
 * @return {[function]} [({ positions, index }) -> nothing]
 */
function followLine(panel) {
	const lineToken = createLineToken();
	return function ({ positions, index }) {
		panel.show({ fen: positions[index].fen, index, line: lineToken(positions) });
	};
}

/**
 * @description The panel's clicks on a replay: the game's own next move steps forward, no other move can be played
 * @param  {[object]} options [{ positionAt(i): replay/positions.js, undefined past the end, sliding(): is a step still sliding?, forward(): one step }]
 * @return {[object]} { onPlay, canPlay } [startExplorer's]
 */
function replayClicks({ positionAt, sliding, forward }) {
	return {
		onPlay: function () { if (!sliding()) { forward(); } }, // THE ROWS ARE STILL THE POSITION'S A STEP IS LEAVING: WHILE ONE SLIDES BACK A CLICK WOULD JUMP TWO AHEAD
		canPlay: function (move, position) {
			const next = positionAt(position.index + 1)?.move;
			return Boolean(next) && next.from === move.from && next.to === move.to && (next.promotion || undefined) === move.promotion;
		},
	};
}

/**
 * @description Shows the explorer box & starts its panel
 * @param  {[object]} options [{ onPlay(move), canPlay(move, position), playedText }: explorer/index.js]
 * @return {[object]} panel [{ show({ fen, index, line }), stop(), start() }]
 */
function startExplorer({ onPlay, canPlay, playedText }) {
	// REQUIRED HERE: THEY ONLY LOAD IN THE BROWSER, THE TESTS LOAD THIS FILE
	const { game } = require("../state/index.js");
	const { t, tn } = require("../../i18n/index.js");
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
		tn,
		onPlay,
		canPlay,
		playedText,
	});
	box.hidden = false;
	require("../movelist/folds.js").rememberOpen(box, "FOLD_EXPLORER"); // OPEN OR CLOSED AS THE PLAYER LEFT IT, AFTER THE PANEL'S toggle LISTENER SO AN OPEN BOX LOADS
	window.addEventListener("pagehide", panel.stop); // NO REQUEST IS LEFT ASKING ONCE THE PAGE IS GONE
	window.addEventListener("pageshow", panel.start); // BACK FROM THE BROWSER'S CACHE: THE POSITION SHOWN IS DRAWN AGAIN
	return panel;
}

module.exports = { sameLine, createLineToken, followLine, replayClicks, startExplorer };
