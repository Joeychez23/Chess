/*
 *  bounty.js  --  chess cards engine
 *	Passive: you capture the enemy queen; steal a random card from their hand.
 *
 */

const { other } = require("../../board.js");
const hand = require("../../hand.js");
const { took } = require("../kit.js");

module.exports = {
	key: "bounty", kind: "passive", name: "Bounty", skulls: 0, rarity: "common",
	text: "You capture the enemy queen → steal a random card from their hand.",
	on: {
		/**
		 * @description Owner takes an enemy queen (by a piece or a card): a random move or active card of the opponent's (state.rng; only a move or active card: never the passive, a curse or the King card, not even under Hollow Crown, which names only random discards, forfeits, Pickpocket and Bleeding Hand) moves to owner's hand with a card-taken event { player, from, card }; a card over the slot's cap is lost (lost: true). Fires even when the opponent holds none.
		 */
		capture(ctx, owner, ev) {
			if (!took(owner, ev) || ev.t !== "q") return false;
			const from = other(owner), o = ctx.state.players[from], pool = [...o.moves, ...o.actives];
			if (pool.length) hand.steal(ctx, owner, from, ctx.rng.pick(pool).id);
			return true;
		},
	},
};
