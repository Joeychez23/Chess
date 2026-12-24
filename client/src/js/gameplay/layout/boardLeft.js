/*
 *  boardLeft.js  --  chess frontend
 *	Board on the Left
 *	The 2D landscape layout from 480px wide (MIN_PAGE): the board sits on the screen's left, the eval bar on its right edge & the side panel
 *	takes the rest of the width (260px to 720px, two columns from 500px). An ultrawide's width past that is split on both sides, with the
 *	table's props where they fit (propSpots). When that would make the board smaller than the sheet mode's
 *	(the board centred, the panel as the peek sheet at the bottom) the sheet mode wins. No DOM: layout/index.js sizes the page with it
 *
 */

const MARGIN = 12; // SPACE BETWEEN THE WINDOW'S EDGE & THE BOARD OR THE PANEL (PX)
const PANEL_MIN = 260; // THE PANEL SHRINKS TO THIS (movelist MIN_WIDTH) BEFORE THE BOARD GIVES UP WIDTH (JOE, 2026-12-09)
const PANEL_MAX = 720; // THE PANEL IS NEVER WIDER: AN ULTRAWIDE'S SPARE TABLE GOES ON BOTH SIDES (JOE, 2026-12-24)
const TWO_COLUMNS = 500; // FROM THIS PANEL WIDTH THE MOVES & THE CHAT SIT SIDE BY SIDE
const MIN_PAGE = 480; // THE SIDE PANEL NEEDS A LANDSCAPE PAGE THIS WIDE (ITS 260PX & A BOARD). WAS 660 WHILE THE PANEL'S LEAST WAS 300: A LANDSCAPE PAGE UNDER IT GOT THE SHEET EVEN WHERE THE SIDE PANEL'S BOARD WAS BIGGER
const MIN_SHEET = 480; // FROM HERE UP TO WIDE_PAGE A PAGE THAT ISN'T LANDSCAPE GETS THE SHEET LAYOUT: THE OLD ONE LEAVES ITS BOARD SMALL THERE. A PHONE'S BOARD ALREADY FILLS ITS WIDTH
const WIDE_PAGE = 800; // A PORTRAIT PAGE THIS WIDE (A TABLET) KEEPS THE OLD LAYOUT, ITS PANEL FITS UNDER THE BOARD
const EVAL_ROOM = 20; // THE EVAL BAR'S ROOM BETWEEN THE BOARD & THE PANEL (state/index.js EVAL_BAR_ROOM)
const EVAL_GAP = 6; // FROM THE BOARD'S RIGHT EDGE TO THE EVAL BAR
const PANEL_GAP = 4; // FROM THE EVAL BAR'S ROOM TO THE PANEL
const PEEK = 96; // THE SHEET'S PEEK HEIGHT (css/peekSheet.css --panel-peek)
const PROP_SQUARES = 2.2; // THE WIDEST PROP, THE CUP ON ITS SAUCER WITH ITS SHADOW, IN BOARD SQUARES (css/tableProps.css)
const PROP_GAP = 8; // CLEAR TABLE ON EACH SIDE OF IT (PX)

/**
 * @description Does this page get the board-on-the-left layout: 2D, landscape (wider than tall) & at least MIN_PAGE wide
 * @param  {[number]} cw [the usable area's width: the safe area (under the top bar, above the replay bar)]
 * @param  {[number]} ch [the usable area's height, the peek sheet's room NOT taken off (boardMode decides whether it shows)]
 * @param  {[boolean]} is3D [the 3D board is on]
 * @return {[boolean]}
 */
function wantsBoardLeft(cw, ch, is3D) {
	return !is3D && cw > ch && cw >= MIN_PAGE;
}

/**
 * @description Where the board, the eval bar & the panel go. The height sizes the 11:9 board unless the panel would drop under PANEL_MIN.
 * Once the panel is at PANEL_MAX the width left over is halved on both sides, so the three stay centred
 * @param  {[number]} left [the safe area's left inset]
 * @param  {[number]} top [the safe area's top inset]
 * @param  {[number]} cw [the safe area's width]
 * @param  {[number]} ch [the safe area's height]
 * @return {[object]} { board: { x, y, width, height }, panel: { left, top, width, height }, evalLeft, twoColumns }
 */
function boardLeftRects(left, top, cw, ch) {
	const width = Math.min((ch - 2 * MARGIN) * 11 / 9, cw - 2 * MARGIN - EVAL_ROOM - MARGIN - PANEL_MIN);
	const height = width * 9 / 11; // THE BOARD IMAGE IS 11:9 (WIDE)
	const room = cw - 2 * MARGIN - width - EVAL_ROOM - PANEL_GAP; // WHAT THE BOARD & THE EVAL BAR LEAVE THE PANEL
	const panelWidth = Math.min(PANEL_MAX, room);
	const board = { x: left + MARGIN + (room - panelWidth) / 2, y: top + (ch - height) / 2, width, height };
	const panel = { left: board.x + width + EVAL_ROOM + PANEL_GAP, top: top + MARGIN, width: panelWidth, height: ch - 2 * MARGIN };
	return { board, panel, evalLeft: board.x + width + EVAL_GAP, twoColumns: panel.width >= TWO_COLUMNS };
}

/**
 * @description Where the table's props stand: the middle of the clear table left of the board & right of the panel (tableProps.js)
 * @param  {[object]} rects [boardLeftRects(...)]
 * @param  {[number]} left [the safe area's left inset]
 * @param  {[number]} cw [the safe area's width]
 * @param  {[number]} square [a board square's width: the props keep the pieces' scale]
 * @return {[object|null]} { square, leftMiddle, rightMiddle, top, height } [null: a side is too narrow for the widest prop]
 */
function propSpots({ board, panel }, left, cw, square) {
	const side = board.x - left; // THE SAME ON THE RIGHT: THE GROUP IS CENTRED
	if (side < PROP_SQUARES * square + 2 * PROP_GAP) { return null; }
	return { square, leftMiddle: left + side / 2, rightMiddle: left + cw - side / 2, top: panel.top, height: panel.height };
}

/**
 * @description The sheet mode's board: as big as the area above the peek allows, centred there. No bands above & below it: the clocks are
 * in the sheet's peek & the taken pieces in its player rows (layout/dock.js). The eval bar keeps its room on the board's left, mirrored on the right
 * @param  {[number]} left [the safe area's left inset]
 * @param  {[number]} top [the safe area's top inset]
 * @param  {[number]} cw [the usable area's width]
 * @param  {[number]} ch [the usable area's height WITHOUT the peek taken off]
 * @return {[object]} { x, y, width, height }
 */
function sheetBoard(left, top, cw, ch) {
	const height = Math.min(ch - PEEK - 2 * MARGIN, (cw - 2 * EVAL_ROOM) * 9 / 11); // THE WINDOW'S WIDTH BUT FOR THE EVAL BAR'S ROOM
	const width = height * 11 / 9; // THE BOARD IMAGE IS 11:9 (WIDE)
	return { x: left + (cw - width) / 2, y: top + (ch - PEEK - height) / 2, width, height };
}

/**
 * @description Which layout a page gets: "classic" (3D, a phone, a portrait tablet, a page without the sheet: the old one), "left" (the board on the left, the side
 * panel) or "sheet" (the board centred, the panel as the peek sheet). The bigger board wins between the last two (JOE, 2026-12-09), a tie goes to "left"
 * @param  {[number]} cw [the usable area's width]
 * @param  {[number]} ch [the usable area's height, the peek sheet's room NOT taken off]
 * @param  {[boolean]} is3D [the 3D board is on]
 * @param  {[boolean]} canPeek [the page has the peek sheet (body.panelPeek: /puzzles, /analysis, a game & a replay)]
 * @return {[string]} "classic", "left" or "sheet"
 */
function boardMode(cw, ch, is3D, canPeek) {
	if (is3D) { return "classic"; }
	if (!wantsBoardLeft(cw, ch, is3D)) { return canPeek && cw >= MIN_SHEET && cw < WIDE_PAGE ? "sheet" : "classic"; } // NOT LANDSCAPE, OR TOO NARROW FOR THE SIDE PANEL
	return canPeek && sheetBoard(0, 0, cw, ch).width > boardLeftRects(0, 0, cw, ch).board.width ? "sheet" : "left";
}

module.exports = { EVAL_ROOM, MARGIN, PANEL_MIN, PANEL_MAX, TWO_COLUMNS, MIN_PAGE, PEEK, MIN_SHEET, WIDE_PAGE, wantsBoardLeft, boardLeftRects, propSpots, sheetBoard, boardMode };
