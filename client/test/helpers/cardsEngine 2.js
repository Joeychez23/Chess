/*
 *  cardsEngine.js  --  chess frontend test helper
 *	Small pieces for tests that play the cards engine: a duel card by name, a deep copy, & a seeded game where a pawn's owner plays a duel card.
 *	The card a game plays must be registered (cards-engine/cards/index.js register) by the test first.
 *
 */

const { newGame } = require("../../../cards-engine/index.js");
const { fromFen, sqIndex } = require("../../../cards-engine/board.js");
const hand = require("../../../cards-engine/hand.js");

const RANKS = "23456789TJQKA";
const C = (x) => ({ r: RANKS.indexOf(x[0]) + 2, s: x[1] }); // A DUEL CARD: "9c" IS THE NINE OF CLUBS, "Th" THE TEN OF HEARTS
const json = (x) => JSON.parse(JSON.stringify(x));

// A SEEDED GAME: WHITE (THE PLAYER) HOLDS key (A VERSION OF ALL OR NOTHING) & PLAYS IT ON ITS e4 PAWN (piece: ANOTHER), OR CARD GUY (BLACK) ON ITS e7 PAWN.
// RETURNS THE STATE, WHO PLAYS & THE ACTION, NOT YET APPLIED
function duelStart({ seed = 1, cardGuy = false, piece = "P", key = "all-or-nothing" } = {}) {
	const s = newGame({ cardGuy: "b", level: 1300, seed }), player = cardGuy ? "b" : "w", sq = cardGuy ? "e7" : "e4";
	s.board = fromFen(cardGuy ? "4k3/4p3/8/8/8/8/8/4K3 b - - 0 1" : `4k3/8/8/8/4${piece}3/8/8/4K3 w - - 0 1`);
	const c = hand.newCard(s, key);
	s.players[player].actives = [c];
	return { s, player, action: { type: "active", card: c.id, target: { piece: s.board.sq[sqIndex(sq)].id } } };
}

module.exports = { C, json, duelStart };
