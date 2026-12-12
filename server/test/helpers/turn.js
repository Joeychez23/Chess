/*
 *  turn.js  --  chess cards engine tests
 *	Shared setup for the turn tests in test/cards/turn/: the registry reset to two test cards (an active playable only inside
 *	withActive, and a passive), game builders and action helpers
 *
 */

const { fresh, onBoard, card } = require("./cardsKit.js");
const { legalActions, applyAction } = require("../../../cards-engine/index.js");
const { register, reset } = require("../../../cards-engine/cards/index.js");

reset(); // THE ENGINE ENTRY REGISTERS EVERY CARD: THESE TESTS DRAW FROM ONLY THE CARDS THEY REGISTER

// TEST-ONLY CARDS: AN ACTIVE (PLAYABLE ONLY WHILE activeOn; ITS PLAY RUNS onPlay, ELSE DOES NOTHING) AND A PASSIVE
let activeOn = false, onPlay = null;
register({ key: "test-active", kind: "active", name: "Test Active", rarity: "common", text: "", targets: () => (activeOn ? [null] : []), play: (ctx, player, target) => onPlay && onPlay(ctx, player, target) });
register({ key: "test-passive", kind: "passive", name: "Test Passive", rarity: "common", text: "" });

/**
 * @description Run fn with test-active playable, its play running play(ctx, player, target) when given; both are off again after.
 */
function withActive(fn, play = null) {
	activeOn = true;
	onPlay = play;
	try { return fn(); } finally { activeOn = false; onPlay = null; }
}

const first = (s, c, type) => legalActions(s, c).find((a) => a.type === type);
const playFirst = (s, c, type) => applyAction(s, c, first(s, c, type)).state;
const types = (s, c) => [...new Set(legalActions(s, c).map((a) => a.type))].sort();
const placeTestPassive = (s, c) => { const t = JSON.parse(JSON.stringify(s)); t.players[c].passive = { id: "tp" + t.ply, key: "test-passive" }; return applyAction(t, c, { type: "passive" }).state; }; // A TURN WITHOUT A MOVE

module.exports = { fresh, onBoard, card, withActive, first, playFirst, types, placeTestPassive };
