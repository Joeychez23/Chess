// The Chess Cards side of the 3D board: the room's promotion cards and a card game's table (cardTable/). What they're told
// before the room has loaded is kept on view (promotion, tableArgs, tableLifted, tableDuel) and replayed by roomReady()
import { view, requestRender } from "./three.mount.js";
import { frameDeal, unframeDeal, framePile, openCardCamera } from "./camera/index.js";
import { rehoverPlaque } from "./pointer/index.js";
import { createCards } from "./cardTable/promotionCards.js"; // The promotion cards on the desk
import { createCardTable, deskInView } from "./cardTable/index.js"; // A Chess Cards game's hands, decks and board effects
import { REDUCE } from "./constants.js";

// A call on the table, once the room has brought it up (nothing before: setCardTable keeps what it needs)
function onTable(method, ...args) {
	if (view && view.table) { view.table[method](...args); }
}

/**
 * @description Whether the room's promotion cards are in, so they can be the picker. False before the room loads, with
 * an old library.glb or no room
 * @return {[boolean]}
 */
export function hasCards() {
	return Boolean(view && view.cards);
}

/**
 * @description A promotion is asked for (the cards slide from the deck into the strip) or over (they slide back). Kept
 * until the room has loaded. A camera that can't see the strip frames the board & the cards meanwhile (frameDeal), then
 * goes back where it was
 * @param  {[string|null]} color ["w" or "b", the player's colour, null for none]
 * @param  {[boolean]} animate [false sets the cards at once (reduce motion)]
 */
export function setPromotion(color, animate) {
	if (!view) { return; }
	view.promotion = color ? { color } : null;
	if (!view.cards) { return; }
	if (color) {
		view.cards.deal(color, animate);
		frameDeal(animate); // A camera that can't see the cards moves to
	} else {
		view.cards.putBack(animate);
		unframeDeal(animate); // And back
	}
}

/**
 * @description The keyboard's card: lifted, in a gold frame
 * @param  {[number|null]} index [its place in queen, rook, bishop, knight order, null for none]
 */
export function focusCard(index) {
	if (view && view.cards) { view.cards.focus(index); }
}

/* ---------------------------------------------------------------- */
// Chess Cards Table
/* ---------------------------------------------------------------- */

/**
 * @description Deals a card duel on the table, or brings the one laid to the view (cardTable.duel.js dealDuel). Kept until
 * the room has loaded
 * @param  {[object]} duel [view.duel, of the view the table was last set to]
 */
export function dealDuel(duel) {
	if (!view) { return; }
	view.tableDuel = duel;
	if (view.table) { view.table.dealDuel(duel); }
}

/**
 * @description Turns a duel card face up, framed in gold when won (cardTable.duel.js flipDuel)
 * @param  {[string]} player ["w" | "b", the duel-flip event's player]
 * @param  {[number|null]} index [0..2 in the view's duel hands, null: a pick the view no longer shows]
 * @param  {[object]} card [{ r, s }, the duel-flip event's card]
 * @param  {[boolean]} won [true: its gold outline]
 */
export function flipDuel(player, index, card, won = false) {
	onTable("flipDuel", player, index, card, won);
}

/**
 * @description The card duel is over: its cards go back to the green deck, the hands back into their rows (cardTable.duel.js
 * endDuel)
 */
export function endDuel() {
	if (!view) { return; }
	view.tableDuel = null;
	if (view.table) { view.table.endDuel(); }
}

/**
 * @description Lifts the hand card being played, high above the others
 * @param  {[string]} id [the card's id, "king" for the King card]
 */
export function liftCard(id) {
	if (!view) { return; }
	view.tableLifted = id;
	if (view.table) { view.table.lift(id); }
}

/**
 * @description Puts the lifted hand card back down
 */
export function dropCard() {
	liftCard(null);
}

/**
 * @description Opens a passive pile or an active spot into its column, or closes it when it's the one open (the
 * keyboard's way to what a click on the pile does)
 * @param  {[string]} pile [a key of tableLayout.js PILES]
 */
export function toggleCardPile(pile) {
	onTable("togglePile", pile);
}

/**
 * @description The pile that is open
 * @return {[string|null]} [a key of tableLayout.js PILES, null for none]
 */
export function openCardPile() {
	return view && view.table ? view.table.open() : null;
}

/**
 * @description The window was resized & the camera has settled (camera/index.js resize, after a drag's settle): a new size
 * lays the table's plaques again inside the desk now in view
 */
export function relayPlaques() {
	const due = view.relayDue;
	view.relayDue = false;
	if (!due || !view.table) { return; }
	const up = view.table.buttonCount() > 0;
	// The plaques came back or went: flow.js lays the prompt again, so its 2D buttons hide or show
	if (view.table.relayButtons() !== up) { view.cardOptions.onTable({ kind: "table" }); }
}

/**
 * @description A prompt's brass plaque buttons on the table, or none (cardTable.buttons.js showButtons). Not kept for a room
 * still loading, nor laid when they'd cover something in view: that prompt keeps its 2D buttons
 * @param  {[array]} list [[{ id, label }], [] takes them away]
 * @param  {[object|null]} anchor [{ x, z, side } (tableLayout.js plaqueAnchor)]
 * @return {[boolean]} [plaques are up]
 */
export function showTableButtons(list, anchor) {
	if (!view || !view.table) { return false; }
	const up = view.table.showButtons(list, anchor);
	rehoverPlaque(); // Another list comes up unlit: the one under a still mouse lights
	return up;
}

/**
 * @description The keyboard's plaque (cardTable.buttons.js focusButton): its 2D button has the focus
 * @param  {[number|null]} index [in showTableButtons' list, null for none]
 */
export function focusTableButton(index) {
	onTable("focusButton", index);
}

/**
 * @description A plaque pressed sinks & rises (cardTable.buttons.js pressButton)
 * @param  {[string]} id
 */
export function pressTableButton(id) {
	onTable("pressButton", id);
}

/**
 * @description Lays out a Chess Cards game's table (cardTable/): both hands, the card duel (dealt from the room's
 * baked green deck), both Board Effects piles. Kept until the room has loaded; a room without its card template has no
 * table
 * @param  {[object]} state [cards.view, the player's view (gameplay/cards/store.js)]
 * @param  {[array]} legal [cards.legal]
 * @param  {[object]} opts [{ catalog: the card faces, focus: the keyboard's hand card id | null, focusPile: the
 * keyboard's pile | null, dim: the hand card ids drawn dimmer }]
 */
export function setCardTable(state, legal, opts = {}) {
	if (!view) { return; }
	view.tableArgs = [state, legal, opts];
	const made = !view.table && Boolean(view.cardTemplate);
	if (made) {
		// The player asks for reduced motion
		function prefersStill() {
			return REDUCE.matches;
		}
		// A pile opened or a hand card zoomed in on: the camera frames it, and flow.js hears what is zoomed in on (Escape
		// and a play end it). snap: no glide (a zoom ended by a drag)
		function framePileOrZoom(box, zoom = null, snap = false) {
			framePile(box, !snap && !REDUCE.matches);
			view.cardOptions.onTable({ kind: "zoom", id: zoom });
		}
		// inView: the plaques lie on the desk in view; camera: they are checked on screen through the live camera. The
		// last line stays as it is: client/test/cards/cardPrompt3D.test.js matches it
		view.table = createCardTable({
			template: view.cardTemplate,
			room: view.room,
			animations: view.animations,
			requestRender,
			still: prefersStill,
			frame: framePileOrZoom,
			inView: () => deskInView(view.camera, view.room), camera: view.camera });
		// A Chess Cards game opens on its whole hand once the room has its table (camera/index.js cardHome), its limits let it
		// stay there
		if (view.table) {
			view.table.lift(view.tableLifted);
			openCardCamera();
		}
	}
	if (view.table) { view.table.set(state, opts); }
	if (made && view.table && view.tableDuel) { view.table.dealDuel(view.tableDuel); } // A card duel dealt while the room loaded
	if (made && view.table) { view.cardOptions.onTable({ kind: "table" }); } // flow.js: a prompt already up lays its plaques on it
}

/**
 * @description The room has loaded (three.mount.js addRoom): its promotion cards come up from its card template, then
 * what was asked for while it loaded is replayed: a promotion (dealt at once, framed) and a card game's table
 * @param  {[object]} mountedView [the view the room was added to]
 * @param  {[Object3D|null]} card [the room's card template, null in an old library.glb: the flat picker stays]
 */
export function roomReady(mountedView, card) {
	if (!card) { return; }
	mountedView.cards = createCards({
		template: card,
		room: mountedView.room,
		animations: mountedView.animations,
		requestRender,
		still: () => REDUCE.matches
	});
	if (mountedView.cards && mountedView.promotion) { // A promotion asked for while the room loaded
		mountedView.cards.deal(mountedView.promotion.color, false);
		frameDeal(false);
	}
	mountedView.cardTemplate = card;
	if (mountedView.tableArgs) { setCardTable(...mountedView.tableArgs); } // A card game's table asked for while the room loaded
}
