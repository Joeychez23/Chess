// The status frame's hover text (statusFx/index.js re-exports it): the statuses shown on each square at the last sync, and the
// text box naming the hovered, tapped, keyboard-focused or picked piece's
import { t, tn } from "../../../i18n/index.js";
import { localCard } from "../../../i18n/cards.js";
import { STATUSES } from "./statusFx.lists.js";

// The rings' hover text, shortened from the cards' text (cards-engine/cards/active/*.js: the client doesn't load the catalog)
const RINGS = {
	// One knight, no partner (the two-knight card was removed 2026-11-25): its other knight is Warded
	"heavy-cavalry": ["Heavy Cavalry", t("the friendly pieces this knight could move to are Warded, except the king.")],
	"heretical-subjection": ["Heretical Subjection", t("moves without a card, like a bishop or like a king.")],
	"opposing-finality": ["Opposing Finality", t("if it's captured, the opponent hands its owner a piece one stage below it.")],
};
const STATUS_TEXT = { ...STATUSES, ...RINGS };

// Square -> the statuses shown there at the last sync, for the hover text
let shown = new Map();
let hoverSquare = null;
let pickSquare = null;
// The latest tapped or keyboard-focused square
let pointSquare = null;
let focusSquare = null;
let hoverBox = null;

/**
 * @description A sync's shown statuses (statusFx/index.js syncStatuses): kept by square for the hover text, which follows
 * @param  {[Map]} want [key -> the status, as statusList gives it]
 */
export function setShown(want) {
	shown = new Map();
	for (const w of want.values()) {
		if (w.s !== "trapdoor") { shown.set(w.square, [...(shown.get(w.square) || []), w]); }
	}
	showText();
}

/**
 * @description No statuses, no squares, no text box (statusFx/index.js clearStatuses)
 */
export function clearText() {
	shown = new Map();
	hoverSquare = pickSquare = pointSquare = focusSquare = null;
	if (hoverBox) {
		hoverBox.remove();
		hoverBox = null;
	}
}

/**
 * @description The hover text of a square: each status shown there, its name, its turns left (none for a permanent one) and what it
 * does, a line each. "" for none
 * @param  {[string|null]} square ["e4"]
 * @return {[string]}
 */
export function statusText(square) {
	return (shown.get(square) || [])
		.map((w) => {
			const [name, text] = STATUS_TEXT[w.s];
			// A ring is a card's: its name in the page's language from the card dictionary (i18n/cards.js)
			const shownName = RINGS[w.s] ? localCard(w.s, { name }).name : name;
			return `${shownName}${w.left === null ? "" : ` (${tn("{count} turn left", "{count} turns left", w.left)})`}: ${text}`;
		})
		.join("\n");
}

/**
 * @description The pointer is over this square (three/pointer/tileHover.js), null off the board: the status text shows its piece's statuses
 * (showText)
 * @param  {[string|null]} square
 */
export function hoverStatuses(square) {
	hoverSquare = square;
	showText();
}

/**
 * @description The picked piece's square (renderer/index.js holdTablePiece3D: a pick by the keys, a tap or a click), null when none
 * is: the status text shows its statuses while the pointer isn't over a piece with some
 * @param  {[string|null]} square
 */
export function pickStatuses(square) {
	if (square === pickSquare) { return; }
	pickSquare = square;
	showText();
}

/**
 * @description A finger's tap on a square (three/pointer/index.js pickTable), any piece's, the opponent's too (touch has no hover): the
 * status text shows its statuses until the next tap or keyboard focus. An empty square or one with none takes it away
 * @param  {[string|null]} square
 */
export function tapStatuses(square) {
	pointSquare = square;
	showText();
}

/**
 * @description The keyboard's square on the table (three/index.js highlightSquares, on every table refresh), null for none: when it
 * moves, the status text shows its statuses
 * @param  {[string|null]} square
 */
export function focusStatuses(square) {
	// A refresh with the same focus leaves a later tap's text
	if (square === focusSquare) { return; }
	focusSquare = pointSquare = square;
	showText();
}

// The status text, in either mode: the hovered piece's, else the tapped or keyboard-focused one's, else the picked one's. On the right
// of the screen (the lifted card's preview is on the left), as a live region a screen reader reads out
function showText() {
	const text = statusText(hoverSquare) || statusText(pointSquare) || statusText(pickSquare);
	if (!text && !hoverBox) { return; }
	if (!hoverBox) {
		hoverBox = document.createElement("div");
		// Styled in board3D.css
		hoverBox.className = "statusHover";
		hoverBox.setAttribute("role", "status");
		hoverBox.setAttribute("aria-live", "polite");
		document.body.append(hoverBox);
	}
	if (hoverBox.textContent !== text) { hoverBox.textContent = text; }
	hoverBox.hidden = !text;
}
