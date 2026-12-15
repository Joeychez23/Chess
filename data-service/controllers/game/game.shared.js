/*
 *  game.shared.js  --  data service
 *	Game Routes: shared steps
 *  The steps more than one kind of game route takes: answering a new game, reading a start position or a card game's state,
 *  and the player lookups friend games need (their last side, their open game, their sent invite, their username)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { retrieveGame, retrieveUser, initializeUser, saveLastColor, pruneOpenGames, pruneInvites, deleteInvite } = require("../../db/index.js");
const { checkStartFen } = require("../../utils/validate.js");
const { gameOpen, gamePending, playerInGame } = require("../../utils/games.js");
const { refuse } = require("../../utils/refuse.js");

// A card game's engine state (JSON) in UTF-8 bytes, under DynamoDB's 400 KB item limit. data-service/index.js sets CARDS_BODY_LIMIT from it
const CARDS_STATE_BYTES = 300000;

/* ---------------------------------------------------------------- */
// New Games
/* ---------------------------------------------------------------- */
/**
 * @description Answers initializeGame's response, a lost race for the game id (409) is refused like a read that found the id taken
 * @param  {[object]} response [initializeGame's { status, game_data, message }]
 */
function created(req, res, response) {
	if (response.status == 409) { return refuse(req, res, 409, response.message); }
	return res.json(response);
}

/**
 * @description A body's start_fen, checked by checkStartFen (validate.js). Not a string is refused, blank is the standard position
 * @return {[object]} position [{ fen } (false = the standard position) | { message }]
 */
function readStartFen(value) {
	if (value !== undefined && value !== null && typeof value != "string") { return { message: "Invalid FEN" }; }
	return checkStartFen(value);
}

/**
 * @description True for a card game's engine state: a JSON string of at most CARDS_STATE_BYTES bytes
 */
function isCardsState(state) {
	if (typeof state != "string" || Buffer.byteLength(state) > CARDS_STATE_BYTES) { return false; }
	try {
		JSON.parse(state);
	} catch {
		return false;
	}
	return true;
}

/* ---------------------------------------------------------------- */
// Players' Games
/* ---------------------------------------------------------------- */
/**
 * @description The side a player's last game had, for the Alternate color. Only read when the pick needs it
 * @param  {[object]} params [the new game's start settings]
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[boolean]} ai [true = their AI games, false = their friend games]
 * @return {[string]} color ["w" or "b", undefined when it isn't needed or they have no last game]
 */
async function lastColor(params, playerId, ai) {
	if (params.color != "alternate") { return undefined; }
	const user = (await retrieveUser(playerId, true)).user_data;
	return (ai ? user?.last_ai_color : user?.last_friend_color)?.S;
}

/**
 * @description Saves both players' sides when a friend game starts
 * @param  {[object]} gameData [friend game item]
 */
async function saveFriendColors(gameData) {
	await Promise.all([saveLastColor(gameData.white_player_id.S, false, "w"), saveLastColor(gameData.black_player_id.S, false, "b")]);
}

/**
 * @description A signed in player's open AI game or friend game, they only have one of each at a time (expired games are pruned first)
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[boolean]} ai [true = the AI game, false = the friend game]
 * @return {[object]} gameData [the game item, null when there's none open]
 */
async function currentGame(playerId, ai) {
	const userData = (await retrieveUser(playerId, true)).user_data;
	return userData ? listedGame(userData, ai) : null; // No row: no games yet
}

/**
 * @description currentGame from a row that's already read
 * @param  {[object]} userData [user_db item, its open games are pruned here]
 * @param  {[boolean]} ai [true = the AI game, false = the friend game]
 * @return {[object]} gameData [the game item, null when there's none open]
 */
async function listedGame(userData, ai) {
	const pruned = await pruneOpenGames(userData);
	return readOpenGame(ai ? pruned.ai_game_id : pruned.friend_game_id);
}

/**
 * @param  {[string]} gameId [a game id, or none]
 * @return {[object]} gameData [the game item while it's open, null otherwise]
 */
async function readOpenGame(gameId) {
	const gameData = gameId && (await retrieveGame(gameId, true)).game_data;
	return gameData && gameOpen(gameData) ? gameData : null;
}

/**
 * @description currentGame's friend game check before a friend game starts, plus the claim the start saves with it (db.users.js startWithClaims).
 * open_friend_game comes from the same read as the game lists, so a start that saves after it fails this claim instead of slipping past
 * the check. A game it names that's open counts even before it's on the game lists. A missing row is made, the claim needs one
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[object]} check [{ current (their open friend game, null when there's none), claim: { playerId, seen } }]
 */
async function friendGameCheck(playerId) {
	const userData = (await retrieveUser(playerId, true)).user_data || (await initializeUser(playerId)).user_data;
	const seen = userData.open_friend_game?.S || null; // Read before the prune, which can read the row again
	const current = (await listedGame(userData, false)) || (await readOpenGame(seen));
	return { current, claim: { playerId, seen } };
}

/**
 * @description Cancels a player's sent invite, if they have one
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[object]} gameData [the invite that was deleted, null when there was none]
 */
async function dropSentInvite(playerId) {
	const user = await retrieveUser(playerId, true);
	if (!user.user_data) { return null; }
	const sent = (await pruneInvites(user.user_data)).sent_invite;
	if (!sent) { return null; }
	const response = await retrieveGame(sent.game_id, true);
	// Answered since
	if (!response.game_data || !gamePending(response.game_data)) { return null; }
	const deleted = await deleteInvite(response.game_data);
	return deleted.status == 200 ? response.game_data : null;
}

/**
 * @description A player's username, the name friends see on new invites & rematches
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @return {[string]} username [null when they haven't picked one]
 */
async function username(playerId) {
	return (await retrieveUser(playerId)).user_data?.username?.S || null;
}


/* ---------------------------------------------------------------- */
// Load Game
/* ---------------------------------------------------------------- */
/**
 * @description What a read that closed the game on time adds to the route's answer, so the chess server tells both players (#565)
 * @param  {[object]} response [retrieveGame's, timed_out: true when this read closed the game]
 * @return {[object]} closed [{ timed_out: true, closed_game } | null when the read didn't close it]
 */
function closedOnRead(response) {
	return response.timed_out ? { timed_out: true, closed_game: response.game_data } : null;
}

/**
 * @description Reads the game a route acts on & checks the requester plays in it, in this order: a missing game answers the read as it is, a
 * requester who isn't in it is refused (403), then, when their message is given, a PENDING game (409 pending) & a game that isn't open (409 open)
 * @param  {[object]} options [{ consistent (true by default, false = an eventually consistent read), pending (message), open (message) }]
 * When the read closed the game on time, whatever the route answers (refused or not) carries { timed_out: true, closed_game } (index.js), so the
 * chess server still tells both players (#565)
 * @return {[object]} game [{ response (retrieveGame's), gameData, playerId } | null when it answered]
 */
async function loadGame(req, res, { consistent = true, pending, open } = {}) {
	const response = await retrieveGame(req.params.gameId, consistent);
	// Game not found
	if (!response.game_data) {
		res.json(response);
		return null;
	}
	const gameData = response.game_data;
	res.locals.closed = closedOnRead(response);
	const playerId = playerInGame(req.player, gameData);
	if (!playerId) {
		refuse(req, res, 403, "Player is not in this game");
		return null;
	}
	if (pending && gamePending(gameData)) {
		refuse(req, res, 409, pending);
		return null;
	}
	if (open && !gameOpen(gameData)) {
		refuse(req, res, 409, open);
		return null;
	}
	return { response, gameData, playerId };
}


module.exports = { loadGame, closedOnRead, created, readStartFen, isCardsState, lastColor, saveFriendColors, currentGame, friendGameCheck, dropSentInvite, username };
