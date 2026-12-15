/*
 *  userRoutes.js  --  data service
 *	User Routes
 *	/users/me/*: the requester's own user row, /users/named/:username: who holds a username, /users/search: usernames by their start, /users/profile/:username & /users/leaderboard: what any signed in player may see of another (controllers/userController.js)
 *
 */

const router = require('express').Router()
const { requireSignedIn } = require('../middleware/player.js')
const { onlyFields } = require('../middleware/fields.js')
const { NOTIFY_FIELDS } = require('../utils/games.js')
const { getMe, saveSettings, saveUsername, findByUsername, searchByUsername, getProfile, getLeaderboard, getFriends, friendAction, deleteMe } = require('../controllers/userController.js')
// ONLY THE SIGNED IN REQUESTER'S OWN ROW (GUESTS HAVE NONE: 403), EACH ROUTE NAMES THE BODY FIELDS IT TAKES
router.route('/me').get(requireSignedIn, onlyFields([]), getMe);                                                        // GET /users/me           -> THEIR ROW (?consistent=true, ?games=true ADDS THEIR OPEN GAMES & INVITES)
router.route('/me/settings').post(requireSignedIn, onlyFields(["ai_level", "ai_color", "friend_color", "status_display", "chat", ...NOTIFY_FIELDS, "language", "theme"]), saveSettings); // POST /users/me/settings -> DEFAULT START SETTINGS, STATUS DISPLAY, CHAT, NOTIFY SWITCHES, LANGUAGE & THEME, MERGED
router.route('/me/username').post(requireSignedIn, onlyFields(["username"]), saveUsername);                             // POST /users/me/username -> THEIR USERNAME, 409 WHEN SOMEONE HAS IT
router.route('/me/friends').get(requireSignedIn, onlyFields([]), getFriends);                                           // GET /users/me/friends   -> THEIR FRIENDS & REQUESTS WITH CURRENT NAMES
for (const action of ["request", "accept", "decline", "cancel", "remove", "block", "unblock"]) {                                      // POST /users/me/friends/<action> -> SAVED ON BOTH PLAYERS' ROWS
	router.route(`/me/friends/${action}`).post(requireSignedIn, onlyFields(action === "unblock" ? ["username", "ref"] : ["username"]), friendAction(action));
}
router.route('/me/delete').post(requireSignedIn, onlyFields([]), deleteMe);                                             // POST /users/me/delete   -> DELETE MY DATA, ONCE THEY'VE LEFT EVERY GAME
router.route('/named/:username').get(requireSignedIn, onlyFields([]), findByUsername);                                   // GET /users/named/:name  -> WHO HOLDS IT, A FRIEND INVITE BY USERNAME
router.route('/search').get(requireSignedIn, onlyFields([]), searchByUsername);                                           // GET /users/search?prefix= -> USERNAMES STARTING WITH IT, NAMES ONLY
router.route('/profile/:username').get(requireSignedIn, onlyFields([]), getProfile);                                    // GET /users/profile/:name -> THEIR RATING, RECORD, NEWEST FINISHED GAMES & RATING HISTORY (404 WHEN NOBODY HOLDS IT)
router.route('/leaderboard').get(requireSignedIn, onlyFields([]), getLeaderboard);                                        // GET /users/leaderboard  -> THE 50 HIGHEST RATED PLAYERS WITH 10+ RATED GAMES, NAMES & RATINGS ONLY
module.exports = router
