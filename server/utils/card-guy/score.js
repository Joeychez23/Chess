/*
 *  score.js  --  chess server
 *	Card Guy: the card score
 *  What a card did that a chess engine can't see (statuses, curses, cards won and lost, a waiting passive, a lost turn), in centipawns, added to the board's evaluation.
 *
 */

const { kingCard } = require("../../../cards-engine/hand.js");
const { other } = require("../../../cards-engine/board.js");
const { CARDS } = require("../../../cards-engine/cards/index.js");

// Piece values (cp)
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900 };
// Starting values (cp), tuned with the balance report
const WEIGHTS = {
	warded: 120, frozenEnemy: 90, shakenEnemy: 60, markedOwn: -40, curseGiven: 150, curseHeld: -150,
	cardLost: -35, cardGained: 35, passiveWaiting: 80, turnSkipped: -200, enemyPassiveCancelled: 80,
};
// Weighed by how many more (or fewer) there are after
const COUNTED = ["warded", "frozenEnemy", "shakenEnemy", "markedOwn", "curseGiven", "curseHeld", "passiveWaiting"];
// What the piece is worth after its next win (a pawn: knight or bishop)
const DUEL_NEXT = { p: 325, n: VALUE.r, b: VALUE.r, r: VALUE.q };

// The cards a lost duel takes (hand.discardRandom), the King card under a Hollow Crown too
function held(player) {
	return player.moves.length + player.actives.length + (player.passive ? 1 : 0) + kingCard(player).length;
}

// color's pieces with the status s
function withStatus(state, color, s) {
	return state.board.sq.filter((q) => q && q.c === color && (state.statuses[q.id] || []).some((e) => e.s === s)).length;
}

/**
 * @description What the card score counts in a state, from me's side
 * @param  {[object]} state [engine state]
 * @param  {[string]} me ["w" or "b"]
 * @return {[object]} counts
 */
function counts(state, me) {
	const p = state.players[me];
	const o = state.players[other(me)];
	return {
		warded: withStatus(state, me, "warded"),
		frozenEnemy: withStatus(state, other(me), "frozen"),
		shakenEnemy: withStatus(state, other(me), "shaken"),
		markedOwn: withStatus(state, me, "marked"),
		curseGiven: o.curses.length,
		curseHeld: p.curses.length,
		passiveWaiting: state.effects.filter((e) => e.owner === me).length,
		cards: held(p),
		lostTurns: p.lostTurns || 0,
	};
}

/**
 * @description The card score of an action for me: WEIGHTS times what changed from before to after.
 * While the turn is still open the card just played isn't counted as lost (the end of the turn draws it back)
 * @param  {[object]} before [engine state before the action]
 * @param  {[object]} after [engine state after it]
 * @param  {[string]} me ["w" or "b"]
 * @param  {[array]} events [the action's events: the opponent's cancelled passives are counted from them]
 * @return {[number]} centipawns
 */
function cardScore(before, after, me, events = []) {
	const b = counts(before, me);
	const a = counts(after, me);
	// The turn goes on (a two-move turn, a choice, a duel): the card just played comes back at its refill, it isn't lost
	const open = after.ply === before.ply && !after.result && a.cards < b.cards ? 1 : 0;
	const cards = a.cards - b.cards + open;
	let score = COUNTED.reduce((sum, k) => sum + WEIGHTS[k] * (a[k] - b[k]), 0);
	score += cards < 0 ? WEIGHTS.cardLost * -cards : WEIGHTS.cardGained * cards;
	score += WEIGHTS.turnSkipped * Math.max(0, a.lostTurns - b.lostTurns);
	score += WEIGHTS.enemyPassiveCancelled * events.filter((e) => e.type === "passive-cancelled" && e.player === other(me)).length;
	return score;
}

/**
 * @description All or Nothing's expected value for the next hand of the card duel (a 50/50): half the upgrade's worth minus half of what a loss forfeits
 * (the whole hand and the piece; the epic version no cards, the legendary one no piece). Card Guy plays the card, and goes on after a win, by this number
 * @param  {[object]} state [engine state]
 * @param  {[string]} me ["w" or "b"]
 * @param  {[string]} key [the card's key (a version's own)]
 * @param  {[string]} pieceId [the piece in the duel]
 * @return {[number]} centipawns
 */
function duelValue(state, me, key, pieceId) {
	const q = state.board.sq.find((x) => x && x.id === pieceId);
	if (!q || !DUEL_NEXT[q.t]) { return 0; }
	// The version's stakes, read from its card as cards-engine/duel.js does
	const stakes = CARDS[key] || {};
	const cards = stakes.keepsCards ? 0 : held(state.players[me]);
	const piece = stakes.keepsPiece ? 0 : VALUE[q.t];
	return 0.5 * (DUEL_NEXT[q.t] - VALUE[q.t]) - 0.5 * (cards * -WEIGHTS.cardLost + piece);
}

module.exports = { WEIGHTS, VALUE, cardScore, duelValue };
