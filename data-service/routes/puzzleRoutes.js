/*
 *  puzzleRoutes.js  --  data service
 *	Puzzle Routes
 *	/puzzles/*: a random puzzle of a range and a puzzle by id (the chess server only) (controllers/puzzleController.js)
 *
 */

const router = require('express').Router()
const { onlyFields } = require('../middleware/fields.js')
const { noPlayer } = require('../middleware/player.js')
const { getNextPuzzle, getPuzzle } = require('../controllers/puzzleController.js')

router.route('/next').post(onlyFields(["theme", "min", "max"]), getNextPuzzle);                     // POST /puzzles/next      -> A RANDOM PUZZLE OF THE RANGE, NOTHING SAVED
router.route('/:puzzleId').get(onlyFields([]), noPlayer, getPuzzle);                                      // GET /puzzles/:id        -> THE PUZZLE, NO PLAYER (403)
module.exports = router
