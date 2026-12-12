/*
 *  explorerRoutes.js  --  data service
 *	Explorer Routes
 *	/explorer/*: the opening explorer's cache of Lichess answers, for the chess server only (signed, no player)
 *
 */

const router = require('express').Router()
const { onlyFields } = require('../middleware/fields.js')
const { noPlayer } = require('../middleware/player.js')
const { getExplorer, putExplorer } = require('../controllers/explorerController.js')

// GET /explorer/:key -> the cached answer for explorer-<sha256 of db & FEN>, 404 "Not cached" when there is none or it expired.
// PUT: saves { data } for 30 days
router.route('/:key').get(onlyFields([]), noPlayer, getExplorer).put(onlyFields(["data"]), noPlayer, putExplorer);
module.exports = router
