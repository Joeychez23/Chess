/*
 *  cards.hand.js  --  chess frontend
 *	Chess Cards Hand
 *	The player's hand as the table lays it out, their placed passives, the card values the free discard and the move cards
 *	use, and whose the other colour is. No DOM: select.js, cards.labels.js, cards.fog.js and the 3D table read it.
 *
 */

// The free discard's floor. A copy of the engine's hand.js PIECE_VALUE: importing hand.js would bring the whole card registry
// into the bundle. cards-clientSelect.test.js keeps the two the same.
const PIECE_VALUE = { p: 1, n: 3, b: 3, m: 3, r: 5, q: 9 };
// The piece types each move card type moves. A copy of the engine's hand.js CARD_MOVES too, kept the same by the same test.
const CARD_MOVES = { p: "p", m: "nb", r: "r", q: "q" };

// The card or one of its versions (the engine keys a version base-rarity)
function isCard(key, base) {
	return key === base || String(key).startsWith(base + "-");
}

/**
 * @description The player's hand in the order the table lays it out: the King card (while they hold it), the move cards,
 * the actives, the passive, the curses. Each card as the view has it, plus its kind ("king", "move", "active", "passive"
 * or "curse"). Fields it doesn't know (denied, stopping) are kept and never read.
 * @param  {[object]} view [cards.view]
 * @return {[array]} cards
 */
function handCards(view) {
	const player = view.players[view.you] || {};
	return [
		...(player.king ? [{ id: "king", key: "king", kind: "king" }] : []),
		...(player.moves || []).map((card) => ({ ...card, kind: "move" })),
		...(player.actives || []).map((card) => ({ ...card, kind: "active" })),
		...(player.passive ? [{ ...player.passive, kind: "passive" }] : []),
		...(player.curses || []).map((card) => ({ ...card, kind: "curse" })),
	];
}

// The player's own passives waiting in Board Effects
function placedPassives(view) {
	return (view.effects || []).filter((effect) => effect && effect.owner === view.you && effect.card).map((effect) => effect.card);
}

module.exports = { PIECE_VALUE, CARD_MOVES, isCard, handCards, placedPassives };
