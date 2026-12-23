/*
 *  index.js  --  data service
 *	Database
 *  The database: every DynamoDB read and write the data service's routes make, split by concern into the db.*.js files beside this one.
 *  Callers outside db/ import from here only
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const dbClient = require("./db.client.js");
const dbGames = require("./db.games.js");
const dbInvites = require("./db.invites.js");
const dbOffers = require("./db.offers.js");
const dbUsers = require("./db.users.js");
const dbSessions = require("./db.sessions.js");
const dbPrune = require("./db.prune.js");
const dbFriends = require("./db.friends.js");
const dbRecords = require("./db.records.js");
const dbProfiles = require("./db.profiles.js");
const dbWatch = require("./db.watch.js");
const dbChat = require("./db.chat.js");
const dbReports = require("./db.reports.js");
const dbNotify = require("./db.notify.js");
const dbReview = require("./db.review.js");
const dbExplorer = require("./db.explorer.js");
const dbPuzzles = require("./db.puzzles.js");
const dbErase = require("./db.erase.js");

module.exports = {
	// Health
	checkTables: dbClient.checkTables,

	// Games
	initializeGame: dbGames.initializeGame,
	retrieveGame: dbGames.retrieveGame,
	closeOverdueGame: dbGames.closeOverdueGame,
	updateGame: dbGames.updateGame,
	saveOpening: dbGames.saveOpening,
	saveCardsState: dbGames.saveCardsState,
	closeGame: dbGames.closeGame,
	finishClosedGame: dbGames.finishClosedGame,
	rateGame: dbGames.rateGame,

	// Invites and challenge links, and moving a game between the players' lists (db.users.js)
	acceptInvite: dbInvites.acceptInvite,
	takeOpenSeat: dbInvites.takeOpenSeat,
	deleteInvite: dbInvites.deleteInvite,
	movePlayersGame: dbUsers.movePlayersGame,

	// Draw offers, takebacks and rematches
	offerDraw: dbOffers.offerDraw,
	endDrawOffer: dbOffers.endDrawOffer,
	requestTakeback: dbOffers.requestTakeback,
	endTakeback: dbOffers.endTakeback,
	requestRematch: dbOffers.requestRematch,
	acceptRematch: dbOffers.acceptRematch,
	cancelRematch: dbOffers.cancelRematch,

	// Users
	initializeUser: dbUsers.initializeUser,
	retrieveUser: dbUsers.retrieveUser,
	retrieveRatings: dbUsers.retrieveRatings,
	updateUser: dbUsers.updateUser,
	updateUserSettings: dbUsers.updateUserSettings,
	saveLastColor: dbUsers.saveLastColor,
	claimUsername: dbUsers.claimUsername,
	deleteUser: dbUsers.deleteUser,

	// Sessions
	startSession: dbSessions.startSession,
	endSession: dbSessions.endSession,

	// Reviews
	saveReviewOnce: dbReview.saveReviewOnce,
	loadReview: dbReview.loadReview,

	// Opening explorer cache
	loadExplorer: dbExplorer.loadExplorer,
	saveExplorer: dbExplorer.saveExplorer,

	// A player's game lists, read for Home
	pruneOpenGames: dbPrune.pruneOpenGames,
	pruneClosedGames: dbPrune.pruneClosedGames,
	pruneInvites: dbPrune.pruneInvites,

	// Usernames and friends
	findUsername: dbFriends.findUsername,
	searchUsernames: dbFriends.searchUsernames,
	changeFriends: dbFriends.changeFriends,
	blockedEither: dbFriends.blockedEither,
	retrieveFriends: dbFriends.retrieveFriends,
	findBlocked: dbFriends.findBlocked,
	leaveFriends: dbFriends.leaveFriends,

	// Records, profiles and the leaderboard
	addToRecords: dbRecords.addToRecords,
	retrieveProfile: dbProfiles.retrieveProfile,
	retrieveLeaderboard: dbProfiles.retrieveLeaderboard,

	// Spectating
	retrieveLiveGames: dbWatch.retrieveLiveGames,
	watchGameIds: dbWatch.watchGameIds,

	// Chat & reports
	readChat: dbChat.readChat,
	chatModes: dbChat.chatModes,
	appendChat: dbChat.appendChat,
	removeChat: dbChat.removeChat,
	saveReport: dbReports.saveReport,
	listReports: dbReports.listReports,

	// Notifications
	retrieveNotifyTarget: dbNotify.retrieveNotifyTarget,
	savePushSub: dbNotify.savePushSub,
	removePushSubs: dbNotify.removePushSubs,
	hasPushSub: dbNotify.hasPushSub,
	unsubscribeEmail: dbNotify.unsubscribeEmail,
	claimDueWarnings: dbNotify.claimDueWarnings,

	// Delete my account: erasing a player from every table before their row goes
	erasePlayer: dbErase.erasePlayer,
	leaveBlockedLists: dbErase.leaveBlockedLists,
	eraseGamesOf: dbErase.eraseGamesOf,
	deleteReportsOf: dbErase.deleteReportsOf,

	// Puzzles
	randomPuzzle: dbPuzzles.randomPuzzle,
	retrievePuzzle: dbPuzzles.retrievePuzzle
};
