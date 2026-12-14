/*
 *  game.match.js  --  data service
 *	Game Routes: matchmaking
 *  The chess server pairs two seekers with the same time control and asks for their game here: an OPEN online timed friend game,
 *  no invite step. Only the chess server calls it (signed, no player)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { initializeGame, retrieveUser, blockedEither } = require("../../db/index.js");
const { newStartParams, pickSides, isId, readTimeControl } = require("../../utils/games.js");
const { refuse } = require("../../utils/refuse.js");
const gameShared = require("./game.shared.js");

/* ---------------------------------------------------------------- */
// Match (POST)
/* ---------------------------------------------------------------- */
/**
 * @description Makes a matched pair's game: OPEN, online (aborted unless both move in time, initializeGame), named by username or "Player".
 * Each player gets the side they didn't have last (last_friend_color), random when that doesn't settle it. The chess server checked
 * both were seeking; this answers what it can't see (rows, blocks, open friend games)
 * @param  {[object]} req.body [{ players: [idA, idB], time_control: one of TIME_CONTROLS }]
 * @return {[object]} response [initializeGame's { status, game_data (OPEN), message } | 403 { blocked: true } | 404 { missing: [ids] } | 409 { busy: [ids] }]
 */
async function matchGame(req, res) {
	const { players, time_control } = req.body || {};
	if (!Array.isArray(players) || players.length != 2 || !players.every(isId) || players[0] == players[1]) {
		return refuse(req, res, 400, "Invalid players");
	}
	const control = readTimeControl(time_control);
	if (!control) { return refuse(req, res, 400, "Invalid time control"); }
	const [idA, idB] = players;
	const rows = await Promise.all(players.map((id) => retrieveUser(id, true)));
	const missing = players.filter((id, i) => !rows[i].user_data); // A ROW DELETED WHILE QUEUED (DELETE MY DATA): ONLY THEY STOP SEEKING
	if (missing.length) { return refuseWith(req, res, 404, "Player not found", { missing }); }
	if (await blockedEither(idA, idB)) { return refuseWith(req, res, 403, "These players can't be matched", { blocked: true }); }
	const current = await Promise.all(players.map((id) => gameShared.currentGame(id, false)));
	const busy = players.filter((id, i) => current[i]);
	if (busy.length) { return refuseWith(req, res, 409, "Player in another game", { busy }); }

	const params = newStartParams("random", false, undefined, undefined, undefined, control);
	const [lastA, lastB] = rows.map((row) => row.user_data.last_friend_color?.S);
	// pickSides' alternate flips A's last side; with only B's known, A takes B's last side so B flips. The same or none: random
	const aLast = lastA && lastA != lastB ? lastA : !lastA && lastB ? (lastB == "w" ? "b" : "w") : undefined;
	const sides = pickSides({ color: "alternate" }, idA, idB, aLast);
	const names = await Promise.all([sides.white, sides.black].map(async (id) => (await gameShared.username(id)) || "Player"));
	const response = await initializeGame(false, sides.white, sides.black, false, {
		names: { w: names[0], b: names[1] },
		start_params: params,
		online: true,
	});
	if (response.status == 200) { await gameShared.saveFriendColors(response.game_data); }
	return gameShared.created(req, res, response);
}

/**
 * @description refuse() with extra fields in the body, for the chess server to act on (blocked, missing, busy)
 */
function refuseWith(req, res, status, reason, extra) {
	console.log(`REFUSED ${req.method} ${req.baseUrl}${req.path} ${status} ${reason}`); // THE SAME LINE AS refuse()
	return res.status(status).json({ status, ...extra, message: reason });
}


module.exports = { matchGame };
