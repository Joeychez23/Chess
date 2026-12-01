/*
 *  notifyRoutes.js  --  chess server
 *	Notify Routes (#84)
 *  The push key, this device's push subscription & an email's unsubscribe link (controllers/notifyController.js)
 *
 */

const router = require('express').Router()
const { requireAuth } = require('../../middleware/auth.js')
const { limitPush, limitPushCheck, limitUnsubscribe } = require('../../middleware/rateLimit.js')
const { getPushKey, savePushSubscription, removePushSubscription, checkPushSubscription, unsubscribe } = require('../../controllers/notifyController.js')


router.route('/key').get(requireAuth, getPushKey);    // /api/notify/key -> { key }: THE VAPID PUBLIC KEY, null WHILE PUSH IS OFF

router.route('/push').post(requireAuth, limitPush, savePushSubscription);    // /api/notify/push { endpoint, keys } -> SAVES THIS DEVICE'S SUBSCRIPTION. 400 "Unknown push service" OFF THE ALLOW-LIST. 429 WHEN A LIMIT IS HIT

router.route('/push/remove').post(requireAuth, limitPush, removePushSubscription);    // /api/notify/push/remove { endpoint } -> REMOVES IT. 429 WHEN A LIMIT IS HIT

router.route('/push/check').post(requireAuth, limitPushCheck, checkPushSubscription);    // /api/notify/push/check { endpoint } -> { saved }: WHETHER THIS DEVICE IS SAVED. 429 WHEN A LIMIT IS HIT

router.route('/unsubscribe').post(limitUnsubscribe, unsubscribe);    // /api/notify/unsubscribe { t } OR ?t= -> THE THREE EMAIL SWITCHES OFF, SIGNED OUT & NO ORIGIN CHECK (middleware/csrf.js). 400 FOR A BAD TOKEN. 429 WHEN A LIMIT IS HIT


module.exports = router
