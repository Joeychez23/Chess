/*
 *  foresight.js  --  chess cards engine
 *	Active: see a random half (rounded up) of the opponent's hand until the end of your next turn. Rare version: the whole hand; epic: the whole hand for 3 turns.
 *
 */

const { resight, glimpse, onSightEnded } = require("../sight.js");

module.exports = {
	key: "foresight", kind: "active", name: "Foresight", skulls: 0, rarity: "common", random: true,
	text: "See a random half (rounded up) of the opponent's hand until the end of your next turn.",
	turns: 1, whole: false, // A VERSION'S OWN: HOW MANY OF THE PLAYER'S TURNS IT LASTS, AND WHETHER IT SEES THE WHOLE HAND (interdicted-foresight.js READS THEM TOO)
	/**
	 * @description No target (none in check: random).
	 */
	targets: () => [null],
	/**
	 * @description A foresight enchantment (under the base key, every version) lasting this version's turns of player's: the base card's data.ids is a random half (rounded up, state.rng) of the opponent's hidden cards (move cards, actives, a held passive; curses are shown anyway); a whole-hand version's data.all (so seen.all: view.js shows every card held, those drawn later too). Then players[player].seen rebuilt from player's sight entries (sight.js): given on player's own turn it is fresh, so a 1-turn one ends at the end of player's next turn.
	 */
	play(ctx, player) {
		if (!this.whole) return glimpse(ctx, player, "foresight", this.turns);
		ctx.enchant(player, "foresight", [], this.turns, { all: true });
		resight(ctx.state, player);
	},
	versions: [
		{ rarity: "rare", whole: true, text: "See the opponent's whole hand until the end of your next turn." },
		{ rarity: "epic", turns: 3, whole: true, text: "See the opponent's whole hand for 3 turns." },
	],
	on: {
		/**
		 * @description Its own entry ended: owner's sight is rebuilt from the sight entries left (another Foresight's, Witness's, Interdicted Foresight's), so its half and its whole-hand sight go and theirs stay.
		 */
		"enchant-ended": onSightEnded,
	},
};
