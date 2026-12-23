/*
 *  index.js  --  data service
 *	Game Routes
 *  Each route is one action a player takes on a game. It loads the stored game, checks the player in the request can take that
 *  action on it now, then saves through db/. Nothing in a body is saved as sent: a move is played on the stored board.
 *  The one exception is an opening's name, the data set is on the chess server. It's checked for its shape & can't change anything else
 *
 *  game.play.js     reading a game, moves, openings, ratings, a card game's saves
 *  game.offers.js   takebacks, forfeits, draws & rematches
 *  game.new.js      new games vs the AI (signed in, guest, Chess Cards)
 *  game.invites.js  invites & challenge links
 *  game.match.js    matchmaking: a matched pair's online game (the chess server only)
 *  game.watch.js    spectating: a friend game for a player who isn't in it, the live list
 *  game.chat.js     chat, reports & blocking the other player
 *  game.shared.js   steps more than one of them takes
 *
 */

const gamePlay = require("./game.play.js");
const gameOffers = require("./game.offers.js");
const gameNew = require("./game.new.js");
const gameInvites = require("./game.invites.js");
const gameMatch = require("./game.match.js");
const gameReview = require("./game.review.js");
const gameShared = require("./game.shared.js");
const gameWatch = require("./game.watch.js");
const gameChat = require("./game.chat.js");


module.exports = {
	getGame: gamePlay.getGame,
	moveGame: gamePlay.moveGame,
	flagGame: gamePlay.flagGame,
	newCardsGame: gameNew.newCardsGame,
	saveCardsGame: gamePlay.saveCardsGame,
	aiMoveGame: gamePlay.aiMoveGame,
	takebackGame: gameOffers.takebackGame,
	declineTakebackGame: gameOffers.declineTakebackGame,
	openingGame: gamePlay.openingGame,
	forfeitGame: gameOffers.forfeitGame,
	drawGame: gameOffers.drawGame,
	declineDrawGame: gameOffers.declineDrawGame,
	aiDrawGame: gameOffers.aiDrawGame,
	getRatings: gamePlay.getRatings,
	newAiGame: gameNew.newAiGame,
	newGuestGame: gameNew.newGuestGame,
	inviteGame: gameInvites.inviteGame,
	challengeGame: gameInvites.challengeGame,
	getChallenge: gameInvites.getChallenge,
	joinGame: gameInvites.joinGame,
	acceptGame: gameInvites.acceptGame,
	declineGame: gameInvites.declineGame,
	matchGame: gameMatch.matchGame,
	saveReviewGame: gameReview.saveReviewGame,
	loadReviewGame: gameReview.loadReviewGame,
	rematchGame: gameOffers.rematchGame,
	cancelRematchGame: gameOffers.cancelRematchGame,
	currentGame: gameShared.currentGame,
	watchGame: gameWatch.watchGame,
	liveGames: gameWatch.liveGames,
	getChat: gameChat.getChat,
	postChat: gameChat.postChat,
	reportGame: gameChat.reportGame,
	blockOpponent: gameChat.blockOpponent,
};
