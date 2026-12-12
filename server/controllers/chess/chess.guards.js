/*
 *  chess.guards.js  --  chess server
 *	Chess Routes: who the request is & what they get back
 *  Reading a game or the requester's lists (a read that finds a game out of time closes it, both players are told here),
 *  the opening every game handler shares (loadMyGame, loadPlayerGame), who the requester is in a game, telling the side to move (notifyTurn)
 *  & one run at a time per game (runOnce). reply, httpStatus & userPlayerId live in ../answers.js & are re-exported here
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { isAiGame, playerColor, playerName } = require("../../utils/plainItems.js");
const notifications = require("../../utils/notify/index.js"); // CALLED THROUGH THE MODULE, SO THE TESTS CAN SWAP notify
const { readGuestCookie } = require("../../middleware/auth.js");
const { retrieveGame: readGame, myGames: readMyGames } = require("../../dataClient.js");
const { tellTimeout, tellReadTimeout } = require("../../socket.js");
const { armClock } = require("../../utils/clockTimers.js");
const { userPlayerId, reply, refusal, httpStatus } = require("../answers.js"); // RE-EXPORTED BELOW, SO chess/index.js KEEPS ITS KEYS

/* ---------------------------------------------------------------- */
// Reading Games
/* ---------------------------------------------------------------- */
/**
 * @description The opening a game handler shares: reads the game & answers when the requester can't see it or it isn't there.
 * loadPlayerGame adds the player & mode checks
 * @param  {[object]} req [express request, req.params.gameId is the game]
 * @param  {[object]} res [express response]
 * @param  {[object]} options [{ consistentRead (true = sees every finished save) }]
 * @return {[object]} response [the data service's { status, game_data, message }, null once it has answered]
 */
async function loadMyGame(req, res, { consistentRead } = {}) {
	const response = await retrieveGame(req.params.gameId, consistentRead);
	// The data service only shows a game to a player in it
	if (notYours(response)) {
		notInGame(req, res);
		return null;
	}
	// Game not found
	if (!response.game_data) {
		reply(res, refusal(response));
		return null;
	}
	return response;
}

/**
 * @description The opening every game handler shares: loadMyGame, then the requester must be a player in it, then the game's mode.
 * Each answer is sent here, in that order
 * @param  {[object]} req [express request, req.params.gameId is the game]
 * @param  {[object]} res [express response]
 * @param  {[object]} options [{ consistentRead (true = sees every finished save), cards ("refuse" (default): a card game answers 400 "Use the Chess Cards routes",
 * "only": any other game answers 400 "Not a card game" (cardsController.js), "any": both modes) }]
 * @return {[object]} game [{ response (the data service's read), gameData, playerId }, null once it has answered]
 */
async function loadPlayerGame(req, res, { consistentRead, cards = "refuse" } = {}) {
	const response = await loadMyGame(req, res, { consistentRead });
	if (!response) { return null; }
	const gameData = response.game_data;
	const playerId = playerInGame(req, gameData);
	if (!playerId) {
		notInGame(req, res);
		return null;
	}
	if (cards == "refuse" && gameData.mode == "cards") {
		useCardsRoutes(res);
		return null;
	}
	if (cards == "only" && gameData.mode != "cards") {
		res.status(400).json({ status: 400, message: "Not a card game" });
		return null;
	}
	return { response, gameData, playerId };
}

/**
 * @description Reads a game. A read of a game whose player to move ran out of time closes it (data-service/db/), both players are told here
 * @param  {[string]} gameId [game id]
 * @param  {[boolean]} consistent [true = sees every finished save]
 * @return {[object]} response [the data service's { status, game_data, message }]
 */
async function retrieveGame(gameId, consistent) {
	const response = await readGame(gameId, consistent);
	tellReadTimeout(response);
	if (response.game_data) { armClock(response.game_data); } // A TIMED GAME'S FLAG GETS ITS TIMER (utils/clockTimers.js), A DEPLOY LOST THE OLD ONE
	return response;
}

/**
 * @description The requester's row & game lists. Listing them closes their games that ran out of time, both players are told here
 * @return {[object]} response [the data service's { status, user_data, message }]
 */
async function myGames() {
	const response = await readMyGames();
	for (const gameData of response.user_data?.timed_out_games || []) { tellTimeout(gameData); }
	return response;
}

/* ---------------------------------------------------------------- */
// Who The Requester Is
/* ---------------------------------------------------------------- */
/**
 * @description The requester's player id in this game. Signed in players use their session, a guest's player id is their
 * game's id, from the signed guest_game cookie newGame gave them (the client also keeps it in localStorage) & guests only get AI games.
 * So a guest is only ever in that one game: a guest whose game id is "CHESS_AI" or another player's id isn't in their games
 * @param  {[object]} req [express request, req.user is null for guests]
 * @param  {[object]} gameData [game item]
 * @return {[string]} playerId [null when the requester isn't in the game]
 */
function playerInGame(req, gameData) {
	if (!req.user && !isAiGame(gameData)) { return null; }
	// A guest without the cookie (another browser) isn't in it
	const playerId = req.user ? userPlayerId(req.user) : (readGuestCookie(req)?.gameId || null);
	// Only their own game, not every game with their id on one side ("CHESS_AI" is on every AI game)
	if (!req.user && playerId != gameData.game_id) { return null; }
	if (playerId && (playerId == gameData.white_player_id || playerId == gameData.black_player_id)) { return playerId; }
	return null;
}

/**
 * @description True when the data service refused because the requester isn't in the game (403), or isn't anyone (401: no token or guest cookie).
 * A signed in player's token running out mid-request never gets here, dataClient.js throws for it (401 "SESSION EXPIRED")
 * @param  {[object]} response [a data service answer]
 * @return {[boolean]} refused
 */
function notYours(response) {
	return response.status == 401 || response.status == 403;
}

/**
 * @description Answers a request for a game the requester isn't in. A signed in player whose access token
 * expired looks like a guest, so guests get a 401 & the client re-ups the session and tries again
 */
function notInGame(req, res) {
	if (!req.user) { return res.status(401).json({ status: 401, message: "NOT SIGNED IN" }); }
	return res.status(403).json({ status: 403, message: "Player is not in this game" });
}

/**
 * @description A friend game's side to move is told it's their turn (push & email when they're away, never awaited), unless they made the change
 * themselves: after a move, a join or an accept
 * @param  {[object]} gameData [the game as saved]
 * @param  {[string]} actorId [the requester's player id]
 * @param  {[string]} gameId [game id]
 */
function notifyTurn(gameData, actorId, gameId) {
	const turn = gameData.game_board?.split(" ")[1];
	const toPlayerId = turn == "w" ? gameData.white_player_id : turn == "b" ? gameData.black_player_id : null;
	if (!toPlayerId || toPlayerId == actorId) { return; }
	void notifications.notify("turn", { toPlayerId, fromPlayerId: actorId, gameId, opponentName: nameOf(gameData, actorId), moveDeadline: gameData.move_deadline });
}

/**
 * @description The name a player has in a friend game, what the other player's notification calls them
 * @param  {[object]} gameData [friend game]
 * @param  {[string]} playerId [white or black]
 * @return {[string]} name [null when the game has none]
 */
function nameOf(gameData, playerId) {
	return playerName(gameData, playerColor(playerId, gameData));
}

/**
 * @description One run at a time per key: the first call starts it, calls while it runs share its promise, & it's forgotten once it settles
 * (the AI's turn in chess.play.js, Card Guy's in cardsController.js)
 * @param  {[object]} map [key -> the running promise, declared by the caller]
 * @param  {[string]} key [game id]
 * @param  {[function]} start [() => promise]
 * @return {[object]} promise
 */
function runOnce(map, key, start) {
	if (!map.has(key)) { map.set(key, start().finally(() => map.delete(key))); }
	return map.get(key);
}

/**
 * @description Answers a chess route asked about a Chess Cards game: those are played & read through /api/chess/cards (cardsController.js).
 * Forfeit is the one shared route
 * @param  {[object]} res [express response]
 * @return {[object]} response [{ status: 400, message }]
 */
function useCardsRoutes(res) {
	return res.status(400).json({ status: 400, message: "Use the Chess Cards routes" });
}


module.exports = {
	loadMyGame, loadPlayerGame, retrieveGame, myGames,
	playerInGame, userPlayerId, notYours, notInGame, useCardsRoutes,
	reply, httpStatus, notifyTurn, nameOf, runOnce,
};
