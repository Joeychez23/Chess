/*
 *  index.js  --  chess frontend
 *	Move List
 *	The panel of the game's moves (#moveList on the play page), numbered in pairs & scrolled to the newest. It starts from the
 *	saved moves when a game loads (setMoves) & gets each new one as it's played (addMove), only GET /game/:gameId sends the whole list.
 *	renderBoard() places it (placeMoveList) in the free space next to the board or under the bottom tray, it's HTML over the canvas.
 *	Keyboard: opening it with a key moves focus to the newest move, Up, Down, Home & End move between the rows, Up or Down past the ends goes back to the toggle, Escape closes it & gives focus to the toggle, Left & Right leave the panel (pages/utils/nav.js)
 *	Friend games with chat (#107): a second tab, Chat, shows the chat pane in the same panel (chat/index.js fills it). The toggle is the Moves tab & keeps the
 *	collapse. With no room next to the board the chat opens as a sheet along the page's bottom instead (setSheet, from the menu's Chat item)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game, EVAL_BAR_ROOM } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE SPACE THE EVALUATION BAR TAKES NEXT TO THE BOARD
const { barInsets } = require("../layout/bars.js"); // THE BOARD PAGES' TOP BAR & THE PHONE'S TAB BAR (0 IN 3D)
const { trayNudge } = require("../animate/index.js"); // HOW FAR THE BOTTOM TRAY SITS DOWN
const { moveRows, pairCells } = require("./rows.js"); // THE NUMBERED ROWS & EACH MOVE'S PLY, & A PAIR AS CELLS
const { peekSheet, peekWanted, relayout, movesPeek } = require("./peekSheet.js"); // THE PHONE'S PEEK SHEET (body.panelPeek: /puzzles, /analysis, A GAME & A REPLAY), & WHEN THE CSS WANTS IT
const { TWO_COLUMNS } = require("../layout/boardLeft.js"); // THE PANEL WIDTH FROM WHICH THE BOARD-ON-THE-LEFT PANEL HAS TWO COLUMNS
const { chatOnScreen: chatShowing } = require("../chat/rules.js"); // IS THE CHAT ON SCREEN
const { itemForKey, arrowKey, typedIn } = require("../../pages/utils/nav.js"); // THE MENU'S ARROW KEYS, THE ROWS MOVE THE SAME WAY. A TEXT BOX (THE CHAT'S) KEEPS ITS KEYS
const { labelMark, labelName } = require("../review/view.js"); // THE GAME REVIEW'S MARK ("??") & NAME FOR A MOVE'S LABEL
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const panel = document.getElementById("moveList"); // THE PANEL
const toggleBtn = document.getElementById("moveListToggle"); // COLLAPSES & OPENS IT
const tablist = document.getElementById("moveListTablist"); // THE MOVES & CHAT TABS' ROW
const rowList = document.getElementById("moveListRows"); // THE NUMBERED ROWS, THIS PART SCROLLS
const opponentDisplay = document.getElementById("opponentDisplay"); // FRIEND GAMES: "vs Bob"
const botDisplay = document.getElementById("botDisplay"); // AI GAMES: THE BOT'S ROW, SHOWN ONCE GET /levels ANSWERS (bots/say.js)
const openingDisplay = document.getElementById("openingDisplay"); // THE GAME'S OPENING
const panelTitle = document.getElementById("panelTitle"); // THE PANEL'S NAME AT ITS TOP (setPanelTitle), NOT ON EVERY PAGE
const panelOpening = document.getElementById("panelOpening"); // THE OPENING AGAIN, IN THE PANEL'S HEAD, NOT ON EVERY PAGE
const gameInfo = document.getElementById("gameInfo"); // HOLDS THOSE TWO, THE PANEL STAYS ABOVE IT & LINES UP WITH ITS LEFT EDGE (16PX + THE PHONE'S NOTCH)
const chatTab = document.getElementById("chatTab"); // THE CHAT'S TAB, HIDDEN UNTIL chat/index.js STARTS IT
const chatPane = document.getElementById("chatPane"); // THE CHAT, THE OTHER TAB'S PANE
const chatInput = document.getElementById("chatInput"); // WHILE IT HAS FOCUS A PHONE'S KEYBOARD IS UP: THE PANEL STAYS PUT

const COLLAPSED_KEY = "MOVE_LIST"; // localStorage: "closed" WHEN THE PLAYER COLLAPSED IT, GUESTS TOO
const TOOL_COLLAPSED_KEY = "FOLD_MOVES"; // THE SAME ON /analysis & /puzzles, WHERE THE MOVES START CLOSED LIKE THE FOLDS UNDER THEM (folds.js): "open" ONCE THE PLAYER OPENED THEM
const GAP = 8; // SPACE BETWEEN THE PANEL & WHAT'S NEXT TO IT (PX)
const STATUS_HEIGHT = 72; // THE PANEL STARTS UNDER THE MESSAGE AREA ON THE SIDE (PX)
const MIN_WIDTH = 260; // UNDER THIS THE PANEL GOES INTO THE BOARD MENU (menu/tabs.js) (PX)
const KEEP_WIDTH = 1000; // FROM THIS PAGE WIDTH THE BOARD MOVES LEFT TO LEAVE THE PANEL MIN_WIDTH BESIDE IT (boardBeside) (PX)
const EDGE = 16; // #gameInfo's LEFT EDGE (style.css): THE BOARD KEEPS THIS ROOM ON ITS LEFT, THE PANEL THE SAME ON ITS RIGHT (PX)
const WIDE_TRAY_ROOM = 0.31; // A WIDE SCREEN'S TRAYS (draw/taken.js, COLUMNS -2 TO -4) REACH THIS SHARE OF THE BOARD IMAGE'S WIDTH PAST ITS LEFT EDGE: 3.9 SQUARES OF ART, LESS THE 0.9 OF FRAME (A SQUARE IS 0.103 OF THE IMAGE)
const MIN_HEIGHT = 140; // ROOM FOR THE HEAD (TITLE OR TABS, ~63), THE MOVES LABEL (44) & A ROW: SHORTER, THE PANEL GOES INTO THE BOARD MENU (PX)
const MOVE_KEYS = ["ArrowUp", "ArrowDown", "Home", "End"]; // THE KEYS THAT MOVE BETWEEN THE ROWS

let moves = []; // THE GAME'S SAN MOVES
let startFen = null; // A SET POSITION'S FEN, null = THE STANDARD POSITION
let placedFor = null; // THE BOARD SIZE THE PANEL WAS LAST PLACED FOR
let currentPly = null; // THE REPLAY'S MOVE ON THE BOARD (setCurrentPly), null IN A LIVE GAME & AT THE START
let selectMove = null; // THE REPLAY'S JUMP TO A MOVE (onMoveSelect), null IN A LIVE GAME
let opening = null; // THE GAME'S OPENING { eco, name } (showOpening), THE 3D ROOM'S MONITOR SHOWS IT TOO
let placedWidth = null; // THE PAGE WIDTH THE PANEL WAS LAST PLACED FOR
let sheet = false; // THE CHAT IS OPEN AS A SHEET ALONG THE PAGE'S BOTTOM (setSheet)
let hiddenBeforeSheet = true; // THE PANEL'S hidden BEFORE THE SHEET OPENED, PUT BACK WHEN IT CLOSES
let inMenu = false; // THE PANEL IS THE BOARD MENU'S FIRST TAB (setInMenu, gameplay/menu/tabs.js)
let hiddenBeforeMenu = true; // THE PANEL'S hidden BEFORE IT WENT INTO THE MENU, PUT BACK WHEN IT LEAVES
let outOfRoom = false; // THE LAST PLACING FOUND NO ROOM & HID THE PANEL (panelOutOfRoom)
let leftPlaced = false; // THE PANEL HOLDS THE BOARD ON THE LEFT'S RECT (placeMoveList), ITS LEAVING CLEARS THE HEIGHT & TWO COLUMNS
let standInFor = null; // THE WINDOW SIZE ("w,h") WHERE A body.panelPeek PAGE FOUND NO ROOM & THE PEEK SHEET STANDS IN (body.peekFallback)
let chatOpened = null; // chat/index.js: THE CHAT PANE CAME ON SCREEN (IT MARKS THE MESSAGES SEEN)
let treeRows = null; // THE ANALYSIS BOARD'S ROWS WITH ITS SIDE LINES (setMoves), null: THE ROWS ARE moves
let sides = []; // THE POSITIONS BEHIND THE CELLS THAT AREN'T ON THE LINE SHOWN, BY THEIR data-side
let selectSide = null; // THE ANALYSIS BOARD'S JUMP TO ONE OF THEM (onSideSelect)
let labels = []; // THE GAME REVIEW'S LABEL FOR EACH MOVE (setMoveLabels), labels[ply - 1], [] = NO REVIEW

/* ---------------------------------------------------------------- */
// Moves
/* ---------------------------------------------------------------- */
/**
 * @description Scrolls to the newest move
 */
function scrollToNewest() {
	rowList.scrollTop = rowList.scrollHeight;
}

/**
 * @description A move's cell: its text, where a click on it goes & the game review's label
 * @param  {[object]} cell [{ text, ply, position }: ply is its place on the line shown, position where it leads when it's on another line, neither for a blank cell]
 * @return {[element]} span
 */
function moveCell({ text, ply, position }) {
	const cell = document.createElement("span");
	cell.textContent = text;
	if (ply) { cell.dataset.ply = ply; } // THE REPLAY HIGHLIGHTS IT & JUMPS TO IT
	else if (position) { cell.dataset.side = sides.push(position) - 1; } // ON ANOTHER LINE: THE ANALYSIS BOARD JUMPS TO IT
	const label = ply && labels[ply - 1];
	if (!label) { return cell; }
	cell.dataset.label = label;
	const mark = labelMark(label);
	const name = labelName(label) && t(labelName(label));
	if (mark) { cell.dataset.mark = mark; cell.title = name; } // "best" HAS NO MARK, ONLY ITS LABEL
	if (name) { // A SCREEN READER HEARS THE LABEL: THE MARK IS ONLY CSS & A title ISN'T READ
		const said = document.createElement("span");
		said.className = "srOnly";
		said.textContent = `, ${name}`;
		cell.append(said);
	}
	return cell;
}

/**
 * @description A row: its number, or the words a screen reader hears before a side line, then its moves
 * @param  {[object]} row [{ number, cells } for a pair, { level, cells } for a side line]
 * @return {[element]} li
 */
function rowItem(row) {
	const item = document.createElement("li");
	item.tabIndex = -1; // THE ARROW KEYS REACH IT, THE TAB KEY STILL SKIPS IT
	const lead = document.createElement("span");
	if (row.level) {
		item.className = "side";
		item.style.setProperty("--level", row.level);
		lead.className = "srOnly"; // THE INDENT SAYS IT ON SCREEN
		lead.textContent = `${t("Side line")}: `;
	} else {
		lead.textContent = `${row.number}.`;
	}
	item.append(lead, ...row.cells.map(moveCell));
	return item;
}

/**
 * @description Draws the rows. textContent, a move from the server is never read as HTML
 */
function renderRows() {
	const focusedRow = [...rowList.children].indexOf(document.activeElement); // REPLACING THE ROWS WOULD DROP FOCUS TO THE PAGE
	const pairs = moveRows(moves, startFen);
	const rows = treeRows || pairs.map(pairCells);
	sides = [];
	if (document.body.classList.contains("peekMoves")) { peekSheet().setText(movesPeek(pairs, t)); } // A GAME'S PEEK SHEET: "Moves" & THE LATEST ROW
	rowList.replaceChildren(...rows.map(rowItem));
	if (!treeRows) { scrollToNewest(); } // THE NEWEST MOVE OF A TREE CAN BE ANYWHERE: THE STEP THAT FOLLOWS SCROLLS TO IT
	if (currentPly) { setCurrentPly(currentPly); }
	if (focusedRow != -1) { (rowList.children[focusedRow] || rowList.lastElementChild || toggleBtn).focus(); } // A NEW GAME HAS FEWER ROWS
}

/**
 * @description A game loaded (a reload, Restart or Rematch): the list starts over from its saved moves
 * @param  {[array]} savedMoves [moves from GET /game/:gameId, missing when the game couldn't be loaded]
 * @param  {[string]} fen [the start position's FEN, blank = the standard position]
 * @param  {[array]} rows [the analysis board's rows with its side lines (freeboard/treeRows.js), the moves are the line shown]
 */
export function setMoves(savedMoves, fen, rows) {
	treeRows = rows || null;
	moves = [...(savedMoves || [])];
	startFen = fen || null;
	labels = []; // A NEW GAME HAS NO REVIEW YET
	renderRows();
}

/**
 * @description How many moves the list holds: the game's, as saved & played since (the game-over menu's Review link)
 * @return {[number]} plies
 */
export function moveCount() {
	return moves.length;
}

/**
 * @description The game review's labels on the moves (review/index.js)
 * @param  {[array]} next [labels[ply - 1] is that move's "best", "inaccuracy", "mistake", "blunder" or "", null or [] clears them]
 */
export function setMoveLabels(next) {
	labels = next || [];
	renderRows();
}

/**
 * @description A move was played & saved (the player's, the AI's or a friend's)
 * @param  {[string]} san [the move, from chess.js]
 */
export function addMove(san) {
	moves.push(san);
	renderRows();
}

/* ---------------------------------------------------------------- */
// Replay
/* ---------------------------------------------------------------- */
/**
 * @description Highlights the move on the replay's board & scrolls it into view
 * @param  {[number|null]} ply [the move's place in the game counting from 1, null clears it (the start)]
 */
export function setCurrentPly(ply) {
	currentPly = ply || null;
	for (const cell of rowList.querySelectorAll("[data-ply]")) {
		const current = Number(cell.dataset.ply) === currentPly;
		cell.classList.toggle("current", current);
		if (current) { cell.setAttribute("aria-current", "true"); cell.scrollIntoView({ block: "nearest" }); } // THE MOVE, NOT ITS ROW: A SIDE LINE'S CAN BE TALLER THAN THE LIST
		else { cell.removeAttribute("aria-current"); }
	}
}

/**
 * @description The analysis board's jump to a move that isn't on the line shown
 * @param  {[function]} handler [handler(position): the cell's, from the rows given to setMoves]
 */
export function onSideSelect(handler) {
	selectSide = handler;
}

/**
 * @description Goes to a cell's move: a ply of the line shown, or a move on another line
 * @param  {[element]} cell
 */
function pickCell(cell) {
	if (cell.dataset.side !== undefined) { selectSide?.(sides[cell.dataset.side]); }
	else { selectMove(Number(cell.dataset.ply)); }
}

/**
 * @description The replay's jump: a click on a move, or Enter or Space on a row (its last move, a side line's first), goes there. Live games never set one
 * @param  {[function]} handler [handler(ply)]
 */
export function onMoveSelect(handler) {
	selectMove = handler;
	rowList.addEventListener("click", function (e) {
		const cell = e.target.closest("[data-ply], [data-side]");
		if (!cell || !selectMove) { return; }
		e.stopPropagation(); // THE MENU STAYS AS IT IS (A CLICK AWAY CLOSES IT, pages/utils/nav.js)
		pickCell(cell);
	});
	rowList.addEventListener("keydown", function (e) {
		if ((e.key != "Enter" && e.key != " ") || !selectMove) { return; }
		const row = e.target.closest("li");
		const cells = row?.querySelectorAll("[data-ply], [data-side]");
		if (!cells?.length) { return; }
		e.preventDefault();
		pickCell(row.classList.contains("side") ? cells[0] : cells[cells.length - 1]); // A SIDE LINE IS STEPPED THROUGH FROM ITS START
	});
}

/* ---------------------------------------------------------------- */
// Collapse
/* ---------------------------------------------------------------- */
/**
 * @description Shows or hides the rows, the toggle stays
 * @param  {[boolean]} collapsed
 */
function setCollapsed(collapsed) {
	rowList.hidden = collapsed || !chatPane.hidden; // THE CHAT TAB'S PANE IS SHOWING: THE ROWS WAIT
	toggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
	if (!collapsed) { scrollToNewest(); } // HIDDEN ROWS CAN'T SCROLL
}

/**
 * @description Reads the saved collapsed setting when the game starts
 */
export function loadMoveList() {
	setCollapsed(savedCollapsed());
}

/**
 * @description The saved collapsed setting. Nothing saved: open in a game & a replay, closed on /analysis & /puzzles (game.freeBoard is both)
 * @return {[boolean]} collapsed
 */
function savedCollapsed() {
	try {
		return game.freeBoard ? localStorage.getItem(TOOL_COLLAPSED_KEY) != "open" : localStorage.getItem(COLLAPSED_KEY) == "closed";
	} catch { return game.freeBoard; } // STORAGE BLOCKED (PRIVATE MODE)
}

/**
 * @description Collapses or opens the panel & saves it
 * @param  {[boolean]} collapsed
 */
function saveCollapsed(collapsed) {
	setCollapsed(collapsed);
	try { localStorage.setItem(game.freeBoard ? TOOL_COLLAPSED_KEY : COLLAPSED_KEY, collapsed ? "closed" : "open"); } catch { } // NOT SAVED (PRIVATE MODE) -> ONLY UNTIL THE PAGE RELOADS
}

/**
 * @description The toggle. The click is stopped so the menu stays as it is (a click away closes it, pages/utils/nav.js). A key that opens it moves focus to the newest move
 */
function handleMoveListToggle(e) {
	e.stopPropagation();
	if (!chatPane.hidden) { return selectTab(false); } // ON THE CHAT TAB: BACK TO THE MOVES
	const collapsed = !rowList.hidden;
	saveCollapsed(collapsed);
	if (!collapsed && e.detail === 0) { rowList.lastElementChild?.focus(); } // A MOUSE OR FINGER'S CLICK COUNTS FROM 1
}

/**
 * @description Escape closes the open panel & gives focus to the toggle, stopped so an open menu stays as it is, unless the panel is in the menu. Up, Down, Home & End move between the rows
 */
function handlePanelKey(e) {
	if (rowList.hidden || typedIn(e.target)) { return; } // THE CHAT BOX'S LETTERS, ARROWS & ESCAPE ARE ITS OWN
	if (e.target.closest?.("#replayBar")) { return; } // THE STEP BAR DOCKED IN THE PANEL (/analysis & A REPLAY, layout/dock.js #panelSteps): ITS KEYS ARE THE REPLAY'S (replay/index.js)
	if (peekSheet().isActive() && !peekSheet().isOpen()) { return; } // THE CLOSED SHEET'S ROWS ARE HIDDEN: THE KEYS ARE THE PAGE'S, ESCAPE THE MENU'S
	const key = arrowKey(e); // W, A, S & D ARE THE ARROWS
	if ((key == "ArrowLeft" || key == "ArrowRight") && rowList.contains(document.activeElement)) { toggleBtn.focus(); } // THE PANEL'S STOP IS ITS TOGGLE, THE PAGE'S KEYS MOVE ON FROM THERE
	if (e.key == "Escape") {
		if (inMenu || peekSheet().isActive()) { return; } // IN THE BOARD MENU: ESCAPE CLOSES THE MENU (pages/utils/nav.js), ON THE PEEK SHEET: ITS handleKey CLOSES IT (peekSheet.js). THE ROWS STAY AS THEY ARE
		e.stopPropagation();
		toggleBtn.focus(); // BEFORE THE ROWS ARE HIDDEN, THAT WOULD DROP FOCUS TO THE PAGE
		saveCollapsed(true);
	} else if (MOVE_KEYS.includes(key) && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
		e.preventDefault();
		(itemForKey([...rowList.children], document.activeElement, key) || toggleBtn).focus(); // PAST EITHER END OF THE ROWS: BACK TO THE TOGGLE
	}
}

/**
 * @description Adds the panel's listeners, startGame (gameplay/index.js) calls this. Remote-only mode can't reach the panel
 */
export function addMoveListListeners() {
	toggleBtn.addEventListener("click", handleMoveListToggle);
	panel.addEventListener("keydown", handlePanelKey);
	tablist.addEventListener("keydown", handleTabKey);
	chatInput.addEventListener("blur", function () { game.refresh = true; }); // placeMoveList SKIPPED WHILE IT HAD FOCUS (THE PHONE'S KEYBOARD): PLACED AGAIN NOW
}

/* ---------------------------------------------------------------- */
// Chat Tab
/* ---------------------------------------------------------------- */
/**
 * @description Shows the moves or the chat. The Moves tab comes back as the player left it (the saved collapse), the collapse is only the Moves tab's
 * @param  {[boolean]} chat [true: the chat pane]
 */
function selectTab(chat) {
	chatPane.hidden = !chat;
	markTabs(chat);
	if (chat) {
		rowList.hidden = true;
		chatOpened?.();
	} else {
		setCollapsed(savedCollapsed());
	}
}

/**
 * @description Which tab is selected: only it is in the Tab order, the arrow keys reach the other (handleTabKey)
 * @param  {[boolean]} chat [true: the Chat tab]
 */
function markTabs(chat) {
	toggleBtn.setAttribute("aria-selected", String(!chat));
	chatTab.setAttribute("aria-selected", String(chat));
	toggleBtn.tabIndex = chat ? -1 : 0;
	chatTab.tabIndex = chat ? 0 : -1;
}

/**
 * @description The Moves & Chat titles are tabs only while the chat has its tab. Without it (an AI game, analysis, a replay) the toggle is a plain button that collapses the moves
 * @param  {[boolean]} on
 */
function setTabRoles(on) {
	const roles = [[tablist, "tablist"], [toggleBtn, "tab"]];
	if (!rowList.hasAttribute("data-title")) { roles.push([rowList, "tabpanel"]); } // IN TWO COLUMNS layout/dock.js MAKES THE ROWS A GROUP, & GIVES THEIR ROLE BACK FROM THE TOGGLE'S AFTER
	for (const [el, role] of roles) {
		if (on) { el.setAttribute("role", role); } else { el.removeAttribute("role"); }
	}
	if (on) { return markTabs(!chatPane.hidden); }
	toggleBtn.removeAttribute("aria-selected");
	toggleBtn.removeAttribute("tabindex");
}

/**
 * @description Left & Right on a tab select & focus the other (two tabs), stopped so the page's own Left & Right (pages/utils/nav.js, the replay's steps)
 * don't move too. Without the chat tab the toggle is a plain button: the keys go on to the panel & the page
 */
function handleTabKey(e) {
	if ((e.key != "ArrowLeft" && e.key != "ArrowRight") || chatTab.hidden) { return; }
	e.preventDefault();
	e.stopPropagation();
	const chat = e.target == toggleBtn;
	selectTab(chat);
	(chat ? chatTab : toggleBtn).focus();
}

/**
 * @description The Chat tab's click, stopped so the menu stays as it is (a click away closes it, pages/utils/nav.js)
 */
function handleChatTab(e) {
	e.stopPropagation();
	selectTab(true);
}

/**
 * @description Shows the Chat tab, chat/index.js calls this when a friend game's chat starts
 * @param  {[function]} onOpen [the chat pane came on screen]
 */
export function showChatTab(onOpen) {
	if (!chatOpened) { chatTab.addEventListener("click", handleChatTab); }
	chatOpened = onOpen;
	chatTab.hidden = false;
	setTabRoles(true);
	game.refresh = true; // TWO COLUMNS (css/boardLeft.css): THE NEXT FRAME TITLES THE CHAT'S COLUMN (layout/dock.js syncDock)
}

/**
 * @description Hides the Chat tab & its pane & closes the sheet (stopChat)
 */
export function hideChatTab() {
	setSheet(false);
	chatTab.hidden = true;
	game.refresh = true; // TWO COLUMNS: THE NEXT FRAME GIVES THE MOVES THEIR TAB BACK
	if (!chatPane.hidden) { selectTab(false); }
	setTabRoles(false);
}

/**
 * @description Is the chat on screen (the open sheet, or its pane in a panel that's shown, not moved to the 3D monitor)?
 * @return {[boolean]} shown
 */
export function chatOnScreen() {
	if (peekSheet().isActive() && !peekSheet().isOpen()) { return false; } // IN THE CLOSED PEEK SHEET: HIDDEN, SO UNREAD
	return chatShowing({ hidden: document.hidden, sheet, paneShown: !chatPane.hidden, panelShown: !panel.hidden, onMonitor: panel.hasAttribute("data-on-monitor"), twoColumns: panel.classList.contains("twoColumns"), chatTab: !chatTab.hidden }); // TWO COLUMNS (BOARD ON THE LEFT): THE CHAT IS ON SCREEN WHICHEVER TAB WAS LAST PICKED, WHEN THE GAME HAS ONE
}

/**
 * @description Opens or closes the chat as a sheet along the page's bottom (css/style.css .sheet): the menu's Chat item, when the
 * panel has no room next to the board or is on the 3D monitor. Closed, the panel goes back where it was & is placed again
 * @param  {[boolean]} open
 */
export function setSheet(open) {
	if (open == sheet) { return; }
	sheet = open;
	if (open) { hiddenBeforeSheet = panel.hidden; }
	panel.classList.toggle("sheet", open);
	if (open) {
		panel.hidden = false;
		selectTab(true);
	} else {
		panel.hidden = hiddenBeforeSheet;
		placedFor = null; // PLACED FOR THE PAGE AS IT IS NOW,
		game.refresh = true; // ON THE NEXT FRAME
	}
}

/**
 * @description Puts the panel in the board menu as its first tab or takes it out (gameplay/menu/tabs.js): on a phone it has no room
 * next to a 2D board. In, it's shown & stays where the menu puts it (css .inMenu). Out, it goes back as it was & is placed again
 * @param  {[boolean]} on
 */
export function setInMenu(on) {
	if (on == inMenu) { return; }
	inMenu = on;
	if (on) { hiddenBeforeMenu = panel.hidden; }
	panel.classList.toggle("inMenu", on);
	if (on) {
		panel.hidden = false;
	} else {
		panel.hidden = hiddenBeforeMenu;
		placedFor = null; // PLACED FOR THE PAGE AS IT IS NOW,
		game.refresh = true; // ON THE NEXT FRAME
	}
}

/**
 * @description Was the panel hidden because the last placing found no room for it? The board menu then opens as tabs (gameplay/menu/tabs.js)
 * @return {[boolean]} out of room
 */
export function panelOutOfRoom() {
	return outOfRoom;
}

/* ---------------------------------------------------------------- */
// Opening
/* ---------------------------------------------------------------- */
/**
 * @description Shows the game's opening under the panel. textContent, it's never read as HTML. The panel is placed again when its room changed
 * @param  {[object]} next [{ eco, name } from the server, null = none yet]
 */
export function showOpening(next) {
	const text = next ? `${next.eco} ${next.name}` : "";
	opening = next ? { eco: next.eco, name: next.name } : null;
	if (openingDisplay.textContent == text) { return; }
	game.refresh = true; // THE MONITOR'S MOVES CHANNEL SHOWS IT
	openingDisplay.textContent = text;
	openingDisplay.hidden = !opening;
	if (panelOpening) { panelOpening.textContent = text; panelOpening.hidden = !opening; }
	placedFor = null;
}

/**
 * @description Names the panel at its top (Analysis, Puzzle) & for a screen reader. textContent, it's never read as HTML
 * @param  {[string]} name
 */
export function setPanelTitle(name) {
	panelTitle.textContent = name;
	panelTitle.hidden = false;
	panel.setAttribute("aria-label", name); // THE REGION IS READ OUT BY ITS TITLE, NOT "Moves"
}

/* ---------------------------------------------------------------- */
// Monitor
/* ---------------------------------------------------------------- */
/**
 * @description What the 3D room's monitor's moves channel shows: the panel's rows & the opening
 * @return {[object]} { rows, opening } [rows: [{ number, white, black }], opening: { eco, name } or null]
 */
export function moveListState() {
	return { rows: moveRows(moves, startFen), opening };
}

/* ---------------------------------------------------------------- */
// History
/* ---------------------------------------------------------------- */
/**
 * @description The game's moves & start position, the 3D room's captured pieces are worked out from them
 * @return {[object]} { moves, startFen } [moves: a copy of the SAN moves, startFen: a set position's FEN or null]
 */
export function moveHistory() {
	return { moves: [...moves], startFen };
}

/* ---------------------------------------------------------------- */
// Place
/* ---------------------------------------------------------------- */
/**
 * @description The replay bar's strip at the bottom of the page (css/style.css --replay-bar-height), 0 when there's no replay
 * @return {[number]} height [CSS pixels]
 */
function replayBarHeight() {
	return parseFloat(getComputedStyle(document.body).getPropertyValue("--replay-bar-height")) || 0;
}

/**
 * @description Where renderBoard() puts a landscape board so the panel keeps its column on the right. From KEEP_WIDTH wide, a
 * centred board that leaves the panel under MIN_WIDTH moves left, centred in the space beside the panel, & shrinks when that
 * space is narrower than it. A wide screen's trays keep their room on the board's left. Narrower pages, & boards that already
 * leave the room, stay centred
 * @param  {[number]} left       [the safe area's left inset]
 * @param  {[number]} width      [the page's width inside the safe area]
 * @param  {[number]} boardWidth [the board image's width, centred]
 * @param  {[boolean]} evalBar   [the evaluation bar is shown, it sits on the board's left, between it & the trays]
 * @param  {[boolean]} wideTrays [the taken pieces' trays are on the board's left (game.widthGreater)]
 * @return {[object]} { x, width } [the board image's left & width]
 */
export function boardBeside(left, width, boardWidth, evalBar, wideTrays = false) {
	const centred = left + (width - boardWidth) / 2;
	const trays = wideTrays ? WIDE_TRAY_ROOM : 0;
	const start = left + EDGE + (evalBar ? EVAL_BAR_ROOM : 0); // THE TRAYS' LEFT EDGE (OR THE BOARD'S, WITHOUT THEM), LESS THE EVAL BAR'S ROOM: IT SITS ON THE BOARD'S LEFT & THE TRAYS MAKE WAY
	const end = left + width - EDGE - MIN_WIDTH - GAP; // THE FURTHEST RIGHT THE BOARD'S EDGE MAY REACH
	if (width < KEEP_WIDTH || (centred + boardWidth <= end && centred - trays * boardWidth >= start)) { return { x: centred, width: boardWidth }; }
	const room = end - start;
	const fit = Math.min(boardWidth, room / (1 + trays));
	return { x: start + trays * fit + (room - (1 + trays) * fit) / 2, width: fit };
}

/**
 * @description Finds free space for the panel. A tray piece's image overhangs its square by yPieceOffset / 2 (under the square
 * that part of the image is see through, the piece stands on the square's bottom edge)
 * Next to the board, on its right: wide screens keep their trays on the left (draw/taken.js), so the right of the board is free its
 * whole height, narrow screens have trays above & below that can reach past the board's right edge, so it stays between them.
 * Under the bottom tray: only narrow screens have the room. Portrait screens try this first, the others try the side first.
 * Last, the same space but next to "vs Bob" instead of above it, for the shortest screens
 * @param  {[number]} xBoardEnd   [right of the board image]
 * @param  {[number]} yBoardStart [top of the board image]
 * @param  {[number]} boardHeight [height of the board image]
 * @return {[object]} spot [{ left, top, width, maxHeight, below }, null when nothing has the room]
 */
function findSpot(xBoardEnd, yBoardStart, boardHeight) {
	const left = gameInfo.getBoundingClientRect().left;
	const opponent = (opponentDisplay.hidden && botDisplay.hidden) ? null : gameInfo.getBoundingClientRect(); // "vs Bob" OR THE BOT'S ROW. NOT THE OPENING: IT HIDES WHILE THE PANEL SHOWS (panel.css), THE HEAD HOLDS IT
	const bars = barInsets();
	const tabBar = bars.bottom + bars.safeBottom; // THE PHONE'S TAB BAR STANDS ON THE HOME INDICATOR'S INSET (0 WITHOUT A TAB BAR)
	const pageBottom = (opponent ? opponent.top : game.ch - replayBarHeight() - tabBar) - GAP; // #gameInfo ALREADY SITS ABOVE THE REPLAY BAR & THE TAB BAR
	const overhang = game.yPieceOffset / 2;
	const topTrayEnd = game.yBoardOff - game.tileHeight + overhang; // ROW -2
	const bottomTrayStart = game.yBoardOff + (9 + trayNudge(9)) * game.tileHeight - overhang; // ROW 9
	const bottomTrayEnd = game.yBoardOff + (10 + trayNudge(9)) * game.tileHeight + GAP;

	const sideTop = Math.max(game.widthGreater ? yBoardStart : topTrayEnd, STATUS_HEIGHT + bars.top); // THE MESSAGE AREA IS UNDER THE BAR
	const sideBottom = Math.min(game.widthGreater ? yBoardStart + boardHeight : bottomTrayStart, pageBottom);
	const sideLeft = xBoardEnd + GAP; // THE EVAL BAR IS ON THE BOARD'S OTHER SIDE
	const side = { left: sideLeft, top: sideTop, width: game.cw - left - sideLeft, maxHeight: sideBottom - sideTop, below: false }; // THE SAME MARGIN ON THE RIGHT AS #gameInfo's ON THE LEFT
	const below = { left, top: bottomTrayEnd, width: game.cw - left * 2, maxHeight: pageBottom - bottomTrayEnd, below: true };

	const spots = game.portraitBoard ? [below, side] : [side, below];
	if (opponent) {
		const besideLeft = opponent.right + GAP;
		spots.push({ left: besideLeft, top: bottomTrayEnd, width: game.cw - left - besideLeft, maxHeight: game.ch - replayBarHeight() - tabBar - GAP - bottomTrayEnd, below: true }); // ABOVE THE REPLAY BAR & THE TAB BAR TOO
	}
	return spots.find(function (spot) { return spot.width >= MIN_WIDTH && spot.maxHeight >= MIN_HEIGHT; }) || null;
}

document.addEventListener("boardview", function () { placedFor = null; }); // THE VIEW WAS SET (menu/index.js): THE BARS COME & GO BETWEEN 2D & 3D WITHOUT THE WINDOW CHANGING SIZE, THE PANEL IS PLACED AGAIN
new ResizeObserver(function () { placedFor = null; game.refresh = true; }).observe(gameInfo); // THE BOT'S ROW SHOWS AFTER ITS FETCH, OFTEN AFTER THE FIRST PLACING: THE PANEL MAKES ROOM ON THE NEXT FRAME

/**
 * @description Moves the panel to the free space for this board size, renderBoard() calls this every frame so it only does
 * the work when the size changed. With no free space (a window close to square) it's hidden, it must not cover the board or trays
 * @param  {[number]} xBoardEnd   [right of the board image]
 * @param  {[number]} yBoardStart [top of the board image]
 * @param  {[number]} boardHeight [height of the board image]
 * @param  {[object]} [rect] [{ left, top, width, height }: the board on the left (layout/boardLeft.js) gives the panel this spot, no peek sheet or search]
 */
export function placeMoveList(xBoardEnd, yBoardStart, boardHeight, rect) {
	const view = `${innerWidth},${innerHeight}`;
	const sheetMode = document.body.classList.contains("boardSheet"); // THE LAYOUT'S SHEET MODE (layout/index.js pickMode) OWNS peekFallback
	if (standInFor && (sheetMode || standInFor != view)) { // A NEW WINDOW SIZE: TRY THE SPACE BESIDE THE BOARD AGAIN. ONLY THEN: THE SHEET'S ROOM SHRANK THE BOARD, WHICH CAN MAKE ROOM BESIDE IT
		standInFor = null;
		if (!sheetMode) {
			document.body.classList.remove("peekFallback");
			relayout(); // THE BOARD WAS SIZED WITH THE SHEET'S ROOM: SIZE IT AGAIN WITHOUT
		}
	}
	const peek = !rect && peekWanted(); // A PHONE'S body.panelPeek PAGE (/puzzles, /analysis, A GAME, A REPLAY) WITH THE TAB BAR: THE PANEL IS THE PEEK SHEET (css/peekSheet.css)
	const size = `${game.cw},${game.ch},${xBoardEnd},${boardHeight},${game.evalBarShown},${replayBarHeight()},${peek}${rect ? `,${rect.left},${rect.top},${rect.width},${rect.height}` : ""}`;
	if (size == placedFor || sheet || inMenu) { return; } // THE SHEET & THE MENU'S TAB STAY UNTIL THEY'RE CLOSED
	if (document.activeElement == chatInput && game.cw == placedWidth) { return; } // A PHONE'S KEYBOARD ONLY CHANGES THE HEIGHT: THE BOX STAYS UNDER THE PLAYER'S THUMBS, PLACED AGAIN ONCE IT'S CLOSED
	placedFor = size;
	placedWidth = game.cw;
	if (!rect && leftPlaced) { // LEAVING THE BOARD ON THE LEFT, BEFORE THE SHEET TURNS ON: IT STARTS FROM ITS OWN HEIGHT, NOT THE SIDE PANEL'S
		leftPlaced = false;
		panel.classList.toggle("twoColumns", false);
		panel.style.height = "";
	}
	peekSheet().setActive(peek); // LEAVING PEEK (ROTATED, WIDER, 3D) ALSO CLOSES IT
	if (rect) { // THE BOARD ON THE LEFT: THE PANEL FILLS ITS COLUMN TOP TO BOTTOM
		if (standInFor) { // A FALLBACK LEFT FROM 3D AT THIS WINDOW SIZE: ITS --panel-peek WOULD SHRINK THE LAYOUT'S SAFE AREA (css/peekSheet.css)
			standInFor = null;
			document.body.classList.remove("peekFallback");
			relayout();
		}
		leftPlaced = true;
		panel.classList.toggle("twoColumns", rect.width >= TWO_COLUMNS); // THE MOVES & THE CHAT SIDE BY SIDE
		panel.classList.toggle("below", false);
		Object.assign(panel.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, maxHeight: "" });
		panel.hidden = false;
		outOfRoom = false;
		scrollToNewest();
		return;
	}
	if (peek) { // THE CSS DOCKS IT ABOVE THE TAB BAR
		panel.classList.toggle("below", false);
		Object.assign(panel.style, { left: "", top: "", width: "", maxHeight: "" });
		panel.hidden = false;
		outOfRoom = false;
		return;
	}
	const spot = findSpot(xBoardEnd, yBoardStart, boardHeight);
	if (!spot && !sheetMode && document.body.classList.contains("panelPeek")) { // NO ROOM ON A body.panelPeek PAGE: THE SHEET STANDS IN, NOT THE MENU'S TAB. ITS --panel-peek (css/peekSheet.css) MAKES THE NEXT FRAME peek
		standInFor = view;
		document.body.classList.add("peekFallback");
		relayout(); // THE BOARD ONLY DRAWS ON DEMAND: DRAW IT AGAIN WITH THE SHEET'S ROOM
	}
	outOfRoom = !spot;
	panel.hidden = !spot;
	if (!spot) { return; }
	panel.classList.toggle("below", spot.below);
	panel.style.left = `${spot.left}px`;
	panel.style.top = `${spot.top}px`;
	panel.style.width = `${spot.width}px`;
	panel.style.maxHeight = `${spot.maxHeight}px`;
	scrollToNewest();
}
