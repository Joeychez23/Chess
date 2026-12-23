/*
 *  dataClient.games.js  --  chess server
 *	Data Service Client: games
 *  Part of dataClient.js, which every other file requires (the tests patch its functions there)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { call, serverCall } = require("./dataClient.call.js");


/* ---------------------------------------------------------------- */
// Games
/* ---------------------------------------------------------------- */
/**
 * @description A game, only for a player in it
 * @param  {[string]} gameId [game id]
 * @param  {[boolean]} consistent [true = a strongly consistent read, to see a save another request just made]
 * @return {[object]} response [{ status, game_data, message } | { status: 401 | 403 } (not the requester's game)
 * | { status: 404, "Game data not found" }]
 */
function retrieveGame(gameId, consistent) {
	return call("GET", `/games/${encodeURIComponent(gameId)}${consistent ? "?consistent=true" : ""}`);
}

/**
 * @description The requester's move, played on the stored board. A move that ends the game closes it (and rates a
 * friend game)
 * @param  {[array]} move [[from, to]]
 * @param  {[string]} promotion ["q", "r", "b" or "n", left out for any other move]
 * @param  {[number]} lagMs [a timed game's measured round trip in ms, given back on the clock; 0 or left out = not sent]
 * @return {[object]} response [{ status, game_data, message }, { status: 200, game_data (closed), timed_out: true } when the mover's flag fell]
 */
function saveMove(gameId, move, promotion, lagMs) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/move`, { from: move[0], to: move[1], promotion: promotion || undefined, lag_ms: lagMs || undefined });
}

/**
 * @description Closes a timed game whose flag fell (the chess server's timer), for no player
 * @return {[object]} response [{ status, game_data, timed_out: true } when this closed it, otherwise the game as it is]
 */
function flagGame(gameId) {
	return serverCall("POST", `/games/${encodeURIComponent(gameId)}/flag`);
}

/**
 * @description The AI's move (from the engine) in the requester's AI game, only on the AI's turn
 * @param  {[object]} move [{ from, to, promotion }]
 */
function saveAiMove(gameId, move) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/ai-move`, { from: move.from, to: move.to, promotion: move.promotion || undefined });
}

/**
 * @description AI games: takes back the requester's last move and the AI's reply to it, if it made one. Friend games:
 * a press of Takeback, which is the requester's request or accepts the opponent's
 * @return {[object]} response [{ status, game_data, message } | { status, requested: true, message }, 409 when it's
 * refused or a move landed first]
 */
function takeback(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/takeback`);
}

/**
 * @description The asked player turns a takeback down (friend games)
 * @return {[object]} response [{ status, declined: true, message }, 409 when the request already ended]
 */
function declineTakeback(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/takeback/decline`);
}

/**
 * @description The opening of the position a move just saved, only saved while that is still the game's board
 * @param  {[string]} board [the position's FEN]
 * @param  {[object]} opening [{ eco, name } from utils/openings.js]
 */
function saveOpening(gameId, board, opening) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/opening`, { board, eco: opening.eco, name: opening.name });
}

/**
 * @description The requester gives up an open game, the other side wins
 */
function forfeit(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/forfeit`);
}

/**
 * @description A press of Offer Draw: the requester's offer, or accepts the opponent's
 * @return {[object]} response [{ status, game_data, message } when it closed the game | { status, offered: true, message }]
 */
function offerDraw(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/draw`);
}

/**
 * @description The offered player turns the draw down (friend games)
 * @return {[object]} response [{ status, declined: true, message }]
 */
function declineDraw(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/draw/decline`);
}

/**
 * @description The AI's answer to the requester's offer
 * @param  {[boolean]} accept [true draws the game]
 * @return {[object]} response [{ status, game_data, message } when accepted | { status, declined: true, message }]
 */
function answerAiDraw(gameId, accept) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/draw/ai-answer`, { accept });
}

/**
 * @description Both players' ratings, for the game menu
 * @return {[object]} response [{ status, ratings: { player id: { rating, rated_games } } }]
 */
function retrieveRatings(gameId) {
	return call("GET", `/games/${encodeURIComponent(gameId)}/ratings`);
}

/**
 * @description A friend game for a signed in player who isn't in it (#104, spectating)
 * @return {[object]} response [{ status, game_data, timed_out } | { status: 403, "This game can't be watched" } | { status: 404 }]
 */
function retrieveWatchGame(gameId) {
	return call("GET", `/games/${encodeURIComponent(gameId)}/watch`);
}

/**
 * @description The friend games being played that can be watched, newest move first (#106)
 * @return {[object]} response [{ status, games: [{ game_id, white_name, black_name }] }]
 */
function retrieveLiveGames() {
	return call("GET", "/games/live");
}

/**
 * @description A friend game's chat as one of its players sees it (#107)
 * @return {[object]} response [{ status, messages: [{ color, at, text }], mine, theirs ("on" | "quick" | "off") } | 403 | 404]
 */
function retrieveChat(gameId) {
	return call("GET", `/games/${encodeURIComponent(gameId)}/chat`);
}

/**
 * @description Saves the requester's chat message in their friend game. The text is already cleaned (utils/chatFilter.js)
 * @return {[object]} response [{ status, chat: { color, at, text } } | 400 | 403 (chat off, quick only, blocked, not their game)]
 */
function sendChat(gameId, text) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/chat`, { text });
}

/**
 * @description Reports the opponent, or one of their chat messages (#110)
 * @param  {[object]} body [{ at (the message's time, left out for the player), reason, note, block }]
 * @return {[object]} response [{ status } | 400 | 403 | 409 "Already reported"], with player_id (the blocked player, to tell their Home) when block saved
 */
function reportGame(gameId, body) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/report`, body);
}

/**
 * @description Blocks the requester's opponent in a friend game (#110)
 * @return {[object]} response [{ status, player_id (the blocked player, to tell their Home), message }]
 */
function blockOpponent(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/block`, {});
}

/**
 * @description The newest reports, for an admin (#110)
 * @return {[object]} response [{ status, reports } | 403]
 */
function retrieveReports() {
	return call("GET", "/reports");
}

/**
 * @description A signed in player's new game vs the AI. The data service draws the side when the color is random.
 * @param  {[object]} settings [{ color, level, start_fen }], the data service makes the game id
 */
function newAiGame(settings) {
	return call("POST", "/games/ai", settings);
}

/**
 * @description A guest's game vs the AI: their own is reset, any other id gets a new game (the id used is in game_data)
 * @param  {[object]} settings [{ game_id, color, side, level, start_fen }]
 */
function newGuestGame(settings) {
	return call("POST", "/games/guest", settings);
}

/**
 * @description A Chess Cards game vs the AI for the requester (signed in or a guest). The data service makes the game id
 * and stores the engine's state as sent.
 * @param  {[object]} settings [{ color, level, state (the engine's state, a JSON string), fen (its board) }]
 * @return {[object]} response [{ status, game_data (cards_version 1), message }, guest_token for a guest]
 */
function newCardsGame(settings) {
	return call("POST", "/games/cards", settings);
}

/**
 * @description Saves a card game's new engine state, only on the version it was made from
 * @param  {[number]} version [the cards_version the state was made from]
 * @param  {[string]} state [the engine's state as a JSON string]
 * @param  {[object]} extra [{ fen, winner and reason when the game ended }]
 * @return {[object]} response [{ status, game_data (cards_version + 1), message }, 409 "Board changed before the move
 * saved" when another save landed first]
 */
function saveCardsState(gameId, version, state, extra) {
	return call("PUT", `/games/${encodeURIComponent(gameId)}/cards`, { version, state, ...extra });
}

/**
 * @description The requester invites a friend, a PENDING game. The names come from the usernames, else the screennames.
 * With replace_current their open friend game is forfeited & their sent invite dropped, after every refusal check & before the invite is made.
 * @param  {[object]} details [{ opponent_id, color, start_fen, takebacks, days_per_move, spectators, time_control, replace_current }], the
 * data service makes the game id
 * @return {[object]} response [{ status, game_data, forfeited, dropped_invites } | { status: 409, game_id } (a friend
 * game is open)]
 */
function invite(details) {
	return call("POST", "/games/invite", details);
}

/**
 * @description The invited player accepts. With replace_current their open friend game is forfeited first (after the
 * check that the inviter isn't busy).
 * @return {[object]} response [{ status, game_data, forfeited, dropped_invites } | { status: 409, game_id } (a friend
 * game is open) | { status: 409, "They're in another game now" }]
 */
function accept(gameId, replaceCurrent) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/accept`, replaceCurrent ? { replace_current: true } : undefined);
}

/**
 * @description The requester makes a challenge link, a PENDING game with the other seat empty. With replace_current their open friend game
 * is forfeited & their sent invite dropped, after every refusal check & before the link is made.
 * @param  {[object]} details [{ color, start_fen, takebacks, days_per_move, spectators, time_control, replace_current }], the data service
 * makes the game id
 * @return {[object]} response [{ status, game_data, forfeited, dropped_invites } | { status: 409, game_id } (a friend
 * game is open)]
 */
function challenge(details) {
	return call("POST", "/games/challenge", details);
}

/**
 * @description What the join screen shows, for any signed in player with the link
 * @return {[object]} response [{ status, open, name, player_color, start_params } | { status: 404, "Game data not found" }
 * (not a challenge link)]
 */
function retrieveChallenge(gameId) {
	return call("GET", `/games/${encodeURIComponent(gameId)}/challenge`);
}

/**
 * @description The requester takes a challenge link's empty seat. With replace_current their open friend game is
 * forfeited.
 * @return {[object]} response [{ status, game_data, forfeited, dropped_invites } | { status: 409, game_id } (a friend
 * game is open) | { status: 409, "Game is taken" }]
 */
function join(gameId, replaceCurrent) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/join`, replaceCurrent ? { replace_current: true } : undefined);
}

/**
 * @description Either player deletes a PENDING invite
 * @return {[object]} response [{ status, game_data (the invite as it was), message }]
 */
function decline(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/decline`);
}

/**
 * @description A press of Rematch on a friend game that's over
 * @return {[object]} response [{ status, waiting, expires_in } | { status, new_game_id, game_data, dropped_invites }
 * (this press started it) | { status: 409 }]
 */
function rematch(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/rematch`);
}

/**
 * @description The player who pressed Rematch takes it back
 * @return {[object]} response [{ status, cancelled, message }, cancelled: false when the rematch already started]
 */
function cancelRematch(gameId) {
	return call("POST", `/games/${encodeURIComponent(gameId)}/rematch/cancel`);
}

/* ---------------------------------------------------------------- */
// The Server's Own Game Calls
/* ---------------------------------------------------------------- */
/**
 * @description Makes the online game of two matched players (#86), for no player: only the chess server pairs
 * @param  {[array]} players [two player ids]
 * @param  {[object]} timeControl [one of TIME_CONTROLS]
 * @return {[object]} response [{ status: 200, game_data } | 409 with busy: [ids in a friend game] | 403 with blocked: true | 404 with missing: [ids without a row] | 400]
 */
function matchGame(players, timeControl) {
	return serverCall("POST", "/games/match", { players, time_control: timeControl });
}

/**
 * @description Saves a finished game's review (#91), for no player: only the chess server makes one. Written once, a second save gets the first
 * @param  {[string]} gameId
 * @param  {[object]} review [buildReview's answer (utils/review.js)]
 * @return {[object]} response [{ status: 200, review } | 400 | 404 | 409 "Game is not over": the game isn't over, or the save was refused
 * because the game's expiry changed since the read or two writes collided twice]
 */
function saveReview(gameId, review) {
	return serverCall("POST", `/games/${encodeURIComponent(gameId)}/review`, { review });
}

/**
 * @description A reviewed game's saved review (#587: it has its own item, the game only says reviewed), for no player: the review route has
 * already checked the asker is in the game
 * @param  {[string]} gameId
 * @return {[object]} response [{ status: 200, review } | 404 none]
 */
function loadReview(gameId) {
	return serverCall("GET", `/games/${encodeURIComponent(gameId)}/review`);
}


module.exports = { retrieveGame, saveMove, flagGame, saveAiMove, takeback, declineTakeback, saveOpening, forfeit, offerDraw, declineDraw, answerAiDraw, retrieveRatings, retrieveWatchGame, retrieveLiveGames, retrieveChat, sendChat, reportGame, blockOpponent, retrieveReports, newAiGame, newGuestGame, newCardsGame, saveCardsState, invite, accept, challenge, retrieveChallenge, join, decline, rematch, cancelRematch, matchGame, saveReview, loadReview };
