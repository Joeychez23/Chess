/*
 *  chess.shapers.js  --  chess server
 *	Chess Routes: the bodies sent back
 *  A game as one player sees it, a game for Home's lists, and the read* helpers that turn a stored item or a request's
 *  fields into what the client is sent or the data service saves
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const config = require("../../config");
const { readLevel } = require("../../utils/ai.js");
const { isColor, newStartParams, otherColor, NOTIFY_FIELDS, LANGUAGES, isThemeName } = require("../../utils/games.js");
const { abortAt, chatAllowed, gameOpen, isAiGame, playerColor, playerName, startParams, takebacksLeft, watchable } = require("../../utils/plainItems.js");
const { refusal } = require("../answers.js");

const CHAT_SETTINGS = ["on", "quick", "off"]; // "quick": QUICK MESSAGES ONLY (#111)

/* ---------------------------------------------------------------- */
// Games
/* ---------------------------------------------------------------- */
/**
 * @description The whole game as one player sees it, what the client loads a board from (a load & a takeback)
 * @param  {[object]} response [{ status, game_data, message }]
 * @param  {[string]} playerId [the requester, playerInGame]
 * @return {[object]} body [see getGame]
 */
function playerGame(response, playerId) {
	const gameData = response.game_data;
	const myColor = playerColor(playerId, gameData);
	const opponentColor = otherColor(myColor);

	return {
		status: response.status,
		game_id: gameData.game_id,
		game_board: gameData.game_board,
		// "cards": a Chess Cards game, its page loads it from /api/chess/cards
		mode: gameData.mode || "chess",
		ai: isAiGame(gameData),
		ai_level: aiLevel(gameData),
		// { color: "alternate" | "random" | "w" | "b", fen (a set position) }, what restart & rematch reuse
		start_params: startParams(gameData),
		player_color: myColor,
		opponent_color: opponentColor,
		// Friend games: Home's "vs Bob"
		opponent_name: playerName(gameData, opponentColor),
		moves: gameData.moves,
		prev_move: gameData.prev_move,
		...pieceLooks(gameData),
		// Whether anyone signed in can watch it (the game menu's Copy Watch Link)
		watchable: watchable(gameData),
		// Whether the players can chat (the Chat tab): chat is switched on & it's a friend chess game that was accepted
		chat: config.chatEnabled && chatAllowed(gameData),
		...gameState(gameData),
		message: response.message,
	};
}

/**
 * @description The opening's name & how each side's pieces look, in every board body (playerGame, gameResponse), in this key order
 * @param  {[object]} gameData [game item]
 * @return {[object]} fields [{ opening, w_knight, b_knight, w_piece, b_piece }]
 */
function pieceLooks(gameData) {
	return {
		opening: readOpening(gameData),
		w_knight: gameData.w_knight,
		b_knight: gameData.b_knight,
		w_piece: gameData.w_piece,
		b_piece: gameData.b_piece,
	};
}

/**
 * @description Response for a created or moved game (same body the lambda sent)
 * @param  {[object]} response [{ status, game_data, message }]
 * @return {[object]} body
 */
function gameResponse(response) {
	// The request failed
	if (!response.game_data) { return refusal(response); }

	const gameData = response.game_data;
	return {
		status: response.status,
		game_id: gameData.game_id,
		ai: isAiGame(gameData),
		ai_level: aiLevel(gameData),
		game_board: gameData.game_board,
		...pieceLooks(gameData),
		...gameState(gameData),
		message: response.message,
	};
}

/**
 * @description The game's result fields, sent with every game response
 * @param  {[object]} gameData [game item]
 * @return {[object]} result [{ state: "PENDING" | "OPEN" | "CLOSED", winner: "w" | "b" | "draw" | null, reason,
 * draw_offer: the color with a standing draw offer | null, takeback_request: the color with a standing takeback request | null,
 * takebacks_left: friend games' takebacks left, AI games have no limit: null, move_deadline: when the next move is due in epoch seconds | null,
 * clock: a timed game's clocks | null, see clock(), abort_ms: ms an online game's side to move has left for its first move | null }]
 */
function gameState(gameData) {
	const drawOffer = gameData.draw_offer_player_id;
	const takebackRequest = gameData.takeback_player_id;
	return {
		state: gameData.state || "OPEN",
		winner: gameData.winner || null,
		reason: gameData.reason || null,
		draw_offer: drawOffer ? playerColor(drawOffer, gameData) : null,
		takeback_request: takebackRequest ? playerColor(takebackRequest, gameData) : null,
		takebacks_left: isAiGame(gameData) ? null : takebacksLeft(gameData),
		move_deadline: openDeadline(gameData),
		clock: clock(gameData),
		abort_ms: abortMs(gameData),
	};
}

/**
 * @description A timed game's clocks at the moment of the response (#85)
 * @param  {[object]} gameData [game item, a timed game has white_ms, black_ms & clock_now, turn_started_at once the first move is made]
 * @return {[object]} clock [null for an untimed game, else { white_ms, black_ms (ms left), running: the side to move while its clock runs | null },
 * the running side's time already counted down to clock_now]
 */
function clock(gameData) {
	if (typeof gameData.white_ms != "number" || typeof gameData.black_ms != "number") { return null; } // 0 is a clock: the side that lost on time
	const running = gameOpen(gameData) && gameData.turn_started_at ? gameData.game_board.split(" ")[1] : null;
	const left = { white_ms: gameData.white_ms, black_ms: gameData.black_ms, running };
	if (running) {
		const key = running == "w" ? "white_ms" : "black_ms";
		const elapsed = Math.max(0, (gameData.clock_now ?? gameData.turn_started_at) - gameData.turn_started_at); // A clock that stepped back adds no time
		left[key] = Math.max(0, left[key] - elapsed);
	}
	return left;
}

/**
 * @description How long the side to move has left for its first move in an online game (#132), counted from clock_now
 * @param  {[object]} gameData [game item]
 * @return {[number]} ms [never below 0, null when the game has no abort pending]
 */
function abortMs(gameData) {
	const abort = abortAt(gameData);
	return abort === null ? null : Math.max(0, abort - (gameData.clock_now ?? Date.now()));
}

/**
 * @description When the next move is due in a game that's still going
 * @param  {[object]} gameData [game item]
 * @return {[number]} deadline [epoch seconds, null when the game has no limit or it's over]
 */
function openDeadline(gameData) {
	return gameData.move_deadline && gameOpen(gameData) ? Number(gameData.move_deadline) : null;
}

/**
 * @description The game's saved opening, sent with every game response
 * @param  {[object]} gameData [game item]
 * @return {[object]} opening [{ eco, name }, null until the game reaches a named position]
 */
function readOpening(gameData) {
	return gameData.opening ? JSON.parse(gameData.opening) : null;
}

/**
 * @description The AI's level, sent with every AI game response
 * @param  {[object]} gameData [game item]
 * @return {[number]} level [null for friend games, AI games made before levels get the default]
 */
function aiLevel(gameData) {
	return isAiGame(gameData) ? readLevel(gameData.ai_level) : null;
}

/* ---------------------------------------------------------------- */
// Home's Lists
/* ---------------------------------------------------------------- */
/**
 * @description One game for Your games or Finished games on Home
 * @param  {[object]} gameData [game item, pruneGameList's projection is enough]
 * @param  {[string]} playerId [the user the list is for]
 * @return {[object]} summary [{ game_id, mode ("chess" | "cards"), ai, ai_level, opponent_name, player_color, start_params, opening, move_deadline }]
 */
function gameSummary(gameData, playerId) {
	const myColor = playerColor(playerId, gameData);
	return {
		game_id: gameData.game_id,
		// "cards": Home opens it as a Chess Cards game, like GET /game/:gameId says
		mode: gameData.mode || "chess",
		ai: isAiGame(gameData),
		ai_level: aiLevel(gameData),
		opponent_name: playerName(gameData, otherColor(myColor)),
		player_color: myColor,
		start_params: startParams(gameData),
		opening: readOpening(gameData),
		move_deadline: openDeadline(gameData),
	};
}

/**
 * @description One game for Open games on Home, which draws its board
 * @param  {[object]} gameData [game item, the data service's list projection (db.client.js readListGames) with the board & facing lists]
 * @param  {[string]} playerId [the user the list is for]
 * @return {[object]} summary [gameSummary's fields + { game_board, w_knight, b_knight, w_piece, b_piece } as stored, facing lists are JSON strings, undefined on older games]
 */
function openGameSummary(gameData, playerId) {
	const { game_board, w_knight, b_knight, w_piece, b_piece } = gameData;
	return { ...gameSummary(gameData, playerId), game_board, w_knight, b_knight, w_piece, b_piece };
}

/**
 * @description The requester's open AI game or friend game, they only have one of each at a time
 * @param  {[object]} mine [myGames(): their row with expired games & invites pruned]
 * @param  {[boolean]} ai [true = the AI game, false = the friend game]
 * @return {[object]} gameData [the game item, null when there's none open]
 */
function openGame(mine, ai) {
	const userData = mine.user_data;
	// No games yet
	if (!userData) { return null; }
	const gameId = ai ? userData.ai_game_id : userData.friend_game_id;
	return userData.open_game_list.find((game) => game.game_id == gameId) || null;
}

/**
 * @description The PENDING invites the requester got
 * @param  {[object]} mine [myGames()]
 * @return {[array]} invites [[{ game_id, name, player_id, player_color, start_params }], see pruneInvites in data-service/db/]
 */
function receivedInvites(mine) {
	return mine.user_data?.received_invites || [];
}

/* ---------------------------------------------------------------- */
// Settings
/* ---------------------------------------------------------------- */
/**
 * @description The start settings a request asks for (Home & the guest page's dropdowns & Start position box, the invite form).
 * With a fen, replaying the moves (threefold, PGN, takebacks, replays) has to start from it, not the standard position
 * @param  {[object]} body [req.body, { start_color: "alternate" | "random" | "w" | "b", takebacks (the invite form): 0 = off,
 * days_per_move (the invite form): 1, 3 or 7, spectators (the invite form): 0 = off, time_control (the invite form): one of TIME_CONTROLS }]
 * @param  {[string]} fen [the set position from checkStartFen(body.start_fen), false = the standard position]
 * @return {[object]} params [{ color, fen (only for a set position), takebacks (only when off: 0), days_per_move (only with a limit), spectators (only when off: 0),
 * time_control (only when timed, which turns takebacks & days_per_move off) },
 * any other color is Random (the default)]
 */
function readStartParams(body, fen) {
	return newStartParams(body?.start_color, fen, body?.takebacks, body?.days_per_move, body?.spectators, body?.time_control);
}

/**
 * @description The settings a request saves (the settings page's Default start settings)
 * @param  {[object]} body [req.body, { ai_level, ai_color, friend_color, status_display, chat }]
 * @return {[object]} settings [{ ai_level (600 - 3200 in steps of 100, anything else is the default level),
 * ai_color, friend_color ("alternate" | "random" | "w" | "b", anything else is Alternate),
 * status_display ("effects" | "badges", anything else is Effects), chat ("on" | "quick" | "off", anything else is On),
 * the six NOTIFY_FIELDS switches (a boolean, anything else is false for email_*, true for push_*),
 * language (one of LANGUAGES, anything else is null: not chosen yet), theme (a theme id passing isThemeName, anything else is null) }]
 */
function readSettings(body) {
	return {
		ai_level: readLevel(body?.ai_level),
		ai_color: readColor(body?.ai_color),
		friend_color: readColor(body?.friend_color),
		status_display: isStatusDisplay(body?.status_display) ? body.status_display : "effects",
		chat: isChatSetting(body?.chat) ? body.chat : "on",
		...Object.fromEntries(NOTIFY_FIELDS.map((field) => [field, typeof body?.[field] == "boolean" ? body[field] : field.startsWith("push_")])), // EMAIL OFF, PUSH ON UNTIL SWITCHED (#124)
		language: LANGUAGES.includes(body?.language) ? body.language : null, // #71
		theme: isThemeName(body?.theme) ? body.theme : null, // NULL: NONE SAVED, THE DEVICE KEEPS ITS OWN (#153)
	};
}

/**
 * @description How a card game draws statuses: effects on the pieces, or badges
 * @param  {[string]} value [a status_display setting]
 * @return {[boolean]} known
 */
function isStatusDisplay(value) {
	return value === "effects" || value === "badges";
}

/**
 * @description Who a player chats with: everyone in their friend games, quick messages only, or nobody
 * @param  {[string]} value [a chat setting]
 * @return {[boolean]} known
 */
function isChatSetting(value) {
	return CHAT_SETTINGS.includes(value);
}

/**
 * @description A start color setting, Alternate is the default
 * @param  {[string]} value [a color setting]
 * @return {[string]} color ["alternate" | "random" | "w" | "b"]
 */
function readColor(value) {
	return isColor(value) ? value : "alternate";
}

/**
 * @description A player's saved settings, Home's dropdowns start on them
 * @param  {[object]} userData [user_db row]
 * @return {[object]} settings [same as readSettings, a player who never saved any gets the defaults]
 */
function userSettings(userData) {
	let saved = {};
	try { saved = JSON.parse(userData?.settings || "{}"); } catch { }
	return readSettings(saved);
}


module.exports = {
	playerGame, gameResponse, gameState, clock, readOpening, aiLevel,
	gameSummary, openGameSummary, openGame, receivedInvites,
	readStartParams, readSettings, isStatusDisplay, isChatSetting, userSettings,
};
