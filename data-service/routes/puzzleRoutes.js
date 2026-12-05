/*
 *  puzzleRoutes.js  --  data service
 *	Puzzle Routes
 *	/puzzles/*: the next puzzle, a puzzle by id (the chess server only) and a result on the player's puzzle rating (controllers/puzzleController.js)
 *
 */

const router = require('express').Router()
const { requireSignedIn } = require('../middleware/player.js')
const { onlyFields } = require('../middleware/fields.js')
const { getNextPuzzle, getPuzzle, postPuzzleResult } = require('../controllers/puzzleController.js')

router.route('/next').post(onlyFields(["theme"]), getNextPuzzle);                                   // POST /puzzles/next      -> A SIGNED IN PLAYER'S OPEN PUZZLE OR ONE NEAR THEIR RATING, NOBODY'S NEAR 1500
router.route('/:puzzleId').get(onlyFields([]), getPuzzle);                                          // GET /puzzles/:id        -> THE PUZZLE, NO PLAYER (403)
router.route('/:puzzleId/result').post(requireSignedIn, onlyFields(["solved"]), postPuzzleResult); // POST /puzzles/:id/result -> ITS RATING CHANGE, ONCE, WHILE IT'S THEIR OPEN PUZZLE
module.exports = router
