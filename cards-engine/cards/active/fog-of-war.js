/*
 *  fog-of-war.js  --  chess cards engine
 *	Active: for 3 turns the opponent can't see your pieces on your half of the board and isn't sent their legal moves; your hand is visible to them meanwhile (both done by view.js while the enchantment is up). Rare version: the hand stays hidden; epic: hidden hand and 5 turns.
 *
 */

const KEY = "fog-of-war";
const SEES = "the opponent can't see your pieces on your half of the board and isn't shown their legal moves.";

module.exports = {
	key: KEY, kind: "active", name: "Fog of War", skulls: 2, rarity: "uncommon",
	text: "For 3 turns " + SEES + " Debuff: your hand is visible to the opponent while the fog lasts.",
	turns: 3,
	targets: () => [null],
	/**
	 * @description A fog lasting this version's turns of the owner's, put up under its own key: given on player's own turn it is fresh, so it covers the opponent's next turn and ends at the end of player's turns-th next turn. view.js shows the hand only under the base key, so a version enchants under its own key.
	 */
	play(ctx, player) { ctx.enchant(player, this.key, [], this.turns); },
	versions: [
		{ rarity: "rare", skulls: 0, text: "For 3 turns " + SEES + " Your hand stays hidden." },
		{ rarity: "epic", skulls: 0, turns: 5, text: "For 5 turns " + SEES + " Your hand stays hidden." },
	],
};
