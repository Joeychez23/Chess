/*
 *  chessRoutes.js  --  chess server
 *	Chess Routes
 *	New games, moves, the AI's moves, hints and evaluations, takebacks, draw offers, invites, rematches and ratings
 *	(controllers/chess/), and the Chess Cards routes (cardsRoutes.js)
 *
 */

const router = require('express').Router();
const { requireAuth, optionalAuth } = require('../../middleware/auth.js');
const { limitNewGames, limitAiMoves, limitBotMoves, limitAnalysis, limitReview, limitExplorer, limitPuzzles, limitReports, limitFriends } = require('../../middleware/rateLimit.js');
const {
	getGame,
	getPgn,
	newGame,
	moveGame,
	restartGame,
	aiMoveGame,
	botMove,
	analysisGame,
	reviewGame,
	getExplorer,
	getNextPuzzle,
	movePuzzle,
	startGauntlet,
	getGauntlet,
	moveGauntlet,
	nextGauntlet,
	showGauntlet,
	forfeitGauntlet,
	listGauntlets,
	changeGauntlet,
	unfeatureGauntlet,
	takebackGame,
	declineTakebackGame,
	getLevels,
	forfeitGame,
	drawGame,
	declineDrawGame,
	rematchGame,
	cancelRematchGame,
	inviteGame,
	challengeGame,
	getChallenge,
	joinGame,
	acceptGame,
	declineGame,
	getUserGames,
	getRatings,
	getWatchGame,
	getLiveGames,
	getChat,
	reportGame,
	blockOpponent,
} = require('../../controllers/chess/index.js');

// The player is whoever is signed in (req.user). Guests can only play their AI game (the one in their guest_game
// cookie).
// limitNewGames: the routes that make a game answer 429 when a session, an IP or the site makes too many. On /invite
// it runs before the lookup, so a name that isn't found counts too.

// /api/chess/game: a new AI game at a level and color, or a guest's new game (overwrites game_id). One open game at a
// time: 409, or replace_current forfeits it
router.route('/game').post(optionalAuth, limitNewGames, newGame);

// /api/chess/game/:gameId: the board and the player's color
router.route('/game/:gameId').get(optionalAuth, getGame);

// /api/chess/game/:gameId/watch: a friend game for anyone signed in, from white's side with names only (403 when it can't be
// watched: spectators off, an AI or card game, an invite)
router.route('/game/:gameId/watch').get(requireAuth, getWatchGame);

// /api/chess/game/:gameId/pgn: the game as a PGN file, the game menu's Download PGN
router.route('/game/:gameId/pgn').get(optionalAuth, getPgn);

// /api/chess/game/:gameId: validates and saves a move
router.route('/game/:gameId').put(optionalAuth, moveGame);

// /api/chess/game/:gameId/restart: AI games. Forfeits the game if it's still going, then starts a new one at the same
// level and color
router.route('/game/:gameId/restart').post(optionalAuth, limitNewGames, restartGame);

// /api/chess/game/:gameId/ai-move: AI games. The server picks and saves the AI's move at the game's level. One engine
// request at a time per game, 429 past the AI move limits
router.route('/game/:gameId/ai-move').post(optionalAuth, limitAiMoves, aiMoveGame);

// /api/chess/game/:gameId/analysis: AI and finished games. The engine's best move and evaluation of the saved board
// (the hint and the evaluation bar). Cached by FEN, one request at a time per game, 429 past the analysis limits
router.route('/game/:gameId/analysis').post(optionalAuth, limitAnalysis, analysisGame);

// /api/chess/game/:gameId/review: signed in players of a finished game. The saved review, or the game queued for the engine
// and its progress (202), the client asks again until it's done. 429 past the analysis limits
router.route('/game/:gameId/review').post(optionalAuth, limitReview, reviewGame);

// /api/chess/game/:gameId/takeback: AI games take back the player's last move and the AI's reply (409 while the AI's
// move is being picked). Friend games ask the opponent, or accept their request
router.route('/game/:gameId/takeback').post(optionalAuth, takebackGame);

// /api/chess/game/:gameId/forfeit: closes the game, the other side wins
router.route('/game/:gameId/forfeit').post(optionalAuth, forfeitGame);

// /api/chess/game/:gameId/takeback/decline: friend games. Turns down the opponent's takeback request
router.route('/game/:gameId/takeback/decline').post(requireAuth, declineTakebackGame);

// /api/chess/game/:gameId/draw: offers a draw (one per player per move) or accepts the opponent's. In AI games the
// engine answers, so it's under the AI move limits
router.route('/game/:gameId/draw').post(optionalAuth, limitAiMoves, drawGame);

// /api/chess/game/:gameId/draw/decline: friend games. Turns down the opponent's draw offer
router.route('/game/:gameId/draw/decline').post(requireAuth, declineDrawGame);

// /api/chess/game/:gameId/rematch: friend games. A new game (same color pick) when both players press within
// 1 minute, 409 if either is in another friend game
router.route('/game/:gameId/rematch').post(requireAuth, rematchGame);

// /api/chess/game/:gameId/rematch/cancel: friend games. Takes back the player's rematch request
router.route('/game/:gameId/rematch/cancel').post(requireAuth, cancelRematchGame);

// /api/chess/game/:gameId/accept: friend invites, pending -> open. One open game at a time: 409, or replace_current
// forfeits it
router.route('/game/:gameId/accept').post(requireAuth, acceptGame);

// /api/chess/game/:gameId/decline: friend invites. Declined by the invited player or cancelled by the inviter; the
// pending game is deleted
router.route('/game/:gameId/decline').post(requireAuth, declineGame);

// /api/chess/game/:gameId/ratings: both players' ratings for the game menu (friend games), and this game's rating
// change once it's over
router.route('/game/:gameId/ratings').get(requireAuth, getRatings);

// /api/chess/game/:gameId/chat: a friend game's messages and both players' chat settings, for its players (403 "Chat is off"
// while chat is switched off). Messages are sent over the socket ("chat")
router.route('/game/:gameId/chat').get(requireAuth, getChat);

// /api/chess/game/:gameId/report: reports the other player or one of their messages (block: true blocks them too). 429 past
// 5 reports in 10 minutes
router.route('/game/:gameId/report').post(requireAuth, limitReports, reportGame);

// /api/chess/game/:gameId/block: blocks the other player of a friend game, both Homes redraw
router.route('/game/:gameId/block').post(requireAuth, limitFriends, blockOpponent);

// /api/chess/live: the friend games being played that can be watched, newest move first, names only
router.route('/live').get(requireAuth, getLiveGames);

// /api/chess/explorer?fen=&db=: the moves played from a position in Lichess's opening explorer (db: lichess or masters) and
// the opening's name, signed out too. Cached by position; 503 while Lichess can't be asked, 429 past the explorer limits
router.route('/explorer').get(optionalAuth, limitExplorer, getExplorer);

// /api/chess/puzzle/next?theme=&range=1400-1600: a random puzzle in the range (unlimited), without its solution, signed out too
router.route('/puzzle/next').get(optionalAuth, limitPuzzles, getNextPuzzle);

// /api/chess/puzzle/:puzzleId/move: checks one move of an unlimited puzzle; nothing is saved and a wrong move doesn't tell the answer.
// The player's own open gauntlet puzzle is refused (409). 429 past the puzzle limits
router.route('/puzzle/:puzzleId/move').post(optionalAuth, limitPuzzles, movePuzzle);

// /api/chess/gauntlet: starts a gauntlet (POST, 409 while one is open) or answers the open one (GET, 404 when none); a box's
// solution and Lichess link only once the box is decided. The data service decides every box
router.route('/gauntlet').post(requireAuth, limitPuzzles, startGauntlet).get(requireAuth, limitPuzzles, getGauntlet);
router.route('/gauntlet/move').post(requireAuth, limitPuzzles, moveGauntlet);
router.route('/gauntlet/next').post(requireAuth, limitPuzzles, nextGauntlet);
router.route('/gauntlet/show').post(requireAuth, limitPuzzles, showGauntlet);
router.route('/gauntlet/forfeit').post(requireAuth, limitPuzzles, forfeitGauntlet);

// /api/chess/gauntlets: the player's cards from the last 21 days and their saved ones; save, unsave, feature (saves it too), unfeature
router.route('/gauntlets').get(requireAuth, limitPuzzles, listGauntlets);
router.route('/gauntlets/unfeature').post(requireAuth, limitPuzzles, unfeatureGauntlet);
router.route('/gauntlets/:id/save').post(requireAuth, limitPuzzles, changeGauntlet("save"));
router.route('/gauntlets/:id/unsave').post(requireAuth, limitPuzzles, changeGauntlet("unsave"));
router.route('/gauntlets/:id/feature').post(requireAuth, limitPuzzles, changeGauntlet("feature"));

// /api/chess/levels: the AI levels and their approximate Elo for Home's dropdown
router.route('/levels').get(getLevels);

// /api/chess/bot-move: the analysis board's bot. { fen, level } in, the move that level's bot plays out. No game: nothing is
// read or saved. 429 past the bot move limits
router.route('/bot-move').post(optionalAuth, limitBotMoves, botMove);

// /api/chess/invite: invites a friend by username, with your color (a pending game). One open game at a time: 409, or
// replace_current forfeits it
router.route('/invite').post(requireAuth, limitNewGames, inviteGame);

// /api/chess/challenge: a challenge link. A pending game with the other seat empty, your one sent invite. One open
// game at a time: 409, or replace_current forfeits it
router.route('/challenge').post(requireAuth, limitNewGames, challengeGame);

// /api/chess/game/:gameId/challenge: what the join screen shows
router.route('/game/:gameId/challenge').get(requireAuth, getChallenge);

// /api/chess/game/:gameId/join: takes a challenge link's empty seat; only one player wins it. One open game at a
// time: 409, or replace_current forfeits it
router.route('/game/:gameId/join').post(requireAuth, joinGame);

// /api/chess/cards/...: Chess Cards games against Card Guy (routes/api/cardsRoutes.js)
router.use('/cards', require('./cardsRoutes.js'));

// /api/chess/user/:userId: open games for Home (with their start settings), the open AI and friend games
// (ai_game_id, friend_game_id) and invites
router.route('/user/:userId').get(requireAuth, getUserGames);


module.exports = router;
