/*
 *  passiveOther.js  --  chess cards engine test helper
 *	Shared setup for test/cards/passiveOther/: the card registry (reset, the passives, actives and curses the tests use, and the test cards t-flag, t-none, t-a, t-b and t-c), fresh games and small state helpers, playActive, placePassive and give.
 *
 */

const { fresh, ofType, ids, byId, fired, waits, movesOf, varied, playActive, placePassive } = require("./cardsKit.js");
const { playerView } = require("../../../cards-engine/index.js");
const hand = require("../../../cards-engine/hand.js");
const { register, reset } = require("../../../cards-engine/cards/index.js");

reset();
register(require("../../../cards-engine/cards/active/foresight.js"));
for (const key of ["interdicted-foresight", "witness", "veto", "echo", "peasant-immunity", "phalanx", "unbroken-line", "pawn-storm"]) register(require("../../../cards-engine/cards/passive/" + key + ".js"));
register({ key: "t-flag", kind: "active", name: "t-flag", rarity: "common", text: "", targets: () => [null], play: (ctx, player) => { ctx.state.flag = player; }, versions: [{ rarity: "rare", text: "" }] });
for (const key of ["double-time", "conscription"]) register(require("../../../cards-engine/cards/active/" + key + ".js"));
register({ key: "t-none", kind: "passive", name: "t-none", rarity: "common", text: "" });
for (const key of ["t-a", "t-b", "t-c"]) register({ key, kind: "active", name: key, rarity: "common", text: "", targets: () => [null], play: () => {} });
for (const key of ["underdog", "four-of-a-kind", "patience"]) register(require("../../../cards-engine/cards/passive/" + key + ".js"));
register(require("../../../cards-engine/cards/curse/mirage.js"));
register(require("../../../cards-engine/cards/active/swap.js"));
register(require("../../../cards-engine/cards/curse/debt.js"));
register(require("../../../cards-engine/cards/curse/hollow-crown.js"));

const IF = "interdicted-foresight";
const hidden = (p) => [...p.moves, ...p.actives, ...(p.passive ? [p.passive] : [])];
const shown = (s, viewer) => playerView(s, viewer).players[viewer === "w" ? "b" : "w"].hand.shown;

/**
 * @description color holds exactly one active, of this key; returns its id.
 */
function give(s, key, color = "w") {
	const c = hand.newCard(s, key);
	s.players[color].actives = [c];
	return c.id;
}

module.exports = { IF, fresh, ofType, ids, byId, hidden, fired, waits, shown, movesOf, varied, playActive, placePassive, give };
