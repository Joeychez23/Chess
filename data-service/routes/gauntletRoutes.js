/*
 *  gauntletRoutes.js  --  data service
 *	Gauntlet Routes
 *	/gauntlets/*: a signed in player's open gauntlet and their result cards (controllers/gauntletController.js)
 *
 */

const router = require('express').Router()
const { requireSignedIn } = require('../middleware/player.js')
const { onlyFields } = require('../middleware/fields.js')
const { postStart, getOpen, postBox, postNext, postForfeit, getCards, postCard, postUnfeature } = require('../controllers/gauntletController.js')

router.use(requireSignedIn);
router.route('/').get(onlyFields([]), getCards);                                                  // GET /gauntlets              -> THEIR CARDS, NEWEST FIRST, & THE FEATURED ONE'S ID
router.route('/open').get(onlyFields([]), getOpen)                                                // GET /gauntlets/open         -> THE OPEN GAUNTLET & ITS CURRENT PUZZLE
	.post(onlyFields(["min", "max", "theme", "length"]), postStart);                              // POST /gauntlets/open        -> STARTS ONE, RESERVING ALL ITS PUZZLES
router.route('/open/box').post(onlyFields(["index", "result"]), postBox);                         // POST /gauntlets/open/box    -> THE CURRENT BOX'S RESULT, ONCE
router.route('/open/next').post(onlyFields([]), postNext);                                        // POST /gauntlets/open/next   -> THE NEXT PUZZLE, OR THE CARD AFTER THE LAST BOX
router.route('/open/forfeit').post(onlyFields([]), postForfeit);                                  // POST /gauntlets/open/forfeit -> THE CARD, THE REST FORFEITED
router.route('/unfeature').post(onlyFields([]), postUnfeature);                                   // POST /gauntlets/unfeature   -> NO FEATURED CARD
for (const action of ["save", "unsave", "feature"]) { router.route(`/:id/${action}`).post(onlyFields([]), postCard(action)); } // POST /gauntlets/:id/<action> -> THE CARD & THE FEATURED ID
module.exports = router
