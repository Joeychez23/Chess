/*
 *  game.offers.js  --  data service
 *	Game Routes: takebacks, forfeits, draws & rematches
 *  What a player asks of the other side, or gives up, during or after a game. Each route loads the stored game, checks the
 *  requester can ask that now, and saves only if nothing changed since the read (a move, or the other player's answer)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const {
	initializeGame, retrieveGame, closeOverdueGame, updateGame, closeGame, offerDraw, endDrawOffer, requestTakeback, endTakeback, requestRematch, acceptRematch,
	cancelRematch, movePlayersGame, blockedEither,
} = require("../../db/index.js");
const { undoMoves } = require("../../utils/validate.js");
const {
	playerColor, inviterId, playerName, isAiGame, gameOpen, gamePending, turnColor, startParams, takebacksLeft, pickSides,
	newGameId, flagAt, aiColor, otherColor, DELETED_PLAYER_ID,
} = require("../../utils/games.js");
const { refuse } = require("../../utils/refuse.js");
const gameShared = require("./game.shared.js");

// A rematch request stays open for 5 minutes, room to read the result (ACCESSIBILITY.md)
const REMATCH_TIME = 5 * 60 * 1000;
// A claimed rematch with no game is only made again for 1 hour, after that the game expired or was never made
const REMATCH_REPAIR_TIME = 60 * 60 * 1000;
// The refusals of a route that needs the game going (gameShared.loadGame)
const OPEN_GAME = { pending: "Invite not accepted yet", open: "Game is over" };
const OTHER_FRIEND_GAME = "A player is in another friend game";

/* ---------------------------------------------------------------- */
// Takeback (POST)
/* ---------------------------------------------------------------- */
/**
 * @description AI games: takes back the requester's last move. On their turn that's two moves (the AI's reply & theirs), on the AI's turn
 * one (it hasn't replied). It's always their turn after. Saved only if the board hasn't changed since it was read, so an undo & a move
 * can't both land. Takes the saved opening off too.
 * Friend games: a request the opponent has to accept (friendTakeback)
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [{ status, game_data (the game as saved), message } | { status, requested: true, message } friend games,
 * waiting. 409 when there's no move of theirs to take back or a move saved first]
 */
async function takebackGame(req, res) {
	// Consistent: the latest board
	const found = await gameShared.loadGame(req, res, OPEN_GAME);
	if (!found) { return; }
	const { gameData, playerId } = found;
	if (!isAiGame(gameData)) { return friendTakeback(req, res, gameData, playerId); }

	const count = turnColor(gameData) == aiColor(gameData) ? 1 : 2;
	// The AI's first move alone isn't theirs
	if (gameData.moves.S.length < count) { return refuse(req, res, 409, "No moves to take back"); }

	const prevBoard = gameData.game_board.S;
	const undone = undoMoves(gameData, count);
	if (undone.status != 200) { return refuse(req, res, 409, undone.message); }

	const saved = await updateGame(undone.game_data, prevBoard, undefined, true);
	// A move saved first
	if (saved.status != 200) { return refuse(req, res, 409, "Board changed before the takeback saved"); }
	return res.json(saved);
}

/**
 * @description A press of Takeback in a friend game. With the opponent's request standing it accepts it & runs the undo. Otherwise it's the
 * player's request, one per move between both players. Pressing while their own request stands changes nothing, so a press that timed out
 * can be repeated. Any new move ends a request (updateGame)
 * @param  {[object]} gameData [the open friend game, as read]
 * @param  {[string]} playerId [the player pressing]
 * @return {[object]} response [{ status, game_data (the game as saved), message } when accepted | { status, requested: true, message },
 * 409 when it's refused]
 */
async function friendTakeback(req, res, gameData, playerId) {
	const requestedBy = gameData.takeback_player_id?.S;
	if (requestedBy == playerId) { return res.json({ status: 200, requested: true, message: "Takeback requested" }); }

	if (requestedBy) {
		const prevBoard = gameData.game_board.S;
		const undone = undoMoves(gameData, takebackCount(gameData, requestedBy));
		if (undone.status != 200) { return refuse(req, res, 409, undone.message); }
		const saved = await updateGame(undone.game_data, prevBoard, undefined, true, requestedBy);
		// A move landed first
		if (saved.status != 200) { return refuse(req, res, 409, "That takeback request ended"); }
		return res.json(saved);
	}

	if (startParams(gameData).takebacks === 0) { return refuse(req, res, 409, "Takebacks are off in this game"); }
	if (takebacksLeft(gameData) <= 0) { return refuse(req, res, 409, "No takebacks left in this game"); }
	const movesPlayed = gameData.moves.S.length;
	if (movesPlayed < takebackCount(gameData, playerId)) { return refuse(req, res, 409, "No moves to take back"); }
	if (Number(gameData.takeback_move?.N) == movesPlayed) { return refuse(req, res, 409, "A takeback was already asked for this move"); }
	// A move or the opponent's request landed first
	if (!await requestTakeback(gameData, playerId)) { return refuse(req, res, 409, "The takeback request didn't save. Try again"); }
	return res.json({ status: 200, requested: true, message: "Takeback requested" });
}

/**
 * @description How many moves take back a player's last move: one if they just moved, two if the opponent already replied
 * @param  {[object]} gameData [game item]
 * @param  {[string]} playerId [the player asking]
 * @return {[number]} count [moves to undo]
 */
function takebackCount(gameData, playerId) {
	return turnColor(gameData) == playerColor(playerId, gameData) ? 2 : 1;
}

/**
 * @description The asked player turns a draw offer or a takeback request down (friend games: the AI answers draws through aiDrawGame).
 * The game goes on
 * @param  {[object]} offer [{ field (who offered), end (db.offers.js: takes it off), none, ended, declined (the messages) }]
 * @return {[function]} handler [{ status, declined: true, message }, 409 when there's no offer of the opponent's or it already ended]
 */
function declineOffer({ field, end, none, ended, declined }) {
	return async function (req, res) {
		const found = await gameShared.loadGame(req, res, OPEN_GAME);
		if (!found) { return; }
		const { gameData, playerId } = found;
		const offeredBy = gameData[field]?.S;
		if (!offeredBy || offeredBy == playerId) { return refuse(req, res, 409, none); }
		if (!await end(gameData.game_id.S, offeredBy)) { return refuse(req, res, 409, ended); }
		return res.json({ status: 200, declined: true, message: declined });
	};
}

const declineTakebackGame = declineOffer({
	field: "takeback_player_id", end: endTakeback, none: "No takeback request to decline", ended: "That takeback request ended", declined: "Takeback declined",
});
const declineDrawGame = declineOffer({
	field: "draw_offer_player_id", end: endDrawOffer, none: "No draw offer to decline", ended: "That draw offer ended", declined: "Draw declined",
});

/* ---------------------------------------------------------------- */
// Forfeit (POST)
/* ---------------------------------------------------------------- */
/**
 * @description The requester gives up an open game, the other side wins (an AI game too: a new game from Home, Restart & Delete my data
 * forfeit it)
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [closeGame's { status, game_data, message }]
 */
async function forfeitGame(req, res) {
	const found = await gameShared.loadGame(req, res, { pending: "Invite not accepted yet, decline it instead", open: "Game is already over" });
	if (!found) { return; }
	const { gameData, playerId } = found;

	// The other side wins
	const winner = otherColor(playerColor(playerId, gameData));
	return res.json(await closeGame(gameData, winner, "forfeit"));
}

/* ---------------------------------------------------------------- */
// Draw Offers (POST)
/* ---------------------------------------------------------------- */
/**
 * @description A press of Offer Draw. With the opponent's offer standing it accepts it & the game is drawn. Otherwise it's the player's
 * offer, one per player per move. Pressing while their own offer stands changes nothing, so a press that timed out can be repeated
 * @param  {[string]} req.params.gameId [game id]
 * @return {[object]} response [closeGame's { status, game_data, message } when accepted | { status, offered: true, message },
 * timed_out: true when the side to move's flag fell before the accept (the game is lost on time)]
 */
async function drawGame(req, res) {
	const found = await gameShared.loadGame(req, res, OPEN_GAME);
	if (!found) { return; }
	const { gameData, playerId } = found;
	const offeredBy = gameData.draw_offer_player_id?.S;

	if (offeredBy && offeredBy != playerId) {
		// A timed game whose side to move already flagged: lost on time, not drawn (no lag allowance, the flag is the line)
		const flag = flagAt(gameData);
		if (flag !== null && flag <= Date.now()) {
			const timedOut = await closeOverdueGame(gameData);
			// A move or another close landed first
			return timedOut.timed_out ? res.json(timedOut) : refuse(req, res, 409, "That draw offer ended");
		}
		const closed = await closeGame(gameData, "draw", "agreement", offeredBy);
		// A move landed first
		if (closed.status != 200) { return refuse(req, res, 409, "That draw offer ended"); }
		return res.json(closed);
	}
	if (offeredBy == playerId) { return res.json({ status: 200, offered: true, message: "Draw offered" }); }

	const color = playerColor(playerId, gameData);
	if (gameData[`draw_offered_${color}`]) { return refuse(req, res, 409, "You already offered a draw this move"); }
	// A move or the opponent's offer landed first
	if (!await offerDraw(gameData, playerId, color)) { return refuse(req, res, 409, "The draw offer didn't save. Try again"); }
	return res.json({ status: 200, offered: true, message: "Draw offered" });
}

/**
 * @description The AI's answer to the requester's standing offer (the chess server gets it from the engine, like the AI's moves)
 * @param  {[string]} req.params.gameId [game id]
 * @param  {[object]} req.body [{ accept: true | false }]
 * @return {[object]} response [closeGame's { status, game_data, message } when accepted | { status, declined: true, message }, 409 when a
 * move ended the offer first]
 */
async function aiDrawGame(req, res) {
	if (typeof req.body?.accept != "boolean") { return refuse(req, res, 400, "Invalid draw answer"); }
	const found = await gameShared.loadGame(req, res, OPEN_GAME);
	if (!found) { return; }
	const { gameData, playerId } = found;
	if (!isAiGame(gameData)) { return refuse(req, res, 409, "Friend games have no AI"); }
	if (gameData.draw_offer_player_id?.S != playerId) { return refuse(req, res, 409, "That draw offer ended"); }

	if (req.body.accept) {
		const closed = await closeGame(gameData, "draw", "agreement", playerId);
		if (closed.status != 200) { return refuse(req, res, 409, "That draw offer ended"); }
		return res.json(closed);
	}
	if (!await endDrawOffer(gameData.game_id.S, playerId)) { return refuse(req, res, 409, "That draw offer ended"); }
	return res.json({ status: 200, declined: true, message: "The AI declined the draw" });
}

/* ---------------------------------------------------------------- */
// Rematch (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Friend games that are over: the first press waits 5 minutes for the other player, the second makes the new game with the
 * same start settings (the inviter's color, random draws again) & both players' sent invites are cancelled (they're both in a game now).
 * Neither player can be in another friend game
 * @param  {[string]} req.params.gameId [closed friend game id]
 * @return {[object]} response [{ status, waiting, expires_in } while waiting | finishRematch's answer once it starts]
 */
async function rematchGame(req, res) {
	const found = await gameShared.loadGame(req, res);
	if (!found) { return; }
	const { gameData, playerId } = found;
	const gameId = gameData.game_id.S;
	if (isAiGame(gameData)) { return refuse(req, res, 409, "AI games restart instead"); }
	if (gameOpen(gameData) || gamePending(gameData)) { return refuse(req, res, 409, "Game isn't over yet"); }
	// A BLOCK EITHER WAY (#111), OR A SIDE WHOSE ACCOUNT WAS DELETED (NO ROW TO PUT A NEW GAME ON)
	const players = [gameData.white_player_id.S, gameData.black_player_id.S];
	if (players.includes(DELETED_PLAYER_ID) || await blockedEither(...players)) { return refuse(req, res, 403, "Rematch isn't available"); }
	if (gameData.rematch_game_id) { return finishRematch(req, res, gameData, gameData.rematch_game_id.S); }

	// One friend game at a time
	if ((await gameShared.currentGame(players[0], false)) || (await gameShared.currentGame(players[1], false))) {
		return refuse(req, res, 409, OTHER_FRIEND_GAME);
	}

	// The first press waits
	const waiting = { status: 200, waiting: true, expires_in: REMATCH_TIME, message: "Waiting for opponent" };
	if (await requestRematch(gameId, playerId, Date.now() + REMATCH_TIME)) { return res.json(waiting); }

	const rematchId = newGameId();
	// The other request just ran out or was cancelled, or the other press started it
	if (!(await acceptRematch(gameId, playerId, rematchId))) {
		const latest = await retrieveGame(gameId, true);
		if (latest.game_data?.rematch_game_id) { return finishRematch(req, res, latest.game_data, latest.game_data.rematch_game_id.S); }
		if (await requestRematch(gameId, playerId, Date.now() + REMATCH_TIME)) { return res.json(waiting); }
		return res.json({ status: 500, message: "Rematch failed" });
	}

	return finishRematch(req, res, gameData, rematchId);
}

/**
 * @description Everything after a rematch is claimed, safe to repeat: a press that failed part way is finished by the next one. Makes the
 * game under the claimed id if it isn't there (neither player can be in another friend game), then puts it on both lists & cancels both
 * players' sent invites. A rematch that has ended is only answered with: its lists are settled, & an invite sent since it ended stays.
 * A claim whose game is missing long after it was made is refused: TTL deleted the rematch, & one player's press can't start a new game
 * for both
 * @param  {[object]} gameData [the finished game, as read before this press claimed anything: a saved rematch_game_id means an earlier
 * press claimed it]
 * @param  {[string]} rematchId [the id claimed on it]
 * @return {[object]} response [{ status, new_game_id, message } plus, while the rematch is open, game_data & dropped_invites]
 * @throws when a save fails: the press answers an error & pressing again finishes the work
 */
async function finishRematch(req, res, gameData, rematchId) {
	let game = (await retrieveGame(rematchId, true)).game_data;
	if (game && !gameOpen(game)) { return res.json({ status: 200, new_game_id: rematchId, message: "Rematch started" }); }

	const players = [gameData.white_player_id.S, gameData.black_player_id.S];
	if (!game) {
		// rematch_expires stops changing once claimed, and no value counts as old. This press's own claim is never old
		const claimTooOld = gameData.rematch_game_id && !(Number(gameData.rematch_expires?.N) + REMATCH_REPAIR_TIME > Date.now());
		if (claimTooOld) { return refuse(req, res, 409, "Rematch ended"); }
		const claims = [];
		for (const playerId of players) { // One at a time: a busy first player is refused before the second is read
			const { current, claim } = await gameShared.friendGameCheck(playerId);
			// One friend game at a time
			if (current && current.game_id.S != rematchId) { return refuse(req, res, 409, OTHER_FRIEND_GAME); }
			claims.push(claim);
		}
		// Sides follow the inviter's pick. Alternate: the opposite of this game
		const params = startParams(gameData);
		const inviter = inviterId(gameData);
		const sides = pickSides(params, inviter, inviter == players[0] ? players[1] : players[0], playerColor(inviter, gameData));
		// A new username shows from the rematch on
		const names = {
			[players[0]]: (await gameShared.username(players[0])) || playerName(gameData, "w"),
			[players[1]]: (await gameShared.username(players[1])) || playerName(gameData, "b"),
		};
		const made = await initializeGame(rematchId, sides.white, sides.black, false, {
			names: { w: names[sides.white], b: names[sides.black] },
			start_params: params,
			inviter_id: inviter,
			online: gameData.online?.BOOL === true, // A MATCHED GAME'S REMATCH ABORTS WITHOUT ITS FIRST MOVES TOO, SO A PLAYER WHO WALKS AWAY DOESN'T HOLD THE OTHER'S SLOT (issue 581)
			claims, // A friend game that started since the check: refused (issue 577)
		});
		if (made.busy) { return refuse(req, res, 409, OTHER_FRIEND_GAME); }
		// A 409: the other press saved it first, and its sides stand
		game = made.game_data || (await retrieveGame(rematchId, true)).game_data;
		if (!game) { return res.json({ status: 500, message: "Rematch failed" }); }
		if (made.game_data) { await gameShared.saveFriendColors(game); }
	}

	// Adds it once
	const listError = await movePlayersGame(game, rematchId, "requested_games", "open_games");
	if (listError) { throw listError; }

	let dropped = [];
	for (const playerId of players) {
		const invite = await gameShared.dropSentInvite(playerId);
		if (invite) { dropped.push(invite); }
	}
	return res.json({ status: 200, new_game_id: rematchId, game_data: game, dropped_invites: dropped, message: "Rematch started" });
}

/**
 * @description The player who asked for a rematch takes it back. Safe to repeat. Too late once the other press claimed it: that rematch
 * goes ahead
 * @param  {[string]} req.params.gameId [closed friend game id]
 * @return {[object]} response [{ status, cancelled, message }, cancelled: false when the rematch already started]
 */
async function cancelRematchGame(req, res) {
	const found = await gameShared.loadGame(req, res);
	if (!found) { return; }
	const { gameData, playerId } = found;

	if (await cancelRematch(gameData.game_id.S, playerId)) { return res.json({ status: 200, cancelled: true, message: "Rematch cancelled" }); }
	const latest = await retrieveGame(gameData.game_id.S, true);
	if (latest.game_data?.rematch_game_id) { return res.json({ status: 200, cancelled: false, message: "Rematch started" }); }
	// Already cancelled, or the other player is the one waiting
	return res.json({ status: 200, cancelled: true, message: "No rematch request open" });
}


module.exports = {
	takebackGame, declineTakebackGame, forfeitGame, drawGame, declineDrawGame, aiDrawGame, rematchGame, cancelRematchGame,
};
