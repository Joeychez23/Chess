/*
 *  games.js  --  chess server tests
 *	Friend Games Through The Routes
 *  The invite-then-accept every game test starts from, a finished one, and a player's move, game read & Home
 *
 */

const assert = require("node:assert/strict");
const { call, player, named } = require("./server.js");

const asPlayer = (who) => (typeof who == "string" ? player(who) : who);

/**
 * @description White invites black (the inviter plays white), black accepts
 * @param  {[object]} options [{ white, black: a name ("alice") or a player(), invite: more invite fields ({ days_per_move: 1 }),
 * nameWhite: give the inviter a username first, expectAccepted: assert the accept answered 200 }]
 * @return {[object]} game [{ gameId, white, black }, players from player()]
 */
async function friendGame({ white = "alice", black = "bob", invite = {}, nameWhite = false, expectAccepted = false } = {}) {
	[white, black] = [asPlayer(white), asPlayer(black)];
	if (nameWhite) { await named(white); }
	const sent = await call("POST", "/api/chess/invite", { as: white, body: { opponent_username: await named(black), start_color: "w", ...invite } });
	const accepted = await call("POST", `/api/chess/game/${sent.game_id}/accept`, { as: black, body: {} });
	if (expectAccepted) { assert.equal(accepted.status, 200); }
	return { gameId: sent.game_id, white, black };
}

/**
 * @description A friend game where white & black take turns playing the moves (each must answer 200), then black forfeits
 * @param  {[object]} options [friendGame()'s, and moves: [["e2", "e4"], ...]]
 * @return {[object]} game [{ gameId, white, black, forfeit: the forfeit's answer }]
 */
async function finishedFriendGame({ moves = [], ...options } = {}) {
	const { gameId, white, black } = await friendGame(options);
	for (let i = 0; i < moves.length; i++) {
		assert.equal((await move(gameId, i % 2 == 0 ? white : black, ...moves[i])).status, 200);
	}
	const forfeit = await call("POST", `/api/chess/game/${gameId}/forfeit`, { as: black });
	return { gameId, white, black, forfeit };
}

/**
 * @description A player's move, e.g. move(gameId, alice, "e2", "e4")
 */
const move = (gameId, as, ...squares) => call("PUT", `/api/chess/game/${gameId}`, { as, body: { move: squares } });

/**
 * @description The game as a player's board reads it
 */
const load = (gameId, as) => call("GET", `/api/chess/game/${gameId}`, { as });

/**
 * @description A player's Home: their games, invites & settings
 */
const home = (as) => call("GET", `/api/chess/user/${as.id}`, { as });

module.exports = { friendGame, finishedFriendGame, move, load, home };
