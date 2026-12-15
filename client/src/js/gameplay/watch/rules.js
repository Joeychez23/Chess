/*
 *  rules.js  --  chess frontend
 *	Spectator Board Rules (#104)
 *	What the spectator board (/watch/:gameId, watch/index.js) does with a game it just fetched again: slide its one new move in,
 *	set it at once or change nothing. Plus the watcher count's, the title's & a standing offer's texts. No page state, the client tests run it
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { buildPositions } = require("../replay/positions.js"); // EVERY POSITION OF A GAME, WITH THE MOVE THAT LED TO IT
const { t, tn } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (ENGLISH IN NODE)
const { noAnswer } = require("../status/answer.js"); // NO USABLE ANSWER: THE NETWORK OR A 5xx
const { ratingText } = require("../../pages/utils/ratingText.js"); // "1480", OR "1480?" WHILE PROVISIONAL

/* ---------------------------------------------------------------- */
// Watch Step
/* ---------------------------------------------------------------- */
/**
 * @description How the board gets from what it shows to the game just fetched. Exactly one new move after the same moves slides; anything
 * else that changed (several moves, a takeback, another line, a result with no move, a board that differs) is set at once
 * @param  {[object]} shown [{ moves, board, state }: what the board shows]
 * @param  {[object]} fetched [the game from the server: { moves, game_board, state, start_params }]
 * @return {[object]} step [{ kind: "none" } | { kind: "jump" } | { kind: "slide", move } (move: { from, to, promotion, ... } from buildPositions)]
 */
function watchStep(shown, fetched) {
	const before = shown.moves || [];
	const after = fetched.moves || [];
	const samePrefix = before.every(function (san, i) { return after[i] === san; });
	if (samePrefix && after.length === before.length) {
		return fetched.state === shown.state && fetched.game_board === shown.board ? { kind: "none" } : { kind: "jump" };
	}
	if (!samePrefix || after.length !== before.length + 1) { return { kind: "jump" }; }
	try {
		const positions = buildPositions(after, fetched.start_params?.fen);
		return { kind: "slide", move: positions[positions.length - 1].move };
	} catch (err) { // SAVED MOVES THAT CAN'T BE PLAYED: THE SERVER'S BOARD IS SET AS IT IS
		return { kind: "jump" };
	}
}

/* ---------------------------------------------------------------- */
// Texts
/* ---------------------------------------------------------------- */
/**
 * @description The watcher count under the opponent's name, empty (hidden) at none
 * @param  {[number]} count [distinct players watching]
 * @return {[string]}
 */
function watcherText(count) {
	return count > 0 ? tn("{count} watching", "{count} watching", count) : "";
}

/**
 * @description The spectator board's title, "alice vs bob"
 * @param  {[string]} white [white's name, missing = "Player"]
 * @param  {[string]} black [black's name, missing = "Player"]
 * @return {[string]}
 */
function watchTitle(white, black) {
	return `${white || t("Player")} vs ${black || t("Player")}`;
}

/**
 * @description The spectator's line for a standing draw offer & takeback request (#520), empty when neither stands. A move ends them, so the
 * next fetch clears the line
 * @param  {[object]} fetched [the game from the server: { draw_offer, takeback_request ("w" | "b" | null), white_name, black_name }]
 * @return {[string]} "Alice offers a draw", "Bob asks for a takeback", both, or ""
 */
function offerText(fetched) {
	const name = (color) => (color === "w" ? fetched.white_name : fetched.black_name) || t("Player");
	const lines = [];
	if (fetched.draw_offer) { lines.push(t("{name} offers a draw", { name: name(fetched.draw_offer) })); }
	if (fetched.takeback_request) { lines.push(t("{name} asks for a takeback", { name: name(fetched.takeback_request) })); }
	return lines.join(". ");
}

/**
 * @description The names & ratings by a spectator's clocks (#582): the board is white's side, so black's by the top clock. "Bob 1480?" while provisional
 * @param  {[object]} fetched [the game from the server: { white_name, black_name, white_rating, black_rating ({ rating, provisional } | missing) }]
 * @return {[object]} names [{ top, bottom }, for clock/index.js setClockNames]
 */
function watchClockNames(fetched) {
	const caption = (name, rating) => `${name || t("Player")}${rating ? ` ${ratingText(rating)}` : ""}`;
	return { top: caption(fetched.black_name, fetched.black_rating), bottom: caption(fetched.white_name, fetched.white_rating) };
}

/* ---------------------------------------------------------------- */
// Room Events & Refetches
/* ---------------------------------------------------------------- */
/**
 * @description Whether a room event (socket/index.js) came from someone else. A player skips their own (their request already answered);
 * a spectator has no player id & the server sends it the events without one, so it hears them all. An event with no player id (a
 * timeout's game-over) is never a player's own
 * @param  {[object]} data [the event: { game_id, player_id? }]
 * @param  {[string]} playerId [this player, null for a spectator]
 * @return {[boolean]}
 */
function othersEvent(data, playerId) {
	return !playerId || data.player_id != playerId;
}

/**
 * @description Whether a room join (socket/index.js joinGame) fetches the game again. A rejoin does: anything may have happened while
 * offline. A spectator's first join does too: a move made between its page's fetch & the join reached no one in the room yet
 * @param  {[string]} event [the join's socket event: "join-game" (a player) or "watch-game" (a spectator)]
 * @param  {[boolean]} rejoined [this socket joined before (a reconnect)]
 * @return {[boolean]}
 */
function catchesUpOnJoin(event, rejoined) {
	return rejoined || event === "watch-game";
}

/**
 * @description What the spectator board does with a refetch's answer: a 200 is shown, no answer (the network or a 5xx, noAnswer) tries again, any other answer (403, 404: the game can't be watched any more) stops
 * @param  {[object]} fetched [from validate/index.js getWatchGame]
 * @return {[string]} "ok" | "retry" | "stop"
 */
function refetchOutcome(fetched) {
	if (fetched?.status == 200) { return "ok"; }
	return noAnswer(fetched) ? "retry" : "stop";
}

const SLIDE_LIMIT_MS = 3000; // A SLIDE THAT HASN'T LANDED BY THEN IS SET AT ONCE: THE LONGEST IS 7 SQUARES x 263 ms, ABOUT 1.8 s (animate/timing.js)

/**
 * @description Whether startSlide (moves/board.js) really started the slide: a tile on the from square is sliding. When it isn't, nothing
 * will ever land, so the spectator board sets the game at once instead of waiting
 * @param  {[array]} tiles [game.tiles, right after startSlide]
 * @param  {[string]} from [the move's from square, "e2"]
 * @return {[boolean]}
 */
function slideStarted(tiles, from) {
	return tiles.some(function (tile) { return tile.square === from && tile.isSliding; });
}


module.exports = { watchStep, watcherText, watchTitle, offerText, watchClockNames, othersEvent, catchesUpOnJoin, refetchOutcome, slideStarted, SLIDE_LIMIT_MS };
