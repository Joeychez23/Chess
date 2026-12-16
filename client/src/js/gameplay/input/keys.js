// Keyboard input: remote-only mode's select box, the game's keys, promotion and 3D card keys
const { game, OVERRIDE_REMOTE_ONLY } = require("../state/index.js"); // THE GAME'S SHARED STATE, REMOTE-ONLY MODE FOR TESTING
const { isCameraGesture, onCardPick } = require("../renderer/index.js"); // IS A TOUCH A 3D CAMERA GESTURE, THE 3D PROMOTION CARD PICK
const { validateMove } = require("../moves/index.js"); // SENDS THE PLAYER'S MOVE
const { refreshData } = require("../moves/board.js"); // RESETS THE BOARD TO A SERVER GAME
const { openMenu } = require("../menu/index.js"); // REMOTE-ONLY MODE OPENS THE MENU
const { menuItems, itemForKey, typedIn } = require("../../pages/utils/nav.js"); // THE MENU'S ITEMS, READ FROM THE PAGE. A TEXT BOX (THE CHAT'S) KEEPS ITS KEYS
const { canPremoveNow, queuePremove, clearPremove } = require("../premove/index.js"); // A MOVE MADE NOW IS QUEUED (THE OPPONENT'S TURN), NOT PLAYED
const { promotionPick } = require("../premove/clicks.js"); // WHETHER THE OPEN PICKER'S PIECE QUEUES A PREMOVE, IS DROPPED OR SENDS THE PLAYER'S MOVE
const { CARD_ORDER, nextCard } = require("../three/cardLayout.js"); // THE PROMOTION CARDS' ORDER & HOW THE ARROWS WALK THEM (NO three.js IN IT: THE 3D CHUNK STAYS LAZY)
import { handleCanvasClick } from "./index.js";

const optBtn = document.getElementById("optBtn"); // MENU BUTTON (3 LINES, TOP RIGHT), REMOTE-ONLY MODE SELECTS IT

const REMOTE_SKIPS = ["optPgn", "optTypeMove"]; // A REMOTE-ONLY DEVICE HAS NOWHERE TO SAVE A FILE & NO KEYS TO TYPE A MOVE
const LETTER_CODES = { 87: 38, 65: 37, 83: 40, 68: 39 }; // W, A, S & D ARE THE ARROWS (UP, LEFT, DOWN, RIGHT)
export let remoteNavBox = { x: 7, y: 0, menuHover: false, menuBtn: false } // REMOTE-ONLY MODE SELECT BOX: SQUARE (x, y), ON THE MENU BUTTON (menuHover) & THE SELECTED MENU BUTTON

/* ---------------------------------------------------------------- */
// Handle Remote Nav Button Hover
/* ---------------------------------------------------------------- */
/**
 * @description Changes current button effect when keydown is handled. Remote-only mode: moves the menu highlight from the
 * selected button to btn
 * @param  {[object]} btn [menu button element]
 */
function handleRemoteNavBtnHover(btn) {
	if (remoteNavBox.menuBtn) {
		remoteNavBox.menuBtn.style.transition = "ease-out 375ms";
		remoteNavBox.menuBtn.style.backgroundColor = "#CD853F";
	}
	remoteNavBox.menuBtn = btn;
	remoteNavBox.menuBtn.style.transition = "ease-in 375ms"
	remoteNavBox.menuBtn.style.backgroundColor = "burlywood"
}

/**
 * @description The items remote-only mode can reach: the menu's own list (menuItems), without the ones it has no use for
 * @return {[array]} items [in the order on screen]
 */
function remoteItems() {
	return menuItems().filter((item) => !REMOTE_SKIPS.includes(item.id));
}

/**
 * @description Remote-only mode: up, down, to the top or bottom of the menu, the same moves as a keyboard (itemForKey)
 * @param  {[string]} key [ArrowUp, ArrowDown, Home or End]
 */
function moveRemoteSelection(key) {
	const next = itemForKey(remoteItems(), remoteNavBox.menuBtn, key);
	if (next) { handleRemoteNavBtnHover(next); }
}

/**
 * @description Remote-only mode: presses the selected item with the listener a click would reach. It stays selected until the menu closes, so a second press can
 * answer "Are you sure?" & Cancel can be reached from Rematch. An item that went away (Cancel after it's pressed) moves the selection instead
 */
function pressRemoteSelection() {
	const items = remoteItems();
	if (items.includes(remoteNavBox.menuBtn)) { remoteNavBox.menuBtn.click(); }
	else if (items.length) { handleRemoteNavBtnHover(items[0]); }
}

/* ---------------------------------------------------------------- */
// Handle Remote Menu Enter
/* ---------------------------------------------------------------- */
/**
 * @description Handles menu button style when clicked with remote select box. Remote-only mode: the menu opened, so btn
 * becomes the selected (highlighted) menu button & the menu button goes back to its normal color
 * @param  {[object]} btn [menu button element]
 */
export function handleRemoteMenuEnter(btn) {
	if (game.REMOTE_ONLY_CONDITIONAL) { optBtn.style.transition = "ease-out 375ms"; optBtn.style.color = "burlywood"; }
	if (game.REMOTE_ONLY_CONDITIONAL || OVERRIDE_REMOTE_ONLY) { remoteNavBox.menuHover = false; handleRemoteNavBtnHover(btn); }
}

/**
 * @description Remote-only mode: the menu closed, the select box goes back to the top right
 */
export function clearRemoteSelection() {
	if (!remoteNavBox.menuBtn) { return; }
	remoteNavBox.menuBtn.style.backgroundColor = "#CD853F";
	remoteNavBox = { x: 7, y: 0, menuHover: false, menuBtn: false };
	game.keyboardTile = null; // NO RING UNTIL THE NEXT KEY
}

/* ---------------------------------------------------------------- */
// Handle Keydown
/* ---------------------------------------------------------------- */
/**
 * @description Handles Keydown events. Remote-only mode: the arrows move the select box (remoteNavBox) around the board, right
 * from the last column moves it onto the menu button & up, down, home & end move between menu buttons. Enter clicks the square
 * (handleCanvasClick), opens the menu or presses the selected menu button
 */
export async function handleKeyPress(e) {
	if (typedIn(e.target)) { return; } // TYPED IN A TEXT BOX (THE CHAT'S)
	if (handleCardKey(e)) { return; } // A PROMOTION CARD'S KEY
	e.preventDefault();
	e.stopPropagation();
	if (!e?.repeat && e?.keyCode) { // HOLDING A KEY DOESN'T REPEAT
		const code = LETTER_CODES[e.keyCode] || e.keyCode;
		/**
		 * @description Hovers the player's piece under the select box (the remote's version of handleMouseMove)
		 */
		function checkBoxOverPiece() {
			for (let i = 0; i < game.tiles.length; i++) {
				let tile = game.tiles[i];
				tile.isHovering = false;
				tile.isHovering = (!tile.isSliding) && (remoteNavBox.x == tile.originX && remoteNavBox.y == tile.originY) && ((tile.color == game.playerColor || !tile.color)) && ((!game.opposingMove || canPremoveNow()) && !game.menuToggled)
			}
		}

		if (code == 27 && !game.menuToggled) { // ESCAPE (THE ZOOMED MONITOR KEEPS ITS OWN): DROP THE 3D RING & ITS HOVER UNTIL THE NEXT KEY. handleEscapeKey CANCELS A QUEUED PREMOVE
			game.tiles.forEach((tile) => { tile.isHovering = false; });
			game.keyboardTile = null;
			game.refresh = true;
			return;
		}

		const step = { 37: [-1, 0], 39: [1, 0], 38: [0, -1], 40: [0, 1] }[code]; // LEFT, RIGHT, UP & DOWN: [COLUMNS, ROWS]
		if (step) {
			const x = remoteNavBox.x + step[0], y = remoteNavBox.y + step[1];
			if (game.menuToggled) { // UP & DOWN WALK THE OPEN MENU
				if (step[1]) { moveRemoteSelection(step[1] < 0 ? "ArrowUp" : "ArrowDown"); }
			} else if (code == 37 && remoteNavBox.menuHover) { // LEFT OFF THE MENU BUTTON, BACK ONTO THE LAST COLUMN
				if (game.REMOTE_ONLY_CONDITIONAL) { optBtn.style.transition = "ease-out 375ms"; optBtn.style.color = "burlywood"; }
				remoteNavBox.menuHover = false;
			} else if (code == 39 && remoteNavBox.x == 7) { // PAST THE LAST COLUMN: SELECT THE MENU BUTTON
				remoteNavBox.y = 0;
				remoteNavBox.menuHover = true;
				if (game.REMOTE_ONLY_CONDITIONAL) { optBtn.style.transition = "ease-in 375ms"; optBtn.style.color = "white"; }
			} else if (!remoteNavBox.menuHover && x >= 0 && x <= 7 && y >= 0 && y <= 7) { // A SQUARE OVER, INSIDE THE BOARD
				remoteNavBox.x = x;
				remoteNavBox.y = y;
			}
			checkBoxOverPiece();
		}
		if (code == 13) { // ENTER
			if (!remoteNavBox.menuHover && !game.menuToggled) { checkBoxOverPiece(); handleCanvasClick(e); } // CLICK THE SELECTED SQUARE
			else if (remoteNavBox.menuHover && !game.menuToggled) { openMenu(); handleRemoteMenuEnter(remoteItems()[0]); } // OPEN THE MENU ON THE TOP ITEM
			else if (game.menuToggled) { pressRemoteSelection(); }
		}
		if (game.menuToggled && code == 36) { moveRemoteSelection("Home"); } // HOME
		if (game.menuToggled && code == 35) { moveRemoteSelection("End"); } // END
		game.keyboardTile = remoteNavBox.menuHover ? null : { x: remoteNavBox.x, y: remoteNavBox.y }; // THE 3D BOARD RINGS THE SELECTED SQUARE
		game.refresh = true
	}
}

/**
 * @description Escape cancels a queued premove, on every device. On the window in the bubble phase, before handleKeyPress: an Escape something
 * else used never gets here (the panels, the chat & the type-move box stop it, the zoomed monitor too) or comes marked (nav.js closing the
 * open menu), so one Escape does one thing
 * @param  {[KeyboardEvent]} e [a keydown]
 */
export function handleEscapeKey(e) {
	const escape = e.key === "Escape" || e.keyCode === 27; // A REMOTE'S ESCAPE COMES AS ITS KEY CODE
	const used = e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typedIn(e.target);
	if (escape && !used && !game.menuToggled) { clearPremove(); }
}

/* ---------------------------------------------------------------- */
// Promotion Cards
/* ---------------------------------------------------------------- */
/**
 * @description Finishes the player's pawn move with the piece they picked: the flat picker's tile or the 3D room's card. A premove's
 * picker (holdPremovePromotion, game.premovePromotion) queues it with the piece, or drops it once the opponent's move is landing:
 * nothing is sent & game.moveObj (the opponent's move) is never touched
 * @param  {[string]} type [the piece, "q", "r", "b" or "n"]
 */
export async function choosePromotion(type) {
	if (!game.currPromotion) { return; } // ALREADY PICKED, OR THE OPPONENT'S MOVE LANDED & CLOSED IT (refreshData): A SECOND CLICK BEFORE THE NEXT FRAME MUST NOT SEND THE MOVE AGAIN
	if (game.cardGame) { return require("../cards/flow.js").promote(type); } // A CHESS CARDS MOVE CARD'S PROMOTION: ITS PLAY IS SENT, NOT A CHESS MOVE. HERE, NOT ABOVE: flow.js REACHES THE MENU, WHICH REQUIRES THIS FILE
	const held = game.premovePromotion;
	const pick = promotionPick(held, canPremoveNow());
	if (pick !== "send") { // A PREMOVE'S PICKER
		game.premovePromotion = null;
		game.currPromotion = false;
		game.refresh = true;
		if (pick === "queue") { queuePremove({ from: held.from, to: held.to, promotion: type }); }
		return;
	}
	game.revert = game.response;
	try { // TEST MOVE CLIENT SIDE TO JUSTIFY SERVER CALL
		game.moveObj.promotion = type;
		game.currPromotion = false;
		await validateMove();
	} catch (err) { console.log(err); game.opposingMove = false; return refreshData(game.revert); }
}
/**
 * @description The promotion picker opens for a premove's pawn (input/index.js dropPremove): choosePromotion queues this move with the piece picked
 * @param  {[object]} move [{ from, to }]
 */
export function holdPremovePromotion(move) { game.premovePromotion = { from: move.from, to: move.to }; } // FORGOTTEN WHEN THE PICKER CLOSES (refreshData, putDownPremove, THE OPPONENT'S LANDING) OR A NEW BOARD LOADS

onCardPick(choosePromotion); // THE 3D BOARD'S CARDS CALL IT. input ALREADY REQUIRES THE RENDERER, SO THIS ADDS NO CYCLE

/**
 * @description The keys of the 3D room's promotion cards: the arrows move the gold frame, Enter picks the framed card. Run in the capture phase on
 * the window (gameplay/index.js) so the page's nav (arrows move the page focus, Enter on nothing focuses the menu button) never sees a handled key,
 * & stopPropagation() keeps remote-only mode's handleKeyPress from stepping a second time. Nothing while the flat picker is the picker, the menu is
 * open, the monitor is zoomed, a field has the keys, a modifier is down, or in a Chess Cards game the key is held (repeat). The rule for Enter: it picks when a card is framed, unless a button or
 * link has the focus (Tab put it there), so Enter still presses it, which keeps the menu reachable. An arrow takes the focus off a button or link
 * first, so after arrows Enter always picks
 * @param  {[KeyboardEvent]} e [a keydown]
 * @return {[boolean]} [the key was used, & its default & other handlers are stopped]
 */
export function handleCardKey(e) {
	if (!game.currPromotion || !game.cards3D || game.menuToggled || e.altKey || e.ctrlKey || e.metaKey || isCameraGesture()) { return false; }
	if (e.repeat && game.cardGame) { return false; } // A CHESS CARDS GAME'S HELD KEY PICKS NOTHING (handleHandKey STOPS IT, N3). A NORMAL GAME'S KEYS STAY AS THEY WERE
	const target = e.target;
	if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) { return false; }
	const pressable = Boolean(target && /^(BUTTON|A)$/.test(target.tagName));
	if (e.key === "Enter") {
		if (pressable) { return false; }
		e.preventDefault();
		e.stopPropagation();
		if (game.cardFocus === null) { game.cardFocus = 0; game.refresh = true; } // NO CARD FRAMED YET (A MOUSE DEVICE): THE FIRST ENTER FRAMES THE QUEEN, THE NEXT PICKS IT
		else { choosePromotion(CARD_ORDER[game.cardFocus]); }
		return true;
	}
	if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key)) { return false; }
	e.preventDefault();
	e.stopPropagation();
	if (pressable) { target.blur(); } // THE ARROWS ARE THE CARDS' NOW: ENTER MUST NOT PRESS THE BUTTON
	game.cardFocus = nextCard(game.cardFocus, e.key);
	game.refresh = true;
	return true;
}
