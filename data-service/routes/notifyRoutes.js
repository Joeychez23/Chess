/*
 *  notifyRoutes.js  --  data service
 *	Notify Routes
 *	Notifications (#84), mounted before the game & user routes so /users/me/push & /games/due/claim are matched here (controllers/notifyController.js).
 *	/users/:playerId/* & /games/due/claim are the chess server's own calls (signed, no player); /users/me/push* are the signed in requester's
 *
 */

const router = require('express').Router()
const { requireSignedIn, noPlayer } = require('../middleware/player.js')
const { onlyFields } = require('../middleware/fields.js')
const { checkPlayerId, getTarget, savePush, removePush, checkPush, removeGonePush, unsubscribe, claimDue } = require('../controllers/notifyController.js')
// THE REQUESTER'S OWN DEVICES. BEFORE /users/:playerId SO "me" IS NEVER READ AS A PLAYER ID
router.route('/users/me/push').post(requireSignedIn, onlyFields(["endpoint", "keys"]), savePush);                        // POST /users/me/push        -> SAVES THIS DEVICE'S SUBSCRIPTION
router.route('/users/me/push/remove').post(requireSignedIn, onlyFields(["endpoint"]), removePush);                     // POST /users/me/push/remove -> REMOVES IT, 200 EITHER WAY
router.route('/users/me/push/check').post(requireSignedIn, onlyFields(["endpoint"]), checkPush);                       // POST /users/me/push/check  -> { saved }: WHETHER IT'S ON THE ROW
// THE CHESS SERVER'S OWN CALLS ABOUT A PLAYER (A REQUEST CARRYING A PLAYER IS REFUSED)
router.route('/users/:playerId/notify').get(noPlayer, checkPlayerId, onlyFields([]), getTarget);                                 // GET /users/:id/notify?from=&game= -> SWITCHES, DEVICES, BLOCKED, TURN
router.route('/users/:playerId/push/remove').post(noPlayer, checkPlayerId, onlyFields(["endpoints"]), removeGonePush);           // POST /users/:id/push/remove -> REMOVES GONE DEVICES
router.route('/users/:playerId/notify/unsubscribe').post(noPlayer, checkPlayerId, onlyFields([]), unsubscribe);                  // POST /users/:id/notify/unsubscribe -> THE THREE EMAIL SWITCHES OFF
router.route('/games/due/claim').post(onlyFields(["now"]), noPlayer, claimDue);                                                // POST /games/due/claim      -> THE DUE DEADLINE WARNINGS, EACH ONCE
module.exports = router
