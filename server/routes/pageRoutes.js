/*
 *  pageRoutes.js  --  chess server
 *	Page Routes
 *	Picks the page for each URL & sends signed out players to sign in first (controllers/pageController.js)
 *
 */

const router = require('express').Router()
const { homePage, playPage, gamePage, replayPage, analysisPage, puzzlesPage, watchPage, livePage, friendsPage, experimentalPage, settingsPage, loginPage, signupPage, privacyPage, termsPage, licensesPage, unsubscribePage } = require('../controllers/pageController.js')
const { unsubscribe } = require('../controllers/notifyController.js')
const { limitUnsubscribe } = require('../middleware/rateLimit.js')
const { profilePage, leaderboardPage } = require('../controllers/profileController.js')
const { reportsPage } = require('../controllers/adminController.js')

// PAGES: THE SERVER PICKS THE .html FILE (client/dist) FOR THE URL, THE CLIENT MOVES BETWEEN THEM WITH window.location.href

router.route('/').get(homePage);                // /              -> SIGNED IN -> home.html (GAME LIST, PLAY THE AI, PLAY ONLINE, A LINE TO /friends WHEN SOMETHING WAITS), NO USERNAME YET -> /settings, GUEST -> guest.html (SIGN IN FOR NOW)

router.route('/play').get(playPage);            // /play          -> GUEST GAME (ITS ID STAYS IN localStorage), SIGNED IN -> HOME

router.route('/play/:gameId').get(gamePage);    // /play/:gameId  -> A SIGNED IN PLAYER'S GAME, A CHALLENGE LINK -> join.html, A PENDING INVITE -> /friends, SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/replay/:gameId').get(replayPage); // /replay/:gameId -> A SIGNED IN PLAYER'S FINISHED GAME, STEP BY STEP (play.html, READ-ONLY), STILL GOING -> /play/:gameId, AN INVITE -> /friends, SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/analysis').get(analysisPage);    // /analysis      -> ANYONE -> analysis.html (A FREE-MOVE BOARD, STOCKFISH RUNS IN THE BROWSER)

router.route('/analysis/:gameId').get(analysisPage); // /analysis/:gameId -> A SIGNED IN PLAYER'S FINISHED GAME ON THE ANALYSIS BOARD, STILL GOING -> /play/:gameId, AN INVITE -> /friends, SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/puzzles').get(puzzlesPage);     // /puzzles       -> ANYONE -> puzzles.html (GAUNTLETS NEED A SIGNED IN PLAYER)

router.route('/watch/:gameId').get(watchPage); // /watch/:gameId -> ANY SIGNED IN PLAYER WATCHES A FRIEND GAME (play.html, READ-ONLY), A PLAYER OF THE GAME -> /play/:gameId, SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/friends').get(friendsPage);      // /friends       -> SIGNED IN -> friends.html (FRIENDS, THEIR REQUESTS, GAME INVITES & THE CHALLENGE FORM), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/live').get(livePage);            // /live          -> SIGNED IN -> live.html (THE FRIEND GAMES BEING PLAYED), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/experimental').get(experimentalPage); // /experimental -> SIGNED IN -> experimental.html (CHESS CARDS & ANY MODE STILL BEING BUILT), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/settings').get(settingsPage);     // /settings      -> SIGNED IN -> settings.html (USERNAME, ACCOUNT, DEFAULT START SETTINGS, DELETE MY ACCOUNT), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/u/:username').get(profilePage);  // /u/:username   -> SIGNED IN -> profile.html (A PLAYER'S RATING, RECORD, RATING HISTORY & RECENT GAMES), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/leaderboard').get(leaderboardPage); // /leaderboard -> SIGNED IN -> leaderboard.html (THE TOP RATED PLAYERS), SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/reports').get(reportsPage);      // /reports       -> AN ADMIN (ADMIN_PLAYER_IDS) -> reports.html (CHAT REPORTS, READ-ONLY), ANYONE ELSE SIGNED IN -> HOME, SIGNED OUT -> /api/auth/resume, THEN BACK HERE

router.route('/login').get(loginPage);          // /login         -> SIGNED OUT -> login.html, SIGNED IN -> ?returnTo= OR HOME

router.route('/signup').get(signupPage);        // /signup        -> SIGNED OUT -> login.html (OPENS ON CREATE ACCOUNT), SIGNED IN -> ?returnTo= OR HOME

router.route('/privacy').get(privacyPage);      // /privacy       -> ANYONE -> privacy.html, SIGNED IN -> privacy-signed-in.html (THE FULL SITE BAR)

router.route('/terms').get(termsPage);          // /terms         -> ANYONE -> terms.html, SIGNED IN -> terms-signed-in.html

router.route('/licenses').get(licensesPage);    // /licenses      -> ANYONE -> licenses.html, SIGNED IN -> licenses-signed-in.html (STOCKFISH'S GPL v3, ITS SOURCE & THE LIBRARIES' LICENSES)

router.route('/unsubscribe').get(unsubscribePage); // /unsubscribe?t= -> ANYONE -> unsubscribe.html (AN EMAIL'S LINK, ONE BUTTON THAT POSTS /api/notify/unsubscribe)
router.route('/unsubscribe').post(limitUnsubscribe, unsubscribe); // A MAIL PROVIDER'S ONE-CLICK POST TO THE SAME LINK (List-Unsubscribe-Post), ?t= IS THE TOKEN


module.exports = router
