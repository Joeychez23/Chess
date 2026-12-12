/*
 *  chess.invites.js  --  chess server
 *	Chess Routes: invites & challenge links
 *  A friend game starts PENDING, from an invite by username or a challenge link, and opens when the other player accepts or joins.
 *  A player has one friend game open & one sent invite at a time: replace_current forfeits the open game once the new invite or link exists
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { checkStartFen } = require("../../utils/validate.js");
const { checkUsername } = require("../../utils/username.js");
const { gameOpen, gamePending, inviterId } = require("../../utils/plainItems.js");
const { ifSaved, invite, challenge, retrieveChallenge, join, accept, decline, findUsername } = require("../../dataClient.js");
const chessGuards = require("./chess.guards.js");
const { tellHomes } = require("../../socket.js");
const { refusal } = require("../answers.js");
const chessShapers = require("./chess.shapers.js");
const chessOffers = require("./chess.offers.js");
const notifications = require("../../utils/notify/index.js");

// Players whose new invite exists but whose open friend game isn't forfeited yet (#641): an accept of their invite then answers "Try again
// in a moment" instead of the data service's "They're in another game now", which would delete the invite
// shortcut: this process only, deploy/chess.service runs one. A second server process would need it on the invite in the data service
const replacing = new Set();

/* ---------------------------------------------------------------- */
// Invite (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Invites a friend by username (never by email, so this can't tell anyone which emails have accounts) & creates a PENDING game,
 * they accept or decline it on the Friends page. The challenger (signed in user) picks their color, the sides are drawn now so the invite shows them.
 * One sent invite at a time: a new one deletes the last one.
 * Signed in players have one friend game open at a time: while one is open this answers 409, unless replace_current, which forfeits it once
 * the invite is made: a refused invite (a block either way: 403) leaves the open game & the sent invite as they were
 * @param  {[object]} req.body [{ opponent_username, start_color ("alternate" | "random" | "w" | "b", the challenger's color, left out = Random),
 * start_fen (optional, a set position to start from), takebacks (optional, 0 = off, left out = up to 3 per game),
 * days_per_move (optional, 1, 3 or 7, left out = no limit), spectators (optional, 0 = nobody can watch, left out = anyone signed in),
 * replace_current (optional, true = forfeit the open friend game & invite) }]
 * @return {[object]} response [{ status, game_id, state: "PENDING", message } | { status: 409, game_id (the open one), open: true, message }
 * | { status: 400, message } (start_fen can't be played)]
 */
async function inviteGame(req, res) {
	const { opponent_username, replace_current } = req.body || {};
	if (!opponent_username) { return res.status(400).json({ status: 400, message: "Missing opponent" }); }
	// Checked before anything is forfeited or saved
	const position = checkStartFen(req.body?.start_fen);
	if (position.message) { return res.status(400).json({ status: 400, message: position.message }); }
	// requireAuth sets req.user
	const challengerId = chessGuards.userPlayerId(req.user);

	const opponentId = await findOpponent(opponent_username);
	if (!opponentId) { return res.status(404).json({ status: 404, message: "Opponent not found" }); }
	if (opponentId == challengerId) { return res.status(400).json({ status: 400, message: "That's your username" }); }

	const mine = await chessGuards.myGames();
	// Accept theirs instead
	const theirInvite = chessShapers.receivedInvites(mine).find((invite) => invite.player_id == opponentId);
	if (theirInvite) { return res.status(409).json({ status: 409, game_id: theirInvite.game_id, message: "They already invited you" }); }

	// One friend game at a time
	if (slotTaken(res, mine, replace_current)) { return; }

	replacing.add(challengerId);
	let response;
	try {
		// The data service makes the id, the game is PENDING until they accept. Random is drawn now, the invite says "You play black (Random)"
		response = await invite({ opponent_id: opponentId, ...startDetails(chessShapers.readStartParams(req.body, position.fen)) });
		if (!response.game_data) { return chessGuards.reply(res, { status: response.status, open: response.open, message: response.message }); } // open: A FRIEND GAME OPENED (Home's invite form)
		// Only now, so a refused invite forfeits nothing (#641)
		await freeFriendSlot(mine, challengerId);
	} finally {
		replacing.delete(challengerId);
	}

	// Their Home shows the invite
	tellHomes(response.game_data);
	// Push & email when they're away (never awaited)
	void notifications.notify("invite", { toPlayerId: opponentId, fromPlayerId: challengerId, gameId: response.game_data.game_id, opponentName: chessGuards.nameOf(response.game_data, challengerId) });
	return res.json({
		status: response.status,
		game_id: response.game_data.game_id,
		state: "PENDING",
		message: response.message,
	});
}

/**
 * @description The player an invite is for
 * @param  {[string]} username [opponent_username]
 * @return {[string]} id [their player id, null when nobody has it]
 */
async function findOpponent(username) {
	const checked = checkUsername(username);
	const found = checked.username ? await findUsername(checked.username) : null;
	return found?.player_id || null;
}

/**
 * @description Deletes an invite the requester is in (a new invite replaces theirs, or the inviter is in a game now) & tells both Homes
 * @param  {[string]} gameId [PENDING game id]
 */
async function dropInvite(gameId) {
	const response = await chessGuards.retrieveGame(gameId);
	// Already answered
	if (!response.game_data || !gamePending(response.game_data)) { return; }
	const deleted = await decline(gameId);
	if (deleted.status == 200) { tellHomes(response.game_data); }
}

/**
 * @description One friend game at a time: with a friend game open & no replaceCurrent, answers 409. Nothing is forfeited here
 * @param  {[object]} res [answered when the slot isn't free]
 * @param  {[object]} mine [the requester's myGames read]
 * @param  {[boolean]} replaceCurrent [true = the open friend game goes once the new invite or link exists (freeFriendSlot)]
 * @return {[boolean]} taken [true once it has answered]
 */
function slotTaken(res, mine, replaceCurrent) {
	const current = chessShapers.openGame(mine, false);
	if (!current || replaceCurrent) { return false; }
	alreadyOpen(res, current.game_id);
	return true;
}

/**
 * @description Called once the new invite or link exists: forfeits the open friend game (slotTaken let it through) & drops the player's
 * earlier sent invite (one at a time). mine was read before the new one was made, so its sent invite is the earlier one
 * @param  {[object]} mine [the requester's myGames read]
 * @param  {[string]} playerId [the requester]
 */
async function freeFriendSlot(mine, playerId) {
	const current = chessShapers.openGame(mine, false);
	if (current) { await chessOffers.forfeitOpenGame(current, playerId); }
	if (mine.user_data?.sent_invite) { await dropInvite(mine.user_data.sent_invite.game_id); }
}

/**
 * @description Answers 409: the requester has a friend game open (Home offers to replace it)
 * @param  {[string]} gameId [the open game's id]
 */
function alreadyOpen(res, gameId) {
	return res.status(409).json({ status: 409, game_id: gameId, open: true, message: "Friend game already open" });
}

/**
 * @description What an invite or a challenge link starts with, from readStartParams
 * @param  {[object]} params [{ color, fen, takebacks, days_per_move, spectators, time_control }]
 * @return {[object]} details [the data service's invite & challenge body]
 */
function startDetails(params) {
	return {
		color: params.color,
		start_fen: params.fen,
		takebacks: params.takebacks,
		days_per_move: params.days_per_move,
		spectators: params.spectators,
		time_control: params.time_control,
	};
}


/* ---------------------------------------------------------------- */
// Challenge Link
/* ---------------------------------------------------------------- */
/**
 * @description Makes a challenge link: a PENDING game like an invite with the other seat empty, the first signed in player to open the link
 * & join takes it. It's the challenger's one sent invite: a new one deletes the last one. While a friend game is open this answers 409,
 * unless replace_current, which forfeits it once the link is made
 * @param  {[object]} req.body [{ start_color ("alternate" | "random" | "w" | "b", the challenger's color, left out = Random), start_fen (optional),
 * takebacks (optional, 0 = off), days_per_move (optional, 1, 3 or 7, left out = no limit), spectators (optional, 0 = off), replace_current (optional) }]
 * @return {[object]} response [{ status, game_id, state: "PENDING", message } | { status: 409, game_id (the open one), open: true, message }
 * | { status: 400, message } (start_fen can't be played)]
 */
async function challengeGame(req, res) {
	// Checked before anything is forfeited or saved
	const position = checkStartFen(req.body?.start_fen);
	if (position.message) { return res.status(400).json({ status: 400, message: position.message }); }

	// One friend game at a time
	const mine = await chessGuards.myGames();
	if (slotTaken(res, mine, req.body?.replace_current)) { return; }

	const response = await challenge(startDetails(chessShapers.readStartParams(req.body, position.fen)));
	if (!response.game_data) { return chessGuards.reply(res, refusal(response)); }
	// Only now, so a refused link forfeits nothing (#641)
	await freeFriendSlot(mine, chessGuards.userPlayerId(req.user));

	// The challenger's other tabs show the link
	tellHomes(response.game_data);
	return res.json({ status: response.status, game_id: response.game_data.game_id, state: "PENDING", message: response.message });
}

/**
 * @description What the join screen shows
 * @param  {[string]} req.params.gameId [game id from the link]
 * @return {[object]} response [{ status, open, name, player_color, start_params, message } | { status: 404, message: "Game data not found" }]
 */
async function getChallenge(req, res) {
	return chessGuards.reply(res, await retrieveChallenge(req.params.gameId));
}

/**
 * @description Takes a challenge link's empty seat: PENDING -> OPEN, only one player wins it & the creator can't take it.
 * While the player has a friend game open this answers 409, unless replace_current forfeits it first
 * @param  {[string]} req.params.gameId [game id from the link]
 * @param  {[object]} req.body [{ replace_current (optional, true = forfeit the open friend game & join) }]
 * @return {[object]} response [{ status, game_id, ai, game_board, ..., state, message } | { status: 409, game_id (the open one), open: true, message }
 * | { status: 409, message: "Game is taken" }]
 */
async function joinGame(req, res) {
	const gameId = req.params.gameId;
	const joined = await ifSaved(() => join(gameId, req.body?.replace_current), () => savedOpenedGame(gameId));
	if (joined.status == 409 && joined.game_id) { return alreadyOpen(res, joined.game_id); }
	// The creator's Home shows the game, & when the creator plays first they're told
	return tellOpened(res, joined, chessGuards.userPlayerId(req.user), joined.game_data, gameId);
}

/**
 * @description The ending a join & an accept share once the game is open: a friend game it forfeited ends on both boards, the requester's dropped
 * invites leave Home, the other player's Home shows the game & the side to move is told it's their turn (push & email when away, never awaited)
 * @param  {[object]} res
 * @param  {[object]} answer [the join's or accept's answer: { status, game_data, forfeited, dropped_invites, message }]
 * @param  {[string]} playerId [the requester]
 * @param  {[object]} homeGame [the game item the other player's Home is told about]
 * @param  {[string]} gameId [game id]
 */
function tellOpened(res, answer, playerId, homeGame, gameId) {
	if (answer.forfeited) { chessOffers.tellGameOver(answer.forfeited, playerId, answer.forfeited.winner); }
	for (let i = 0; i < (answer.dropped_invites || []).length; i++) { tellHomes(answer.dropped_invites[i]); }
	if (answer.status == 200) {
		tellHomes(homeGame);
		chessGuards.notifyTurn(answer.game_data, playerId, gameId);
	}
	return chessGuards.reply(res, chessShapers.gameResponse(answer));
}

/**
 * @description A join or an accept that was too slow, read back: saved if the game is theirs & open now. What it forfeited & dropped
 * isn't known here, those boards & Homes see it when next loaded
 * @param  {[string]} gameId [game id]
 * @return {[object]} response [the latest read as the data service would have answered, null when nothing saved]
 */
async function savedOpenedGame(gameId) {
	const latest = await chessGuards.retrieveGame(gameId, true);
	return latest.game_data && gameOpen(latest.game_data) ? { ...latest, forfeited: null, dropped_invites: [] } : null;
}


/* ---------------------------------------------------------------- */
// Accept Invite (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The invited player starts the game: PENDING -> OPEN. Their own sent invite is deleted (they're in a game now).
 * While they have a friend game open this answers 409, unless replace_current forfeits it first
 * @param  {[string]} req.params.gameId [PENDING game id]
 * @param  {[object]} req.body [{ replace_current (optional, true = forfeit the open friend game & accept) }]
 * @return {[object]} response [{ status, game_id, ai, game_board, w_knight, b_knight, w_piece, b_piece, state, winner, reason, message }
 * | { status: 409, game_id (the open one), open: true, message }]
 */
async function acceptGame(req, res) {
	const { replace_current } = req.body || {};
	const response = await chessGuards.retrieveGame(req.params.gameId);
	if (chessGuards.notYours(response)) { return chessGuards.notInGame(req, res); }
	// Declined, cancelled or expired
	if (!response.game_data) { return res.status(chessGuards.httpStatus(response)).json({ status: chessGuards.httpStatus(response), message: "Invite not found" }); }

	const gameData = response.game_data;
	const playerId = chessGuards.playerInGame(req, gameData);
	if (!playerId) { return chessGuards.notInGame(req, res); }
	if (!gamePending(gameData)) { return res.status(409).json({ status: 409, message: "Invite was already answered" }); }
	if (playerId == inviterId(gameData)) { return res.status(403).json({ status: 403, message: "Only the invited player can accept" }); }
	// The inviter's open game is still being forfeited for this invite: nothing is sent, the invite stays
	if (replacing.has(inviterId(gameData))) { return res.status(409).json({ status: 409, message: "Try again in a moment" }); }

	// The data service checks their open friend game (409 unless replace_current) & that the inviter isn't busy,
	// then saves the forfeit, drops their sent invite & accepts
	const gameId = gameData.game_id;
	const accepted = await ifSaved(() => accept(gameId, replace_current), () => savedOpenedGame(gameId));
	if (accepted.status == 409 && accepted.game_id) { return alreadyOpen(res, accepted.game_id); }
	// The inviter started another friend game since (a rematch, or they accepted one)
	if (accepted.message == "They're in another game now") {
		await dropInvite(gameId);
		return res.status(409).json({ status: 409, message: "They're in another game now" });
	}
	// The inviter's Home shows the game, & when the inviter plays first they're told
	return tellOpened(res, accepted, playerId, gameData, gameId);
}


/* ---------------------------------------------------------------- */
// Decline Invite (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Deletes a PENDING game: the invited player declines it, or the inviter cancels it
 * @param  {[string]} req.params.gameId [PENDING game id]
 * @return {[object]} response [{ status, game_id, message }]
 */
async function declineGame(req, res) {
	const response = await chessGuards.retrieveGame(req.params.gameId);
	if (chessGuards.notYours(response)) { return chessGuards.notInGame(req, res); }
	if (!response.game_data) { return res.status(chessGuards.httpStatus(response)).json({ status: chessGuards.httpStatus(response), message: "Invite not found" }); }

	const gameData = response.game_data;
	const playerId = chessGuards.playerInGame(req, gameData);
	if (!playerId) { return chessGuards.notInGame(req, res); }
	if (!gamePending(gameData)) { return res.status(409).json({ status: 409, message: "Invite was already answered" }); }

	const deleted = await decline(gameData.game_id);
	// The other player's Home drops it
	if (deleted.status == 200) { tellHomes(gameData); }
	const status = chessGuards.httpStatus(deleted);
	return res.status(status).json({ status, game_id: gameData.game_id, message: deleted.message });
}


module.exports = { inviteGame, challengeGame, getChallenge, joinGame, acceptGame, declineGame, dropInvite };
