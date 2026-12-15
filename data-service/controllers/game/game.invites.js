/*
 *  game.invites.js  --  data service
 *	Game Routes: invites & challenge links
 *  A friend game starts PENDING, from an invite or a challenge link, and opens when the other player accepts it or takes the link's
 *  empty seat. One friend game at a time: starting one can forfeit the player's open one and cancels their sent invite
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { initializeGame, retrieveGame, closeGame, acceptInvite, takeOpenSeat, deleteInvite, blockedEither } = require("../../db/index.js");
const {
	playerInGame, playerColor, inviterId, playerName, gameOpen, gamePending, openSeat, startParams, newStartParams, pickSides, isId,
	readTimeControl, DAYS_PER_MOVE, OPEN_SEAT, otherColor,
} = require("../../utils/games.js");
const { refuse } = require("../../utils/refuse.js");
const gameShared = require("./game.shared.js");

// An invite's screenname from Auth0 (usernames are 3 - 20)
const NAME_LENGTH = 50;
// A block either way (#111): the blocked player is never told, so these say nothing about why
const BLOCKED_INVITE = "You can't invite this player";
const BLOCKED_GAME = "This game isn't open to you";
const THEIR_GAME = "They're in another game now"; // The chess server declines the invite on this message (chess.invites.js)

/* ---------------------------------------------------------------- */
// Invite (POST)
/* ---------------------------------------------------------------- */
/**
 * @description A signed in player invites a friend: a PENDING game with the requester as the inviter. The chess server found the friend
 * (opponent_id) & answers their invite to you before this. One friend game at a time (replaceFriendGame, after every refusal).
 * The names are each player's username, or their Auth0 screenname until they pick one (the requester's comes from their token)
 * @param  {[object]} req.body [{ opponent_id, opponent_screenname (optional), color (the requester's pick), start_fen (optional),
 * takebacks (optional, 0 = off, 3 or left out = up to 3), days_per_move (optional, 1, 3 or 7, left out = no limit),
 * spectators (optional, 0 = nobody can watch, 1 or left out = signed in players can), time_control (optional, one of TIME_CONTROLS,
 * not with days_per_move), replace_current (optional, true = forfeit the requester's open friend game) }]. The game id is made here
 * @return {[object]} response [initializeGame's { status, game_data (PENDING, game_id is the new id), message } plus forfeited &
 * dropped_invites (see acceptGame) | { status: 409, game_id (the open one), open: true, message: "Friend game already open" }]
 */
async function inviteGame(req, res) {
	if (req.player.guest) { return refuse(req, res, 403, "Guests can't invite"); }
	const { opponent_id, opponent_screenname, color, start_fen, takebacks, days_per_move, spectators, time_control } = req.body || {};
	if (!isId(opponent_id)) { return refuse(req, res, 400, "Invalid opponent"); }
	const startError = friendStartError(req.body);
	if (startError) { return refuse(req, res, 400, startError); }
	if (opponent_id == req.player.id) { return refuse(req, res, 400, "That's your own id"); }
	if (opponent_screenname !== undefined && (typeof opponent_screenname != "string" || opponent_screenname.length > NAME_LENGTH)) {
		return refuse(req, res, 400, "Invalid screenname");
	}
	const position = gameShared.readStartFen(start_fen);
	if (position.message) { return refuse(req, res, 400, position.message); }
	if (await blockedEither(req.player.id, opponent_id)) { return refuse(req, res, 403, BLOCKED_INVITE); }
	const replaced = await replaceFriendGame(req, res);
	if (!replaced) { return; }

	const params = newStartParams(color, position.fen, takebacks, days_per_move, spectators, time_control);
	// Random is drawn now, the invite says "You play black (random)"
	const sides = pickSides(params, req.player.id, opponent_id, await gameShared.lastColor(params, req.player.id, false));
	const namesById = {
		[req.player.id]: (await gameShared.username(req.player.id)) || req.player.user.user_metadata?.screenname,
		[opponent_id]: (await gameShared.username(opponent_id)) || opponent_screenname,
	};
	const response = await initializeGame(false, sides.white, sides.black, false, {
		names: { w: namesById[sides.white], b: namesById[sides.black] },
		pending: true,
		start_params: params,
		inviter_id: req.player.id,
	});
	return gameShared.created(req, res, { ...response, ...replaced });
}

/**
 * @description Why an invite's or a challenge link's settings are refused, checked in this order: takebacks, days per move, spectators, then
 * the time limits (a time control that isn't a preset, or one with days per move). The start position is checked by the caller
 * @param  {[object]} body [the request body: { takebacks, days_per_move, spectators, time_control }, each optional]
 * @return {[string]} message [the 400's message, null when they're fine]
 */
function friendStartError(body) {
	const { takebacks, days_per_move, spectators, time_control } = body || {};
	if (takebacks !== undefined && takebacks !== 0 && takebacks !== 3) { return "Invalid takebacks"; }
	if (days_per_move !== undefined && !DAYS_PER_MOVE.includes(days_per_move)) { return "Invalid days per move"; }
	if (spectators !== undefined && spectators !== 0 && spectators !== 1) { return "Invalid spectators"; }
	if (time_control === undefined) { return null; }
	if (!readTimeControl(time_control)) { return "Invalid time control"; }
	return days_per_move !== undefined ? "Pick one time limit" : null;
}

/* ---------------------------------------------------------------- */
// Challenge Link
/* ---------------------------------------------------------------- */
/**
 * @description A signed in player makes a challenge link: a PENDING game like an invite, with the other side's seat empty (OPEN_SEAT) &
 * only on the requester's requested_games. One friend game at a time (replaceFriendGame, after every refusal)
 * @param  {[object]} req.body [{ color (the requester's pick), start_fen (optional), takebacks (optional, 0 = off, 3 or left out = up to 3),
 * days_per_move (optional, 1, 3 or 7, left out = no limit), spectators (optional, 0 = off, 1 or left out = on), time_control (optional,
 * one of TIME_CONTROLS, not with days_per_move), replace_current (optional, true = forfeit the requester's open friend game) }].
 * The game id is made here
 * @return {[object]} response [initializeGame's { status, game_data (PENDING, game_id is the new id), message } plus forfeited &
 * dropped_invites (see acceptGame) | { status: 409, game_id (the open one), open: true, message: "Friend game already open" }]
 */
async function challengeGame(req, res) {
	if (req.player.guest) { return refuse(req, res, 403, "Guests can't make a challenge link"); }
	const { color, start_fen, takebacks, days_per_move, spectators, time_control } = req.body || {};
	const startError = friendStartError(req.body);
	if (startError) { return refuse(req, res, 400, startError); }
	const position = gameShared.readStartFen(start_fen);
	if (position.message) { return refuse(req, res, 400, position.message); }
	const replaced = await replaceFriendGame(req, res);
	if (!replaced) { return; }

	const params = newStartParams(color, position.fen, takebacks, days_per_move, spectators, time_control);
	// Random is drawn now, the link says "You play black (random)"
	const sides = pickSides(params, req.player.id, OPEN_SEAT, await gameShared.lastColor(params, req.player.id, false));
	const name = (await gameShared.username(req.player.id)) || req.player.user.user_metadata?.screenname;
	const names = sides.white == req.player.id ? { w: name } : { b: name };
	const response = await initializeGame(false, sides.white, sides.black, false, {
		names,
		pending: true,
		start_params: params,
		inviter_id: req.player.id,
		challenge: true,
	});
	return gameShared.created(req, res, { ...response, ...replaced });
}

/**
 * @description What the join screen shows, for any signed in player with the link. Any other game (or none) answers the same
 * "Game data not found"
 * @param  {[string]} req.params.gameId [game id from the link]
 * @return {[object]} response [{ status, open (the seat is still empty), name (who made the link), player_color (the seat), start_params,
 * message }]
 */
async function getChallenge(req, res) {
	if (req.player.guest) { return refuse(req, res, 403, "Guests can't join"); }
	const gameData = (await retrieveGame(req.params.gameId, true)).game_data;
	if (!gameData?.challenge) { return res.json({ status: 404, message: "Game data not found" }); }
	if (await blockedEither(req.player.id, inviterId(gameData))) { return refuse(req, res, 403, BLOCKED_GAME); }
	const seat = openSeat(gameData);
	return res.json({
		status: 200,
		open: Boolean(seat),
		name: seat ? playerName(gameData, otherColor(seat)) : null,
		player_color: seat,
		start_params: seat ? startParams(gameData) : null,
		message: "Challenge",
	});
}

/**
 * @description A signed in player takes a challenge link's empty seat: PENDING -> OPEN. The same order as acceptGame, so a refusal never
 * costs them their game: their open friend game answers 409 (unless replace_current), the creator in another friend game is refused, then
 * the seat is taken (a conditional write, so only one player wins it), and only then their open friend game is forfeited & their sent
 * invite cancelled. The player already in the seat just gets the game (a repeat)
 * @param  {[string]} req.params.gameId [game id from the link]
 * @param  {[object]} req.body [{ replace_current (optional, true = forfeit the requester's open friend game) }]
 * @return {[object]} response [takeOpenSeat's { status, game_data, message } plus forfeited & dropped_invites (see acceptGame) |
 * { status: 409, game_id (the open one), open: true, message: "Friend game already open" } | { status: 409, message: "Game is taken" }]
 */
async function joinGame(req, res) {
	if (req.player.guest) { return refuse(req, res, 403, "Guests can't join"); }
	const { replace_current } = req.body || {};
	const response = await retrieveGame(req.params.gameId, true);
	const gameData = response.game_data;
	// Cancelled, expired or not a link
	if (!gameData?.challenge) { return res.json({ status: 404, message: "Game data not found" }); }
	const playerId = req.player.id;
	if (playerInGame(req.player, gameData) && gameOpen(gameData)) { return res.json({ ...response, forfeited: null, dropped_invites: [] }); }
	if (playerId == inviterId(gameData)) { return refuse(req, res, 403, "That's your own link"); }
	if (await blockedEither(playerId, inviterId(gameData))) { return refuse(req, res, 403, BLOCKED_GAME); }
	const seat = openSeat(gameData);
	if (!seat) { return refuse(req, res, 409, "Game is taken"); }

	return startFriendGame(req, res, gameData, playerId, replace_current, async (claims) => {
		const name = (await gameShared.username(playerId)) || req.player.user.user_metadata?.screenname;
		return takeOpenSeat(gameData, seat, playerId, name, claims);
	}, (joined) => refuse(req, res, joined.status, joined.message));
}

/* ---------------------------------------------------------------- */
// Accept & Decline (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The invited player starts the game: PENDING -> OPEN. In this order, so a refusal never costs the requester their game:
 * the requester's open friend game answers 409 (unless replace_current), the inviter in another friend game (a rematch, or they accepted
 * one) answers "They're in another game now" (the chess server then declines it), then the invite is accepted (a conditional write, so an
 * invite declined or cancelled since changes nothing), and only then the requester's open friend game is forfeited & their sent invite
 * is cancelled (they're in a game now)
 * @param  {[string]} req.params.gameId [PENDING game id]
 * @param  {[object]} req.body [{ replace_current (optional, true = forfeit the requester's open friend game) }]
 * @return {[object]} response [acceptInvite's { status, game_data, message } plus forfeited (the game it forfeited, for both boards) &
 * dropped_invites (the sent invite it cancelled, for both Homes) | { status: 409, game_id (the open one), open: true,
 * message: "Friend game already open" }]
 */
async function acceptGame(req, res) {
	const { replace_current } = req.body || {};
	// Declined, cancelled or expired: answered as read
	const found = await gameShared.loadGame(req, res);
	if (!found) { return; }
	const { gameData, playerId } = found;
	if (!gamePending(gameData)) { return refuse(req, res, 409, "Invite was already answered"); }
	if (playerId == inviterId(gameData)) { return refuse(req, res, 403, "Only the invited player can accept"); }
	if (await blockedEither(playerId, inviterId(gameData))) { return refuse(req, res, 403, BLOCKED_GAME); }

	return startFriendGame(req, res, gameData, playerId, replace_current, (claims) => acceptInvite(gameData, claims), (accepted) => res.json(accepted));
}

/**
 * @description The start acceptGame & joinGame share, in this order so a refusal never costs the requester their game: their open friend game
 * answers 409 (unless replaceCurrent), the inviter in another friend game is refused, then the game starts (a conditional write, so only one
 * start wins), and only then it counts for both players' colors, the requester's open friend game is forfeited & their sent invite cancelled
 * @param  {[object]} gameData [the PENDING game]
 * @param  {[string]} playerId [the requester]
 * @param  {[boolean]} replaceCurrent [the body's replace_current, true = forfeit their open friend game]
 * @param  {[function]} start [(claims) => the conditional start's { status, game_data, message } (acceptInvite, takeOpenSeat), saved with both
 * players' claims, so a start that saved since these checks fails it (issue 577)]
 * @param  {[function]} lost [(started) => the answer when the start lost: accept answers it as it is, join refuses it (logged)]
 * @return {[object]} response [the start's answer plus forfeited & dropped_invites | { status: 409, game_id, open: true, message: "Friend game already open" }]
 */
async function startFriendGame(req, res, gameData, playerId, replaceCurrent, start, lost) {
	// One friend game at a time
	const { current, claim } = await gameShared.friendGameCheck(playerId);
	if (current && replaceCurrent !== true) { return friendGameOpen(res, current); }
	const theirs = await gameShared.friendGameCheck(inviterId(gameData));
	if (theirs.current) { return refuse(req, res, 409, THEIR_GAME); }

	const started = await start([claim, theirs.claim]);
	if (started.busy) { // Another friend game started since the checks
		if (!started.busy.includes(playerId)) { return refuse(req, res, 409, THEIR_GAME); }
		const now = (await gameShared.friendGameCheck(playerId)).current;
		return now ? friendGameOpen(res, now) : refuse(req, res, 409, started.message);
	}
	if (started.status != 200) { return lost(started); }
	// Only now: an invite or a link that's never played doesn't count as a game
	await gameShared.saveFriendColors(started.game_data);
	return res.json({ ...started, ...(await leaveFriendGame(current, playerId)) });
}

/**
 * @description One friend game at a time for a new invite or link, called after every refusal & before the game is made, so a refused one
 * forfeits nothing & the new one never exists while its inviter is still in another game: with an open friend game & no replace_current
 * this answers 409, with it the open game is forfeited & the requester's earlier sent invite cancelled (one at a time). A failed write
 * throws before anything is made
 * @return {[object]} replaced [{ forfeited, dropped_invites } (see acceptGame), null once it has answered]
 */
async function replaceFriendGame(req, res) {
	const current = await gameShared.currentGame(req.player.id, false);
	if (current && req.body?.replace_current !== true) {
		friendGameOpen(res, current);
		return null;
	}
	return leaveFriendGame(current, req.player.id);
}

/**
 * @description The answer to a new friend game while the requester's is still open (unless replace_current)
 * @param  {[object]} current [the requester's open friend game]
 */
function friendGameOpen(res, current) {
	return res.json({ status: 409, game_id: current.game_id.S, open: true, message: "Friend game already open" });
}

/**
 * @description Starting a friend game forfeits the player's open one (the other side wins) & cancels their sent invite (one at a time)
 * @param  {[object]} current [the player's open friend game, null when there's none]
 * @param  {[string]} playerId [the player starting the new game]
 * @return {[object]} left [{ forfeited (the closed game, null when there was none or it didn't close), dropped_invites }]
 */
async function leaveFriendGame(current, playerId) {
	let forfeited = null;
	if (current) {
		const closed = await closeGame(current, otherColor(playerColor(playerId, current)), "forfeit");
		forfeited = closed.status == 200 ? closed.game_data : null;
	}
	const dropped = await gameShared.dropSentInvite(playerId);
	return { forfeited, dropped_invites: dropped ? [dropped] : [] };
}

/**
 * @description Deletes a PENDING game: the invited player declines it, or the inviter cancels it
 * @param  {[string]} req.params.gameId [PENDING game id]
 * @return {[object]} response [deleteInvite's { status, message }, plus game_data (the invite as it was) so the chess server can tell
 * both Homes]
 */
async function declineGame(req, res) {
	// Already gone: answered as read
	const found = await gameShared.loadGame(req, res);
	if (!found) { return; }
	const { gameData } = found;
	if (!gamePending(gameData)) { return refuse(req, res, 409, "Invite was already answered"); }

	return res.json({ ...(await deleteInvite(gameData)), game_data: gameData });
}


module.exports = { inviteGame, challengeGame, getChallenge, joinGame, acceptGame, declineGame };
