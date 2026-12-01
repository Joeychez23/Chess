/*
 *  reportRoutes.js  --  data service
 *	Report Routes
 *	/reports: the newest chat reports, for admins only (controllers/reportController.js)
 *
 */

const router = require('express').Router()
const { requireSignedIn } = require('../middleware/player.js')
const { onlyFields } = require('../middleware/fields.js')
const { getReports } = require('../controllers/reportController.js')
router.route('/').get(requireSignedIn, onlyFields([]), getReports); // GET /reports -> THE NEWEST 100 REPORTS, NAMES ONLY (403 UNLESS THE REQUESTER IS IN ADMIN_PLAYER_IDS)
module.exports = router
