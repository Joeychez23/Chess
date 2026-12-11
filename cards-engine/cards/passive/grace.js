/*
 *  grace.js  --  chess cards engine
 *	Passive, once per game: a move that would checkmate you is taken back; the opponent must play a different move. Debuff: the opponent draws 1 active card.
 *
 */

const hand = require("../../hand.js");
const turn = require("../../turn/index.js");
const { makeCtx } = require("../../ctx.js");
const { inCheck } = require("../../rules.js");

/**
 * @description It answers an opponent's action that checkmates the owner: index.js applyAction hands undoMate the state
 * from before the action, and the move is barred whatever card plays it. Out of scope (ruling): a mate completed by the
 * owner's own action (their duel pick or their answer to a choice) is not taken back.
 */
module.exports = {
	key: "grace", kind: "passive", name: "Grace", skulls: 2, rarity: "legendary", oncePerGame: true,
	text: "Once per game, a move that would checkmate you is taken back; the opponent must play a different move. Debuff: the opponent draws 1 active card.",
	/**
	 * @description player's action checkmated the owner of a placed Grace (after the
	 * owner's redraw). Returns the state from before the action (state) with the rng and nextId kept advanced (done: the
	 * action's ctx), Grace fired (passive-fired; its key in the owner's used), player drawing 1 active card (the normal
	 * draw; over the cap it is lost), the action barred for the rest of player's turn (state.barred = turn.barKey(action):
	 * a move is barred whatever card plays it), and the events: the action's move events (a spent move card shown only as
	 * "move": it is back in player's hand), passive-fired, the draws, move-undone { player }. With no action left, the
	 * no-legal-action rule: a two-move turn ends; else, and in Mulligan's one-move turn (the free discard doesn't count as
	 * an action left), turn.noAction (redraw, then checkmate by the cards or stalemate). Out of scope: a mate completed by
	 * the owner's own action (a duel pick, an answer to a choice).
	 */
	undoMate(state, player, action, done, graceId) {
		const before = JSON.parse(JSON.stringify(state));
		const ctx = makeCtx(before);
		// As turn.act does: a check standing before the undone action was already announced
		ctx.stood = ["w", "b"].filter((color) => inCheck(before, color));
		Object.assign(before, { rng: done.state.rng, nextId: done.state.nextId, barred: turn.barKey(action) });
		ctx.passiveFired(before.effects.find((entry) => entry.id === graceId));
		hand.drawCard(ctx, player, "active");
		ctx.emit({ type: "move-undone", player });
		// Mulligan's one move: no move left is the automatic redraw, as right after Mulligan (turn.act), whether or not
		// the free discard is still open
		const isMulled = !!before.multi && !!before.multi.mulled;
		if (before.multi && !isMulled && before.multi.player === player && !turn.legalActions(before, player).length) {
			// No other second move: the two-move turn ends
			turn.endTurn(ctx, player);
		} else if ((!before.multi || isMulled) && !before.pending && !before.duel) {
			// An open choice or duel is its own action: no redraw, no stalemate
			turn.noAction(ctx, player);
		}
		// The spent card went back to the hand: don't show it
		const moves = done.events
			.filter((event) => event.type === "move" && event.player === player)
			.map((event) => (event.card && typeof event.card === "object" ? { ...event, card: "move" } : event));
		return { state: before, events: [...moves, ...ctx.events] };
	},
};
