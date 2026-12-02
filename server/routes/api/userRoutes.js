/*
 *  userRoutes.js  --  chess server
 *	User Routes
 *	The signed in player's account: their user, settings, username, friends & deleting their data (controllers/userController.js)
 *
 */

const router = require('express').Router()
const { requireAuth } = require('../../middleware/auth.js')
const { limitPlayerSearch, limitProfiles, limitFriends, limitAccountDeletes, limitStatusDisplay, limitSettings } = require('../../middleware/rateLimit.js')
const { getUser, saveSettings, checkStatusDisplay, saveStatusDisplay, saveChatSetting, saveNotifySettings, saveLanguage, saveTheme, saveUsername, searchPlayers, getFriends, friendAction, deleteUserData } = require('../../controllers/userController.js')
const { getProfile, getLeaderboard } = require('../../controllers/profileController.js')


router.route('/').get(requireAuth, getUser);    // /api/user -> SIGNED-IN USER & THEIR USERNAME (401 WHEN SIGNED OUT / EXPIRED)

router.route('/').delete(requireAuth, limitAccountDeletes, deleteUserData);    // /api/user -> DELETE MY ACCOUNT (SETTINGS PAGE): DELETES THE AUTH0 LOGIN, LEAVES EVERY GAME, THEN DELETES THE user_db ROW & FREES THE USERNAME. 429 WHEN A LIMIT IS HIT

router.route('/settings').put(requireAuth, limitSettings, saveSettings);    // /api/user/settings -> DEFAULT START SETTINGS (SETTINGS PAGE), HOME'S DROPDOWNS START ON THEM. 429 WHEN A LIMIT IS HIT

router.route('/settings/status-display').put(requireAuth, checkStatusDisplay, limitStatusDisplay, saveStatusDisplay);    // /api/user/settings/status-display -> STATUS DISPLAY (SETTINGS PAGE, A CARD GAME'S MENU): "effects" | "badges". 400 SPENDS NO TOKEN. 429 WHEN A LIMIT IS HIT (ONE EVERY 5 MINUTES)

router.route('/settings/chat').put(requireAuth, limitSettings, saveChatSetting);    // /api/user/settings/chat -> CHAT (SETTINGS PAGE): "on" | "quick" (QUICK MESSAGES ONLY) | "off". 400 FOR ANYTHING ELSE. 429 WHEN A LIMIT IS HIT

router.route('/settings/notify').put(requireAuth, limitSettings, saveNotifySettings);    // /api/user/settings/notify -> NOTIFICATIONS (SETTINGS PAGE): ANY OF THE SIX email_* / push_* SWITCHES, EACH A BOOLEAN. 400 FOR ANYTHING ELSE. 429 WHEN A LIMIT IS HIT

router.route('/settings/language').put(requireAuth, limitSettings, saveLanguage);    // /api/user/settings/language -> THE ACCOUNT'S LANGUAGE (HOME, SETTINGS PAGE): ONE OF LANGUAGES, WHAT EMAILS & PUSH ARE WRITTEN IN. 400 FOR ANYTHING ELSE. 429 WHEN A LIMIT IS HIT

router.route('/settings/theme').put(requireAuth, limitSettings, saveTheme);    // /api/user/settings/theme -> BOARD & PIECE THEME (SETTINGS PAGE): AN ID PASSING isThemeName, A NEW DEVICE STARTS ON IT. 400 FOR ANYTHING ELSE. 429 WHEN A LIMIT IS HIT

router.route('/username').put(requireAuth, saveUsername);    // /api/user/username -> USERNAME (SETTINGS PAGE), WHAT FRIENDS SEE. 409 WHEN SOMEONE HAS IT

router.route('/search').get(requireAuth, limitPlayerSearch, searchPlayers);    // /api/user/search?q= -> USERNAMES STARTING WITH IT (HOME), NAMES ONLY. 429 WHEN A LIMIT IS HIT

router.route('/profile/:username').get(requireAuth, limitProfiles, getProfile);    // /api/user/profile/:username -> A PLAYER'S PROFILE (/u/:username): RATING, RECORD, RECENT GAMES & RATING HISTORY, NAMES ONLY. 404 WHEN NOBODY HAS THE NAME. 429 WHEN A LIMIT IS HIT
router.route('/leaderboard').get(requireAuth, limitProfiles, getLeaderboard);    // /api/user/leaderboard -> THE 50 HIGHEST RATED PLAYERS WITH 10+ RATED GAMES (/leaderboard), NAMES ONLY. 429 WHEN A LIMIT IS HIT
router.route('/friends').get(requireAuth, getFriends);    // /api/user/friends -> FRIENDS (WHO'S ONLINE) & REQUESTS (HOME), NAMES ONLY

for (const action of ["request", "accept", "decline", "cancel", "remove", "block", "unblock"]) {    // /api/user/friends/<action> { username } -> SAVED ON BOTH ROWS & PUSHED TO BOTH PLAYERS. 429 WHEN A LIMIT IS HIT
	router.route(`/friends/${action}`).post(requireAuth, limitFriends, friendAction(action));
}


module.exports = router
