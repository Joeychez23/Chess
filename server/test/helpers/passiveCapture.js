/*
 *  passiveCapture.js  --  chess cards engine tests
 *	Shared setup for the capture & check passive tests (test/cards/passiveCapture/): the registry reset to only the cards these tests register,
 *  a game on a FEN with empty hands, placing a passive, a no-op turn, White's e4xd5 and the event helpers
 *
 */

const { ofType, idAt, card, fired, waits, onBareBoard } = require("./cardsKit.js");
const { legalActions, applyAction } = require("../../../cards-engine/index.js");
const { register, reset } = require("../../../cards-engine/cards/index.js");

reset(); // THE ENGINE ENTRY REGISTERS EVERY CARD: THESE TESTS DRAW FROM ONLY THE CARDS THEY REGISTER

const KEYS = ["last-rites", "unjust-retribution", "reinforcements", "retaliation", "bleeding-hand", "hex", "spite", "bounty", "bad-omen", "overwatch", "escape-artist", "grace"];
for (const key of KEYS) register(require("../../../cards-engine/cards/passive/" + key + ".js"));
for (const key of ["t-pass", "t-pass2"]) register({ key, kind: "active", name: key, rarity: "common", text: "", targets: () => [null], play: () => {} });
register({ key: "t-curse", kind: "curse", name: "t-curse", rarity: "common", text: "" });
register({ key: "t-kingguard", kind: "passive", name: "t-kingguard", rarity: "common", text: "", rules: { canCapture: (s, a, t, src) => !(t.t === "k" && t.c === src.owner) } }); // ONLY THE OWNER'S KING SHIELDED: CASTLING PAST A WATCHED SQUARE
register({ key: "t-guard", kind: "passive", name: "t-guard", rarity: "common", text: "", rules: { canCapture: (s, a, t, src) => t.c !== src.owner } }); // A CAPTURE RULE (LIKE HEAVY CAVALRY'S), NOT A STATUS

let n = 0;
const cardless = (s, c) => legalActions(s, c).filter((a) => a.type === "move" && a.card === null);

/**
 * @description Place passive key for owner in Board Effects as card c801, c802...; returns its entry.
 */
function placeNumbered(s, key, owner) {
	const cid = "c" + (800 + ++n), e = { id: cid, owner, card: { id: cid, key }, placedAt: s.ply };
	s.effects.push(e);
	return e;
}

/**
 * @description color spends its turn on a no-op active; returns { state, events }.
 */
function passTurnEvents(s, color) {
	const card = { id: "c" + (900 + ++n), key: "t-pass" };
	s.players[color].actives = [card];
	return applyAction(s, color, { type: "active", card: card.id });
}

/**
 * @description White's pawn card t1 takes e4xd5 on this FEN, with the passive key placed for owner; returns { s, state, events }.
 */
function takeD5(fen, key, owner, setup) {
	const s = onBareBoard(fen);
	s.players.w.moves = [card("p", "t1")];
	if (key) placeNumbered(s, key, owner);
	if (setup) setup(s);
	return { s, ...applyAction(s, "w", { type: "move", card: "t1", from: "e4", to: "d5" }) };
}

/**
 * @description Black's Rd8-e8 checks White, with the passive key (Escape Artist unless told; none for null) placed for White; returns the state.
 */
function checkedByRook(key = "escape-artist") {
	const s = onBareBoard("k2r4/8/8/8/7B/8/8/1R2K3 b - - 0 1");
	s.players.b.moves = [card("r", "t1")];
	if (key) placeNumbered(s, key, "w");
	return applyAction(s, "b", { type: "move", card: "t1", from: "d8", to: "e8" }).state; // BLACK CHECKS WHITE
}

const PAWN = "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1";
const QUEEN = "4k3/8/8/3q4/4P3/8/8/4K3 w - - 0 1";

module.exports = { ofType, idAt, card, fired, waits, cardless, onBareBoard, placeNumbered, passTurnEvents, takeD5, checkedByRook, PAWN, QUEEN };
