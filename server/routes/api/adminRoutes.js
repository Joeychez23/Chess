/*
 *  adminRoutes.js  --  chess server
 *	Admin Routes
 *	The chat reports for the ids in ADMIN_PLAYER_IDS (controllers/adminController.js)
 *
 */

const router = require('express').Router()
const { requireAuth } = require('../../middleware/auth.js')
const { getReports } = require('../../controllers/adminController.js')


router.route('/reports').get(requireAuth, getReports);    // /api/admin/reports -> THE NEWEST 100 CHAT REPORTS, NAMES ONLY. 403 FOR ANYONE NOT IN ADMIN_PLAYER_IDS


module.exports = router
