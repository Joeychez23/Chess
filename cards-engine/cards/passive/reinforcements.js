/*
 *  reinforcements.js  --  chess cards engine
 *	Passive: your pawn is captured; draw an extra card.
 *
 */

const { lost } = require("../kit.js");

module.exports = {
	key: "reinforcements", kind: "passive", name: "Reinforcements", skulls: 0, rarity: "uncommon",
	text: "Your pawn is captured → draw an extra card.",
	on: {
		/**
		 * @description One of owner's pawns captured by the opponent (by a piece or a card; a removal by owner's own side is not a capture): owner draws a move card (a plain "draw a card").
		 */
		capture(ctx, owner, ev) {
			if (!lost(owner, ev) || ev.t !== "p") return false;
			ctx.draw(owner, 1);
			return true;
		},
	},
};
