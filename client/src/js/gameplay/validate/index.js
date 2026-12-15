/* ---------------------------------------------------------------- */
// CHESS
/* ---------------------------------------------------------------- */
/**
 * @description Sends the player's move (PUT /game/:gameId): the chess routes on the express server (server/controllers/chess/) check & save it
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[string]} gameId [game id]
 * @param  {[object]} _id [player id, the server plays as the signed in session instead]
 * @param  {[object]} move [move array, [from, to]]
 * @param  {[string]} promotion [promotion piece]
 * @return {[object]} response.json() = backend server response object of request data
 */
export async function validate(gameUrl, gameId, _id, move, promotion) {
	const options = {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			move,
			promotion
		})
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}`, options);
}

/**
 * @description Gets a game (GET /game/:gameId)
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[string]} gameId [game id]
 * @param  {[string]} playerId [player id, a guest's is their game id]
 * @return {[object]} response.json() = the game, undefined when there was no answer
 */
export async function getGame(gameUrl, gameId, playerId) {
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}?player_id=${encodeURIComponent(playerId)}`, { method: "GET" });
}

/**
 * @description A new game with the player white & the AI black (POST /game overwrites game_id with a new board): gameplay's fallback for a
 * guest's first game. Home, the guest page & the play page use newAiGame
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[string]} gameId [the guest's game id]
 * @param  {[string]} playerId [the guest's player id]
 * @return {[object]} response.json() = the new game
 */
export async function newGuestAiGame(gameUrl, gameId, playerId) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			game_id: gameId,
			player_id_1: playerId,
			player_id_2: "CHESS_AI",
		})
	};
	return request(`${gameUrl}/game`, options);
}

/**
 * @description New game vs the AI with the start settings from the dropdowns, the server picks the sides (POST /game).
 * Home & the guest page use it, a guest's game_id is overwritten with the new game (their New game)
 * @param  {[string]} gameId [a guest's saved id, left out = the server makes a new one (always for signed in players)]
 * @param  {[string]} startColor [the player's color: "alternate" | "random" | "w" | "b", Restart keeps it]
 * @param  {[number]} aiLevel [the AI's level, Restart keeps it too]
 * @param  {[boolean]} replaceCurrent [signed in: true forfeits the player's open AI game first (one at a time), left out =
 * the server answers 409 while one is open]
 * @param  {[string]} startFen [a set position to start from (the Start position box), blank = the standard position, Restart keeps it]
 * @return {[object]} response [{ status, game_id, ai, ai_level, game_board, ... } | { status: 409, game_id (the open one) }
 * | { status: 400, message } (the FEN can't be played)]
 */
export async function newAiGame(gameUrl, gameId, startColor, aiLevel, replaceCurrent, startFen) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			game_id: gameId,
			start_color: startColor,
			ai_level: aiLevel,
			replace_current: replaceCurrent,
			start_fen: startFen
		})
	};
	return request(`${gameUrl}/game`, options);
}

/**
 * @description Gets a user's game lists for Home (GET /user/:userId)
 */
export async function getUserGameData(gameUrl, userId) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/user/${encodeURIComponent(userId)}`, options);
}

/**
 * @description The game as a PGN file for the menu's Download PGN (GET /game/:gameId/pgn)
 * @return {[object]} response [{ status, pgn, filename }]
 */
export async function getPgn(gameUrl, gameId) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/pgn`, options);
}

/**
 * @description Both players' ratings for the game menu, & this game's rating change once it's over (GET /game/:gameId/ratings)
 * @return {[object]} response [{ status, rated, player_rating, opponent_rating ({ rating, provisional }, null in AI games),
 * opponent_name, rating_change ({ before, after } or null) }]
 */
export async function getRatings(gameUrl, gameId) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/ratings`, options);
}

/**
 * @description A friend game for a signed in player who isn't in it, from white's side (GET /game/:gameId/watch, #104)
 * @return {[object]} response [the game as GET /game/:gameId sends it, plus { white_name, black_name, watching: true }
 * | { status: 403, message } (it can't be watched) | { status: 404 }]
 */
export async function getWatchGame(gameUrl, gameId) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/watch`, options);
}

/**
 * @description The friend games being played that can be watched, newest move first (GET /live, #106)
 * @return {[object]} response [{ status, games: [{ game_id, white_name, black_name }] }]
 */
export async function getLiveGames(gameUrl) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/live`, options);
}

/**
 * @description Invites a friend, the server finds them by username & the game waits (PENDING) until they accept
 * (POST /invite). The server makes the game id
 * @param  {[boolean]} replaceCurrent [true forfeits the player's open friend game first (one at a time), left out = the
 * server answers 409 while one is open]
 * @param  {[string]} startColor [the inviter's color: "alternate" | "random" | "w" | "b", drawn now so the invite shows
 * it, rematches keep it]
 * @param  {[string]} startFen [a set position to start from, blank = the standard position, rematches keep it]
 * @param  {[number]} takebacks [0 = takebacks off, left out = up to 3 per game, rematches keep it]
 * @param  {[number]} daysPerMove [1, 3 or 7 days for each move, left out = no limit, rematches keep it]
 * @param  {[number]} spectators [0 = nobody can watch the game, left out = signed in players can, rematches keep it]
 * @param  {[object]} timeControl [{ initial, increment } in seconds, left out = no clock]
 * @return {[object]} response [{ status, game_id, state: "PENDING" } | { status: 409, game_id (the open one) }
 * | { status: 400, message } (the FEN can't be played)]
 */
export async function initMultiplayerGame(gameUrl, _id, opponent, replaceCurrent, startColor, startFen, takebacks, daysPerMove, spectators, timeControl) {
	let options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			challenger_id: _id,
			opponent_username: opponent,
			replace_current: replaceCurrent,
			start_color: startColor,
			start_fen: startFen,
			takebacks,
			days_per_move: daysPerMove,
			spectators,
			time_control: timeControl
		})
	};
	return request(`${gameUrl}/invite`, options);
}

/**
 * @description Makes a challenge link: a game with the other seat empty, the first signed in player to open the link &
 * join takes it (POST /challenge). The server makes the game id
 * @param  {[boolean]} replaceCurrent [true forfeits the player's open friend game first, left out = the server answers 409
 * while one is open]
 * @param  {[string]} startColor [the player's color: "alternate" | "random" | "w" | "b"]
 * @param  {[string]} startFen [a set position to start from, blank = the standard position]
 * @param  {[number]} takebacks [0 = takebacks off, left out = up to 3 per game]
 * @param  {[number]} daysPerMove [1, 3 or 7 days for each move, left out = no limit]
 * @param  {[number]} spectators [0 = nobody can watch the game, left out = signed in players can]
 * @param  {[object]} timeControl [{ initial, increment } in seconds, left out = no clock]
 * @return {[object]} response [{ status, game_id, state: "PENDING" } | { status: 409, game_id (the open one) }
 * | { status: 400, message } (the FEN can't be played)]
 */
export async function createChallenge(gameUrl, replaceCurrent, startColor, startFen, takebacks, daysPerMove, spectators, timeControl) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			replace_current: replaceCurrent,
			start_color: startColor,
			start_fen: startFen,
			takebacks,
			days_per_move: daysPerMove,
			spectators,
			time_control: timeControl
		})
	};
	return request(`${gameUrl}/challenge`, options);
}

/**
 * @description What the join screen shows (GET /game/:gameId/challenge)
 * @return {[object]} response [{ status, open, name, player_color, start_params } | { status: 500, message: "Game data not found" }]
 */
export async function getChallenge(gameUrl, gameId) {
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/challenge`, { method: "GET" });
}

/**
 * @description Takes a challenge link's empty seat (POST /game/:gameId/join)
 * @param  {[boolean]} replaceCurrent [true forfeits the player's open friend game first, left out = the server answers 409
 * while one is open]
 * @return {[object]} response [the game: { status, game_id, ..., state: "OPEN" } | { status: 409, game_id (the open one) }
 * | { status: 409, message: "Game is taken" }]
 */
export async function joinChallenge(gameUrl, gameId, replaceCurrent) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ replace_current: replaceCurrent })
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/join`, options);
}

/**
 * @description Friend invites: the invited player starts the game (POST /game/:gameId/accept)
 * @param  {[boolean]} replaceCurrent [true forfeits the player's open friend game first, left out = the server answers 409
 * while one is open]
 * @return {[object]} response [the game: { status, game_id, game_board, ..., state: "OPEN" }
 * | { status: 409, game_id (the open one) }]
 */
export async function acceptInvite(gameUrl, gameId, replaceCurrent) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ replace_current: replaceCurrent })
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/accept`, options);
}

/**
 * @description Friend invites: the invited player declines, or the inviter cancels (POST /game/:gameId/decline)
 * @return {[object]} response [{ status, game_id, message }]
 */
export async function declineInvite(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/decline`, options);
}

/**
 * @description AI games: new board with a new game id & the same start settings (level & color), a game that's still
 * going is forfeited first (POST /game/:gameId/restart)
 * @return {[object]} response [the new game: { status, game_id, ai, game_board, ..., state }]
 */
export async function restartGame(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/restart`, options);
}

/**
 * @description Forfeits, the other side wins (POST /game/:gameId/forfeit)
 * @return {[object]} response [{ status, state, winner, reason, ... }]
 */
export async function forfeitGame(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/forfeit`, options);
}

/**
 * @description Offers a draw, or accepts the opponent's offer (POST /game/:gameId/draw). The AI answers right away
 * @return {[object]} response [{ status, state: "CLOSED", winner: "draw", reason: "agreement", ... } | { status, offered: true }
 * | { status, declined: true } | { status: 409, message }]
 */
export async function offerDraw(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/draw`, options);
}

/**
 * @description Turns down the opponent's draw offer (POST /game/:gameId/draw/decline)
 * @return {[object]} response [{ status, declined: true } | { status: 409, message } when it already ended]
 */
export async function declineDraw(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/draw/decline`, options);
}

/**
 * @description Friend games that are over: asks for a rematch, it starts when both players ask within 5 minutes
 * (POST /game/:gameId/rematch)
 * @return {[object]} response [{ status, new_game_id } once it starts | { status, waiting, expires_in, opponent_name,
 * opponent_here } until then]
 */
export async function rematchGame(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/rematch`, options);
}

/**
 * @description Takes back this player's rematch request (POST /game/:gameId/rematch/cancel)
 * @return {[object]} response [{ status, cancelled, message }, cancelled: false when the rematch already started]
 */
export async function cancelRematch(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/rematch/cancel`, options);
}

/**
 * @description AI games: the server picks the AI's move at the game's level & saves it (POST /game/:gameId/ai-move)
 * @return {[object]} response [{ status, game_board, w_knight, b_knight, w_piece, b_piece, state, ..., ai_move: { from, to, promotion } }]
 */
export async function aiMove(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/ai-move`, options);
}

/**
 * @description The analysis board's bot: the move a level's bot plays in a position (POST /bot-move). No game, nothing is saved
 * @param  {[string]} gameUrl [chess api, "/api/chess"]
 * @param  {[string]} fen [the position, the bot is the side to move]
 * @param  {[number]} level [one of GET /levels's]
 * @return {[object]} response [{ status, move: { from, to, promotion } } | { status: 400 | 429, message }]
 */
export async function botMove(gameUrl, fen, level) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ fen, level })
	};
	return request(`${gameUrl}/bot-move`, options);
}

/**
 * @description AI games & finished games: the engine's best move & evaluation of the saved board (POST /game/:gameId/analysis)
 * @return {[object]} response [{ status, game_board, from, to, eval, mate, winChance } | { status: 403, message } a friend
 * game | { status: 409, message } | { status: 503, message } the engine didn't answer]
 */
export async function getAnalysis(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/analysis`, options);
}

/**
 * @description A finished game's review: every move's evaluation, label & each side's accuracy (POST /game/:gameId/review). Asked again while it is made
 * @return {[object]} response [{ status: 200, review } | { status: 202, done, total, waiting } still being made | { status: 400 | 401 | 403 | 409 | 429 | 503, message }]
 */
export async function getReview(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/review`, options);
}

/**
 * @description The moves played from a position in Lichess's opening explorer, through the chess server (GET /explorer)
 * @param  {[string]} fen [the position]
 * @param  {[string]} db ["lichess" | "masters"]
 * @return {[object]} response [{ status: 200, db, white, draws, black, moves: [{ san, white, draws, black }], opening: { eco, name } | null } | { status: 400 | 429 | 503, message }]
 */
export async function getExplorer(gameUrl, fen, db) {
	return request(`${gameUrl}/explorer?fen=${encodeURIComponent(fen)}&db=${encodeURIComponent(db)}`, { method: "GET" });
}

/**
 * @description A random puzzle in a range (GET /puzzle/next), unlimited: nothing is recorded
 * @param  {[string]} theme [one of Lichess's 12 theme names, "" or null for any]
 * @param  {[string]} range ["1400-1600", "" or null for the default]
 * @return {[object]} response [{ status: 200, puzzle: { id, fen, first, rating, themes, url } } | { status: 400 | 404 | 429 | 503, message }]
 */
export async function getNextPuzzle(gameUrl, theme, range) {
	const params = new URLSearchParams();
	if (theme) { params.set("theme", theme); }
	if (range) { params.set("range", range); }
	const query = params.toString();
	return request(`${gameUrl}/puzzle/next${query ? `?${query}` : ""}`, { method: "GET" });
}

/**
 * @description The player's move in a puzzle, checked by the server (POST /puzzle/:puzzleId/move)
 * @param  {[number]} ply [the index of the position the move is played from]
 * @param  {[object]} move [{ from, to, promotion? }]
 * @return {[object]} response [{ status: 200, correct: true, reply, done, rating? } | { status: 200, correct: false, best, rating? } | { status: 400 | 404 | 429, message }]
 */
export async function sendPuzzleMove(gameUrl, puzzleId, ply, move) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ply, from: move.from, to: move.to, promotion: move.promotion })
	};
	return request(`${gameUrl}/puzzle/${encodeURIComponent(puzzleId)}/move`, options);
}

/**
 * @description Starts a gauntlet (POST /gauntlet), its puzzles reserved by the server
 * @param  {[object]} settings [{ min, max, theme ("" for any), length }]
 * @return {[object]} response [{ status: 200, gauntlet, puzzle } | { status: 400 | 404 | 409 | 429 | 503, message }]
 */
export async function startGauntlet(gameUrl, settings) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(settings)
	};
	return request(`${gameUrl}/gauntlet`, options);
}

/**
 * @description The player's open gauntlet and its current puzzle (GET /gauntlet), the solution too once the box is decided
 * @return {[object]} response [{ status: 200, gauntlet, puzzle, solution? } | { status: 404, message }]
 */
export async function getGauntlet(gameUrl) {
	return request(`${gameUrl}/gauntlet`, { method: "GET" });
}

/**
 * @description A move in the open gauntlet's current puzzle (POST /gauntlet/move), checked and recorded by the server
 * @param  {[number]} ply [the index of the position the move is played from]
 * @param  {[object]} move [{ from, to, promotion? }]
 * @return {[object]} response [{ status: 200, correct, reply?, done?, box?, solution?, url?, gauntlet? } | { status: 400 | 404 | 409 | 503, message }]
 */
export async function sendGauntletMove(gameUrl, ply, move) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ply, from: move.from, to: move.to, promotion: move.promotion })
	};
	return request(`${gameUrl}/gauntlet/move`, options);
}

/**
 * @description Next box, See the move or Forfeit on the open gauntlet (POST /gauntlet/<action>)
 * @param  {[string]} action ["next" | "show" | "forfeit"]
 * @return {[object]} response [next: { status: 200, gauntlet, puzzle } | { status: 200, card }; show: { status: 200, solution, url, box, gauntlet }; forfeit: { status: 200, card }]
 */
export async function gauntletAction(gameUrl, action) {
	return request(`${gameUrl}/gauntlet/${action}`, { method: "POST" });
}

/**
 * @description The player's cards from the last 21 days and their saved ones (GET /gauntlets)
 * @return {[object]} response [{ status: 200, cards, featured (card id | null) }]
 */
export async function getGauntlets(gameUrl) {
	return request(`${gameUrl}/gauntlets`, { method: "GET" });
}

/**
 * @description Saves, unsaves or features a card (POST /gauntlets/:id/<action>), or takes the featured one off the profile (POST /gauntlets/unfeature)
 * @param  {[string]} id [the card id, null with "unfeature"]
 * @param  {[string]} action ["save" | "unsave" | "feature" | "unfeature"]
 * @return {[object]} response [{ status: 200, card, featured } | { status: 200, featured: null } | { status: 400 | 404, message }]
 */
export async function cardAction(gameUrl, id, action) {
	const path = action == "unfeature" ? "unfeature" : `${encodeURIComponent(id)}/${action}`;
	return request(`${gameUrl}/gauntlets/${path}`, { method: "POST" });
}

/**
 * @description AI games: takes back the player's last move & the AI's reply to it, if it made one. Friend games: asks
 * the opponent, or accepts their request (POST /game/:gameId/takeback)
 * @return {[object]} response [the game, same as GET /game/:gameId | { status, requested: true, opponent_name } friend
 * games, waiting | { status: 409, message } when it was refused]
 */
export async function takeback(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/takeback`, options);
}

/**
 * @description Friend games: turns down the opponent's takeback request (POST /game/:gameId/takeback/decline)
 * @return {[object]} response [{ status, declined: true, message } | { status: 409, message } when it already ended]
 */
export async function declineTakeback(gameUrl, gameId) {
	const options = {
		method: "POST"
	};
	return request(`${gameUrl}/game/${encodeURIComponent(gameId)}/takeback/decline`, options);
}

/**
 * @description AI levels & their approx Elo for Home's dropdown (GET /levels)
 * @return {[object]} response [{ status, levels: [{ level, elo }], default_level }]
 */
export async function getLevels(gameUrl) {
	const options = {
		method: "GET"
	};
	return request(`${gameUrl}/levels`, options);
}

/**
 * @description Saves the settings page's Default start settings (PUT /api/user/settings), Home's dropdowns start on them
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[object]} settings [{ ai_level, ai_color, friend_color }]
 * @return {[object]} response [{ status, settings (as saved), message }]
 */
export async function saveSettings(userUrl, settings) {
	const options = {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(settings)
	};
	return request(`${userUrl}/settings`, options);
}

/**
 * @description Saves the settings page's Username (PUT /api/user/username), the name friends see on invites & games
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} username [3 - 20 letters, numbers, _ or -]
 * @return {[object]} response [{ status, username (as saved), message }, status 400 when it can't be used, 409 when it's taken]
 */
export async function saveUsername(userUrl, username) {
	const options = {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ username })
	};
	return request(`${userUrl}/username`, options);
}

/**
 * @description Saves one account setting on its own route (PUT /api/user/settings/<name>): status display, chat, a notify switch,
 * the language or the theme. Not async, like the page copies it replaced: the caller gets request()'s own promise
 * @param  {[string]} url [the setting's route, e.g. "/api/user/settings/chat"]
 * @param  {[object]} body [only that setting, e.g. { chat: "quick" }]
 * @return {[object]} response [a promise of { status, settings?, message }, undefined when there was no answer]
 */
export function saveUserSetting(url, body) {
	return request(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

/**
 * @description Saves the account's language, the one its emails & push are written in (PUT /api/user/settings/language), syncLanguage calls it
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} code ["en" | "es"]
 */
export function saveLanguage(userUrl, code) {
	return saveUserSetting(`${userUrl}/settings/language`, { language: code });
}

/**
 * @description Saves the account's theme, so a new device opens in it (PUT /api/user/settings/theme), only that field
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} theme [a theme id listed in THEMES]
 * @return {[object]} response [a promise of { status, theme, message }, undefined when there was no answer]
 */
export function saveTheme(userUrl, theme) {
	return saveUserSetting(`${userUrl}/settings/theme`, { theme });
}

/**
 * @description The usernames starting with what was typed (GET /api/user/search), names only
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} prefix [what was typed]
 * @return {[object]} response [{ status: 200, usernames } | { status: 429, message }]
 */
export async function searchPlayers(userUrl, prefix) {
	return request(`${userUrl}/search?q=${encodeURIComponent(prefix)}`, { method: "GET" });
}

/**
 * @description The player's friends & friend requests for the Friends page & Home's waiting line (GET /api/user/friends), names only
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @return {[object]} response [{ status: 200, friends: [{ username, online }], sent: [{ username }], received: [{ username }] }]
 */
export async function getFriends(userUrl) {
	return request(`${userUrl}/friends`, { method: "GET" });
}

/**
 * @description A player's profile (GET /api/user/profile/:username), never an email or id
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} username [their username]
 * @return {[object]} response [{ status: 200, username, is_me, rating, record, recent_games, rating_history } | { status: 404, message }]
 */
export async function getProfile(userUrl, username) {
	return request(`${userUrl}/profile/${encodeURIComponent(username)}`);
}

/**
 * @description The top rated players (GET /api/user/leaderboard)
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @return {[object]} response [{ status: 200, players: [{ rank, username, rating, rated_games }] }]
 */
export async function getLeaderboard(userUrl) {
	return request(`${userUrl}/leaderboard`);
}

/**
 * @description One friend action on the player holding a username (POST /api/user/friends/:action)
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @param  {[string]} action ["request", "accept", "decline", "cancel" or "remove"]
 * @param  {[string]} username [their username]
 * @param  {[string]} ref [unblock only: a blocked player without a username, from GET /api/user/friends blocked]
 * @return {[object]} response [{ status, message }, status 400, 404 or 409 says why it can't, 429 when a limit is hit]
 */
export async function friendAction(userUrl, action, username, ref) {
	const options = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ username, ref })
	};
	return request(`${userUrl}/friends/${action}`, options);
}

/**
 * @description Delete my account (DELETE /api/user): the server deletes the Auth0 login, forfeits the open games, cancels
 * & declines the invites, then deletes the user_db row
 * @param  {[string]} userUrl [user api, "/api/user"]
 * @return {[object]} response [{ status, message }]
 */
export async function deleteUserData(userUrl) {
	const options = {
		method: "DELETE"
	};
	return request(userUrl, options);
}

/**
 * @description The newest chat reports for the admins' Reports page (GET /api/admin/reports)
 * @param  {[string]} adminUrl [admin api, "/api/admin"]
 * @return {[object]} response [{ status: 200, reports } | { status: 403 } no longer an admin]
 */
export function getReports(adminUrl) {
	return request(`${adminUrl}/reports`, { method: "GET" });
}

/**
 * @description fetch() for the chess routes. The server takes the player from the session cookie,
 * so a 401 means the access token expired mid game: re-up the session once & try again. The card routes use it too (gameplay/cards/api.js)
 */
export async function request(url, options) {
	try {
		let res = await fetch(url, options);
		if (res.status == 401) {
			const refresh = await fetch("/api/auth/refresh", { method: "POST" });
			if (refresh.ok) { res = await fetch(url, options); }
		}
		const body = await res.json();
		// The server broke. A refused move is an HTTP 4xx, its body says the same status (server/controllers/chess/)
		if (res.status >= 500) { body.serverError = true; }
		return body;
	} catch {
		return; // No answer (offline, or not JSON): every caller gets undefined
	}
}
