/*
 *  cards/kit.js  --  chess cards engine
 *	The words the card files share: who captured whom, a curse paid off or passed back by a capture, a player's own
 *	enchantments of one card, a cardless move, a curse cleared by discarding. Required only by card files.
 *
 */

const { other } = require("../board.js");
const hand = require("../hand.js");
const { moveAction } = require("../turn/turn.move.js");

/**
 * @description True when the capture event ev took one of owner's pieces and the opponent took it. A removal (a capture
 * event whose player is the piece's own, c: duel.js, Opposing Finality) is not a capture.
 */
const lost = (owner, ev) => ev.c === owner && ev.player !== owner;

/**
 * @description True when the capture event ev is owner taking an enemy piece.
 */
const took = (owner, ev) => ev.player === owner && ev.c !== owner;

/**
 * @description A curse's capture handler: its holder captured an enemy piece, so the curse clears (Debt, Hunger). Fires.
 */
function paidByCapture(ctx, owner, ev, src) {
	if (!took(owner, ev)) return false;
	ctx.clearCurse(owner, src.card);
	return true;
}

/**
 * @description A passable curse's capture handler: its holder captured an enemy piece, so it clears and a new one of
 * key goes back to the opponent, with no wait (Leech, Mirage). stays(src): true when this one doesn't pass yet. Fires.
 */
function passBack(key, stays) {
	return (ctx, owner, ev, src) => {
		if (!took(owner, ev) || (stays && stays(src))) return false;
		ctx.clearCurse(owner, src.card);
		ctx.giveCurse(other(owner), key, owner, { wait: false });
		return true;
	};
}

/**
 * @description owner's live enchantments under exactly this key (a version enchants under its own key).
 */
const enchantsOf = (state, owner, key) => state.enchant.filter((entry) => entry.key === key && entry.owner === owner);

/**
 * @description The cardless move action that plays the move mv (promotion only when it promotes).
 */
const cardless = (mv) => moveAction(null, mv);

/**
 * @description A curse's clear action: the card or cards it names (action.discard: an id, or a list of ids) are
 * discarded in order, then the curse clears (Leech, Shackles, Hollow Crown).
 */
function payAndClear(ctx, player, action, src) {
	for (const id of Array.isArray(action.discard) ? action.discard : [action.discard]) hand.discard(ctx, player, id);
	ctx.clearCurse(player, src.card);
}

module.exports = { lost, took, paidByCapture, passBack, enchantsOf, cardless, payAndClear };
