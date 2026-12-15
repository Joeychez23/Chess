/*
 *  games.js  --  chess server & data service
 *	Game Checks
 *  Who's in a game & what state it's in, the checks the game routes make against the stored game before they save anything.
 *  The chess server uses them to refuse a bad request early, the data service checks every action again.
 *  server/utils/games.js & data-service/utils/games.js are the same file, data-service/test/service/shared.test.js fails when they differ
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const crypto = require("crypto");

// Players & ids
const ID = /^[A-Za-z0-9_-]{1,64}$/; // GAME IDS (newGameId'S, OLDER OBJECT IDS, THE TESTS' "game1") & PLAYER IDS (AUTH0 IDS WITHOUT "auth0|")
const OPEN_SEAT = "OPEN_SEAT"; // THE EMPTY SIDE OF A CHALLENGE LINK'S GAME, THE FIRST SIGNED IN PLAYER TO JOIN TAKES IT
const AI_PLAYER_ID = "CHESS_AI"; // THE COMPUTER'S SIDE OF AN AI GAME (Stockfish, OR CARD GUY IN A CARD GAME)
const DELETED_PLAYER_ID = "DELETED_PLAYER"; // A DELETED PLAYER'S SIDE OF THEIR FINISHED FRIEND GAMES (db.erase.js eraseGamesOf), NO ROW HAS IT
const DELETED_NAME = "Deleted player"; // THEIR NAME IN THOSE GAMES, THE SPACE MEANS NO USERNAME CAN BE IT
const AI_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8]; // THE 8 LEVELS FROM BEFORE, STILL TAKEN (THE CHESS SERVER READS THEM AS THE CLOSEST OF TODAY'S)
for (let elo = 600; elo <= 3200; elo += 100) { AI_LEVELS.push(elo); } // TODAY'S LEVELS, THEIR ELO: server/utils/ai.js BUILDS ITS LEVELS FROM THESE, THE ENGINE SETTINGS STAY ON THE CHESS SERVER
const DEFAULT_LEVEL = 1300;

// Clocks & deadlines
const SECONDS_PER_DAY = 24 * 60 * 60;
const ABORT_MS = 30000; // A MATCHED ONLINE GAME IS ABORTED WHEN A SIDE DOESN'T MAKE ITS FIRST MOVE IN THIS LONG
const LAG_BUDGET_MS = 1000; // THE LAG A PLAYER CAN BE GIVEN BACK AT THE START OF A TIMED GAME, & THE MOST THE BUDGET HOLDS (#566)
const LAG_REFILL_MS = 100; // ADDED TO THE MOVER'S BUDGET EACH MOVE: A ROUND TRIP ABOVE THIS EVERY MOVE RUNS THE BUDGET DOWN
const LAG_CAP_MS = 500; // MOST OF A MOVE'S MEASURED ROUND TRIP GIVEN BACK, & HOW LONG PAST THE FLAG A GAME STAYS OPEN FOR A MOVE IN FLIGHT (#85)
const DEADLINE_WARN_LEAD = { 1: 4 * 3600, 3: 12 * 3600, 7: 24 * 3600 }; // SECONDS BEFORE THE DEADLINE ITS WARNING GOES OUT, BY days_per_move (#121)
const WATCH_AFTER_END = 10 * 60; // SECONDS A FINISHED GAME CAN STILL BE WATCHED, SO A SPECTATOR WHO WAS WATCHING SEES THE RESULT

// Start settings
const MAX_TAKEBACKS = 3; // ACCEPTED TAKEBACKS PER FRIEND GAME
const DAYS_PER_MOVE = [1, 3, 7]; // THE TIME LIMITS A FRIEND GAME CAN HAVE
const TIME_CONTROLS = [{ initial: 60, increment: 0 }, { initial: 180, increment: 2 }, { initial: 300, increment: 0 }, { initial: 600, increment: 0 }, { initial: 900, increment: 10 }]; // A TIMED FRIEND GAME'S CLOCKS, SECONDS EACH + SECONDS ADDED PER MOVE (#85)

// Chat
const CHAT_MAX_LENGTH = 200; // CHARACTERS IN ONE CHAT MESSAGE (#107)
const CHAT_MAX_MESSAGES = 200; // KEPT PER GAME, THE OLDEST GOES FIRST: 200 x 200 STAYS WELL UNDER A DYNAMODB ITEM'S 400 KB
const QUICK_MESSAGES = ["Good luck", "Good game", "Nice move", "Thanks"]; // SENT WITH ONE PRESS, ALL A "QUICK MESSAGES ONLY" PLAYER SENDS OR SEES (#111)
const REPORT_REASONS = ["abuse", "spam", "cheating", "other"]; // #110

// Notifications & settings
const NOTIFY_EVENTS = ["turn", "invite", "deadline"]; // WHAT A PLAYER CAN BE TOLD ABOUT (#84)
const NOTIFY_FIELDS = ["email_turn", "email_invite", "email_deadline", "push_turn", "push_invite", "push_deadline"]; // THE SETTINGS' SWITCHES, <channel>_<event> (#124)
const PUSH_MAX_SUBSCRIPTIONS = 5; // DEVICES A PLAYER CAN HAVE PUSH ON, THE OLDEST GOES FIRST (#122)
const LANGUAGES = ["en", "es"]; // THE SITE'S LANGUAGES, ENGLISH FIRST (THE CLIENT'S LIST IS client/src/js/i18n/index.js) (#71)
const THEME_NAME = /^[a-z0-9-]{1,24}$/; // A THEME'S FOLDER NAME; THE CLIENT LISTS THE REAL ONES (client/src/js/gameplay/themes/index.js) (#153)

/* ---------------------------------------------------------------- */
// Players
/* ---------------------------------------------------------------- */
/**
 * @description The requester's player id in this game. A guest's player id is their game's id, so a guest is only ever in that one game
 * (an AI game). That stops a guest whose game id is another player's id, or "CHESS_AI", from acting in someone else's game
 * @param  {[object]} player [req.player, see middleware/player.js]
 * @param  {[object]} gameData [game item]
 * @return {[string]} playerId [null when the requester isn't in the game]
 */
function playerInGame(player, gameData) {
	if (!player) { return null; }
	if (player.guest && (gameData.game_id.S != player.id || !isAiGame(gameData))) { return null; }
	if (player.id == gameData.white_player_id.S || player.id == gameData.black_player_id.S) { return player.id; }
	return null;
}

/**
 * @description The color a player in the game plays
 * @param  {[string]} playerId [from playerInGame]
 * @param  {[object]} gameData [game item]
 * @return {[string]} color ["w" or "b"]
 */
function playerColor(playerId, gameData) {
	return playerId == gameData.white_player_id.S ? "w" : "b";
}

/**
 * @description The other side's color
 * @param  {[string]} color ["w" or "b"]
 * @return {[string]} color ["b" for "w", "w" for anything else]
 */
function otherColor(color) {
	return color == "w" ? "b" : "w";
}

/**
 * @description The player on the other side from a player in the game
 * @param  {[string]} playerId [white or black]
 * @param  {[object]} gameData [game item]
 * @return {[string]} playerId [black's for white, white's for anyone else]
 */
function opponentId(playerId, gameData) {
	return playerId == gameData.white_player_id.S ? gameData.black_player_id.S : gameData.white_player_id.S;
}

/**
 * @description The color the computer plays in an AI game
 * @param  {[object]} gameData [game item]
 * @return {[string]} color ["w" or "b"]
 */
function aiColor(gameData) {
	return playerColor(AI_PLAYER_ID, gameData);
}

/**
 * @description The player who sent a friend game's invite (whose color pick start_params holds), the white player in games from before inviter_id
 * @param  {[object]} gameData [friend game item]
 * @return {[string]} playerId
 */
function inviterId(gameData) {
	return gameData.inviter_id?.S || gameData.white_player_id.S;
}

/**
 * @description The name a friend game shows for a side (a username, or the Auth0 screenname from before they picked one)
 * @param  {[object]} gameData [friend game item]
 * @param  {[string]} color ["w" or "b"]
 * @return {[string]} name [null when the game has none]
 */
function playerName(gameData, color) {
	return (color == "w" ? gameData.white_name?.S : gameData.black_name?.S) || null;
}

/**
 * @description True when either side is the computer
 * @param  {[object]} gameData [game item]
 * @return {[boolean]} ai
 */
function isAiGame(gameData) {
	return gameData.white_player_id.S == AI_PLAYER_ID || gameData.black_player_id.S == AI_PLAYER_ID;
}

/**
 * @description Whether a player id from a game is a guest's
 * @param  {[string]} userId [a player id from a game]
 * @param  {[string]} gameId [the game's id, a guest's player id is their game id ("GUEST_USER" on older games)]
 * @return {[boolean]} guest
 */
function isGuest(userId, gameId) {
	return userId == gameId || userId == "GUEST_USER";
}

/**
 * @description Whether a player id from a game has a user_db row (game lists, a record): the AI, guests and an open seat don't
 * @param  {[string]} userId [a player id from a game]
 * @param  {[string]} gameId [the game's id (isGuest)]
 * @return {[boolean]} hasRow
 */
function hasUserRow(userId, gameId) {
	return !(userId == AI_PLAYER_ID || userId == OPEN_SEAT || isGuest(userId, gameId));
}

/* ---------------------------------------------------------------- */
// State
/* ---------------------------------------------------------------- */
/**
 * @description True from the start (or the accept) until the game is checkmated, drawn or forfeited
 * @param  {[object]} gameData [game item]
 * @return {[boolean]} open
 */
function gameOpen(gameData) {
	return (gameData.state?.S || "OPEN") == "OPEN";
}

/**
 * @description True for a friend invite nobody has answered yet
 * @param  {[object]} gameData [game item]
 * @return {[boolean]} pending
 */
function gamePending(gameData) {
	return gameData.state?.S == "PENDING";
}

/**
 * @description The empty side of a challenge link's game that nobody has joined yet
 * @param  {[object]} gameData [game item]
 * @return {[string]} color ["w" or "b", null when there's no seat left to take]
 */
function openSeat(gameData) {
	if (!gamePending(gameData)) { return null; }
	if (gameData.white_player_id.S == OPEN_SEAT) { return "w"; }
	return gameData.black_player_id.S == OPEN_SEAT ? "b" : null;
}

/**
 * @description The color to move, from the board's FEN (its second field)
 * @param  {[object]} gameData [game item]
 * @return {[string]} turn ["w" or "b"]
 */
function turnColor(gameData) {
	return gameData.game_board.S.split(" ")[1];
}

/* ---------------------------------------------------------------- */
// Move Deadline
/* ---------------------------------------------------------------- */
/**
 * @description When the next move is due in a game with a time limit, counted from now
 * @param  {[object]} gameData [game item, start_params.days_per_move is the limit]
 * @return {[string]} deadline [epoch seconds as DynamoDB saves a number, null when the game has no limit]
 */
function moveDeadline(gameData) {
	const days = startParams(gameData).days_per_move;
	return days ? String(Math.floor(Date.now() / 1000) + days * SECONDS_PER_DAY) : null;
}

/**
 * @description True for an open game whose player to move ran out of time, or a matched online game past its abort_at
 * @param  {[object]} gameData [game item, the game lists' projection is enough]
 * @return {[boolean]} overdue
 */
function overdue(gameData) {
	const flag = flagAt(gameData);
	if (flag !== null && flag + LAG_CAP_MS <= Date.now()) { return true; }
	const abort = abortAt(gameData);
	if (abort !== null && abort <= Date.now()) { return true; }
	return gameOpen(gameData) && !gamePending(gameData) && !!gameData.move_deadline && Number(gameData.move_deadline.N) * 1000 <= Date.now();
}

/**
 * @description When a matched online game is aborted for want of a first move (abort_at, set at the start & again on white's first move)
 * @param  {[object]} gameData [game item]
 * @return {[number]} abortAt [epoch ms, null when the game is pending, not open or has no abort_at]
 */
function abortAt(gameData) {
	if (!gameData.abort_at || !gameOpen(gameData) || gamePending(gameData)) { return null; }
	return Number(gameData.abort_at.N);
}

/**
 * @description When the side to move's clock runs out in a timed game
 * @param  {[object]} gameData [game item with white_ms, black_ms & turn_started_at]
 * @return {[number]} flagAt [epoch ms, null when the game isn't going or its clock hasn't started]
 */
function flagAt(gameData) {
	if (!gameData.turn_started_at || !gameOpen(gameData) || gamePending(gameData)) { return null; }
	const left = turnColor(gameData) == "w" ? gameData.white_ms : gameData.black_ms;
	return left ? Number(gameData.turn_started_at.N) + Number(left.N) : null;
}

/**
 * @description The clocks after a move in a timed game: the mover pays the turn's time less its lag (capped at LAG_CAP_MS & at what's left
 * of its lag budget, never above what the turn started with) & gets the increment. The first move starts the clock & costs nothing.
 * The budget (white_lag_ms / black_lag_ms, LAG_BUDGET_MS when the row has none) pays for the lag given & refills LAG_REFILL_MS a move
 * @param  {[object]} gameData [game item before the move, so turnColor is the mover]
 * @param  {[number]} now [epoch ms of the move]
 * @param  {[number]} lagMs [the mover's measured round trip]
 * @return {[object]} clock [null for an untimed game, { flagged: true, lag } when the mover ran out, else { white_ms, black_ms, turn_started_at,
 * lag } (lag: the ms given back, 0 on the first move) &, past the first move, the mover's budget left (white_lag_ms or black_lag_ms)]
 */
function clockAfterMove(gameData, now, lagMs = 0) {
	if (!gameData.white_ms) { return null; }
	let clock = { white_ms: Number(gameData.white_ms.N), black_ms: Number(gameData.black_ms.N), turn_started_at: now };
	if (!gameData.turn_started_at) { return { ...clock, lag: 0 }; }
	const side = turnColor(gameData) == "w" ? "white" : "black";
	const key = `${side}_ms`;
	const budgetKey = `${side}_lag_ms`;
	const budget = gameData[budgetKey] ? Number(gameData[budgetKey].N) : LAG_BUDGET_MS; // A GAME STARTED BEFORE THE BUDGET HAS NONE SAVED
	const lag = Number.isFinite(lagMs) ? Math.round(Math.min(Math.max(lagMs, 0), LAG_CAP_MS, budget)) : 0; // A MISSING OR GARBLED ROUND TRIP WOULD SAVE A NaN CLOCK THAT NEVER FLAGS
	const left = clock[key] - (now - Number(gameData.turn_started_at.N)) + lag;
	if (left <= 0) { return { flagged: true, lag }; }
	clock[key] = Math.min(left, clock[key]) + (startParams(gameData).time_control?.increment || 0) * 1000;
	clock[budgetKey] = Math.min(budget - lag + LAG_REFILL_MS, LAG_BUDGET_MS);
	clock.lag = lag;
	return clock;
}

/**
 * @description Whether a value can be a theme id: lowercase letters, digits & dashes, 1 - 24 long
 * @param  {[any]} value [a theme setting]
 * @return {[boolean]} ok
 */
function isThemeName(value) {
	return typeof value == "string" && THEME_NAME.test(value);
}

/**
 * @description When a game's deadline warning is due: its lead before move_deadline. Only an open friend chess game with a time limit has one
 * @param  {[object]} gameData [game item]
 * @return {[number]} warnAt [epoch seconds, null when there's nothing to warn about]
 */
function deadlineWarnAt(gameData) {
	if (!gameData?.move_deadline?.N || isAiGame(gameData) || gameData.mode?.S == "cards" || gamePending(gameData) || !gameOpen(gameData)) { return null; }
	const lead = DEADLINE_WARN_LEAD[startParams(gameData).days_per_move];
	return lead ? Number(gameData.move_deadline.N) - lead : null;
}

/**
 * @description Who wins when the player to move runs out of time: the other side, or nobody when that side can't checkmate
 * (only a king, or a king & one bishop or knight, the usual rule for insufficient material on time)
 * @param  {[object]} gameData [game item with its board]
 * @return {[string]} winner ["w", "b" or "draw"]
 */
function timeoutWinner(gameData) {
	const winner = otherColor(turnColor(gameData));
	const pieces = gameData.game_board.S.split(" ")[0].replace(/[^a-zA-Z]/g, "").split("").filter((piece) => (piece == piece.toUpperCase()) == (winner == "w") && piece.toLowerCase() != "k");
	const canMate = pieces.length > 1 || (pieces.length == 1 && !["n", "b"].includes(pieces[0].toLowerCase()));
	return canMate ? winner : "draw";
}


/* ---------------------------------------------------------------- */
// Start Settings
/* ---------------------------------------------------------------- */
/**
 * @description The time control preset a value names
 * @param  {[object]} value [{ initial, increment } in seconds]
 * @return {[object]} timeControl [a copy of the matching TIME_CONTROLS entry, null for anything else]
 */
function readTimeControl(value) {
	if (!value || typeof value != "object" || Object.keys(value).length != 2) { return null; }
	const preset = TIME_CONTROLS.find((control) => control.initial === value.initial && control.increment === value.increment);
	return preset ? { ...preset } : null;
}

/**
 * @description A new game's start settings: the color the player picked, a set position & friend games' takeback setting & time limit. Restart & Rematch reuse them
 * @param  {[string]} color ["w", "b", "random" or "alternate", anything else is random]
 * @param  {[string]} fen [the checked set position (checkStartFen), false for the standard position]
 * @param  {[number]} takebacks [0 turns friend game takebacks off, anything else leaves the limit (MAX_TAKEBACKS)]
 * @param  {[number]} daysPerMove [1, 3 or 7 days to make each move, anything else is no limit]
 * @param  {[number]} spectators [0 turns watching a friend game off (#104), anything else leaves it on]
 * @param  {[object]} timeControl [one of TIME_CONTROLS for a timed game (#85), which turns takebacks & days per move off; anything else is untimed]
 * @return {[object]} params [{ color, fen (only for a set position), takebacks (only when off: 0), days_per_move (only with a limit),
 * spectators (only when off: 0), time_control (only when timed) }]
 */
function newStartParams(color, fen, takebacks, daysPerMove, spectators, timeControl) {
	let params = { color: isColor(color) ? color : "random" };
	const control = readTimeControl(timeControl);
	if (fen) { params.fen = fen; }
	if (takebacks === 0 || control) { params.takebacks = 0; }
	if (DAYS_PER_MOVE.includes(daysPerMove) && !control) { params.days_per_move = daysPerMove; }
	if (spectators === 0) { params.spectators = 0; }
	if (control) { params.time_control = control; }
	return params;
}

/**
 * @description A game's saved start settings, games from before start_params are random from the standard position
 * @param  {[object]} gameData [game item]
 * @return {[object]} params [{ color, fen, takebacks, days_per_move, spectators, time_control }]
 */
function startParams(gameData) {
	let params = {};
	try { params = JSON.parse(gameData.start_params?.S || "{}") || {}; } catch { } // JSON null would make every read of params throw
	return newStartParams(params.color, params.fen || false, params.takebacks, params.days_per_move, params.spectators, params.time_control);
}

/**
 * @description True for a game signed in players who aren't in it may watch (#104): a friend chess game that was accepted & whose inviter
 * left spectators on, while it's going and for WATCH_AFTER_END after it ends (a finished game with no ended_at never). Never an AI game,
 * a Chess Cards game or an invite
 * @param  {[object]} gameData [game item]
 * @param  {[number]} now [epoch milliseconds]
 * @return {[boolean]} watchable
 */
function watchable(gameData, now = Date.now()) {
	if (isAiGame(gameData) || gameData.mode?.S == "cards" || gamePending(gameData) || startParams(gameData).spectators === 0) { return false; }
	return gameOpen(gameData) || (!!gameData.ended_at?.N && now / 1000 - Number(gameData.ended_at.N) <= WATCH_AFTER_END);
}

/**
 * @description True for a game whose two players can chat (#107): a friend chess game that was accepted, while it's going & after it ends
 * ("good game"). Never an AI game, a Chess Cards game or an invite
 * @param  {[object]} gameData [game item]
 * @return {[boolean]} allowed
 */
function chatAllowed(gameData) {
	return !!gameData && !isAiGame(gameData) && gameData.mode?.S != "cards" && !gamePending(gameData);
}

/**
 * @description How many takebacks a friend game has left, between both players
 * @param  {[object]} gameData [game item, takeback_count is how many were accepted]
 * @return {[number]} left [0 when the invite turned them off]
 */
function takebacksLeft(gameData) {
	if (startParams(gameData).takebacks === 0) { return 0; }
	return Math.max(0, MAX_TAKEBACKS - Number(gameData.takeback_count?.N || 0));
}

/**
 * @description Who plays white & black. The host's pick decides, random flips a coin, alternate is the opposite of the host's last game (their first game flips a coin)
 * @param  {[object]} params [start settings, color is the host's pick]
 * @param  {[string]} hostId [the player whose pick it is: the AI game's player, or the inviter]
 * @param  {[string]} otherId ["CHESS_AI", or the invited player]
 * @param  {[string]} lastColor [alternate: the host's side in their last game, "w" or "b", left out = no last game]
 * @return {[object]} sides [{ white, black }]
 */
function pickSides(params, hostId, otherId, lastColor) {
	let hostColor = params.color;
	if (hostColor == "alternate") { hostColor = lastColor == "w" ? "b" : lastColor == "b" ? "w" : "random"; }
	if (hostColor == "random") { hostColor = Math.random() < 0.5 ? "w" : "b"; }
	return hostColor == "w" ? { white: hostId, black: otherId } : { white: otherId, black: hostId };
}

/* ---------------------------------------------------------------- */
// Body Values
/* ---------------------------------------------------------------- */
/**
 * @description True for a color a player can pick
 * @param  {[string]} value ["w", "b", "random" or "alternate"]
 * @return {[boolean]} ok
 */
function isColor(value) {
	return value == "w" || value == "b" || value == "random" || value == "alternate";
}

/**
 * @description An AI level from a body
 * @param  {[number]} value [600 - 3200 in steps of 100 (or 1 - 8 from before), left out = DEFAULT_LEVEL]
 * @return {[number]} level [null when it isn't a level]
 */
function readAiLevel(value) {
	if (value === undefined || value === null) { return DEFAULT_LEVEL; }
	return AI_LEVELS.includes(value) ? value : null;
}

/**
 * @description True for a game id or player id a body may name: letters, numbers, _ & -, and never the AI's player id or the open seat
 * @param  {[string]} value
 * @return {[boolean]} ok
 */
function isId(value) {
	return typeof value == "string" && ID.test(value) && value != AI_PLAYER_ID && value != OPEN_SEAT;
}

/**
 * @description A new game id, made here & never taken from a body: 16 random bytes in base64url (22 characters, passes isId).
 * Unlike an ObjectId (a timestamp, a per-process value & a counter) it can't be guessed from another game's id (#304)
 * @return {[string]} gameId
 */
function newGameId() {
	return crypto.randomBytes(16).toString("base64url");
}

module.exports = {
	playerInGame, playerColor, otherColor, opponentId, aiColor, inviterId, playerName, isAiGame, isGuest, hasUserRow, isColor, isId, newGameId, OPEN_SEAT, AI_PLAYER_ID, DELETED_PLAYER_ID, DELETED_NAME, AI_LEVELS, DEFAULT_LEVEL, readAiLevel,
	gameOpen, gamePending, openSeat, turnColor, pickSides, timeoutWinner, watchable, WATCH_AFTER_END,
	moveDeadline, overdue, flagAt, abortAt, ABORT_MS, clockAfterMove, LAG_CAP_MS, LAG_BUDGET_MS, LAG_REFILL_MS, deadlineWarnAt, DEADLINE_WARN_LEAD,
	newStartParams, startParams, takebacksLeft, DAYS_PER_MOVE, TIME_CONTROLS, readTimeControl,
	chatAllowed, CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, QUICK_MESSAGES, REPORT_REASONS,
	NOTIFY_EVENTS, NOTIFY_FIELDS, PUSH_MAX_SUBSCRIPTIONS, LANGUAGES, isThemeName,
};
