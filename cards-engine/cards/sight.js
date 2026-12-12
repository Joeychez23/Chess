/*
 *  sight.js  --  chess cards engine
 *	A player's sight of the opponent's hand (players[x].seen), rebuilt from the enchantments that give it (Foresight, Witness, Interdicted Foresight), so one ending never wipes another's.
 *
 */

const { other } = require("../board.js");
const { baseKey } = require("./index.js");

const SIGHT = ["foresight", "witness", "interdicted-foresight"]; // THE ONLY CARDS WHOSE ENCHANTMENT data.ids / data.fake / data.all MEAN SIGHT

/**
 * @description True for an enchantment entry that gives sight (its card's baseKey is in SIGHT).
 */
const isSight = (e) => SIGHT.includes(baseKey(e.key));

/**
 * @description The cards of player's a sight can show: move cards, actives, a held passive, in that order (curses are
 * shown anyway).
 */
function hiddenCards(player) {
	return [...player.moves, ...player.actives, ...(player.passive ? [player.passive] : [])];
}

/**
 * @description owner's seen rebuilt from owner's sight enchantments (isSight): ids = every entry's data.ids, fake = every entry's data.fake whose id the opponent still holds as a move, active or passive card (one fake per id), all = whether any entry has data.all; null when they give nothing.
 */
function resight(state, owner) {
	const live = state.enchant.filter((e) => e.owner === owner && e.data && isSight(e)), o = state.players[other(owner)];
	const held = new Set(hiddenCards(o).map((c) => c.id));
	const fake = live.flatMap((e) => e.data.fake || []).filter((f, i, a) => held.has(f.id) && a.findIndex((x) => x.id === f.id) === i); // A FAKE GOES WITH THE CARD WHOSE ID IT WEARS
	const seen = { ids: [...new Set(live.flatMap((e) => e.data.ids || []))], fake, all: live.some((e) => !!e.data.all) };
	state.players[owner].seen = seen.ids.length || fake.length || seen.all ? seen : null;
}

/**
 * @description owner glimpses a random half (rounded up, state.rng) of the opponent's hiddenCards: an enchantment of key
 * for turns of owner's turns with those ids (data.ids), then owner's sight rebuilt (Foresight, Interdicted Foresight's
 * rare version).
 */
function glimpse(ctx, owner, key, turns) {
	const ids = ctx.rng.shuffle(hiddenCards(ctx.state.players[other(owner)]).map((card) => card.id));
	ctx.enchant(owner, key, [], turns, { ids: ids.slice(0, Math.ceil(ids.length / 2)) });
	resight(ctx.state, owner);
}

/**
 * @description A sight card's enchant-ended handler: its own entry (no card) ended, so owner's sight is rebuilt from the
 * sight entries left (another Foresight's, Witness's, Interdicted Foresight's stay).
 */
function onSightEnded(ctx, owner, ev, entry) {
	if (!entry.card) resight(ctx.state, owner);
	return false;
}

module.exports = { resight, isSight, hiddenCards, glimpse, onSightEnded };
