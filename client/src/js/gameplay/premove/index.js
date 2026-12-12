/*
 *  index.js  --  chess frontend
 *	Premoves (#82)
 *	The game's queued premove: premove/queue.js on this page's state. The input queues it (gameplay/input), the opponent's landing
 *	plays it (moves/opponent.js) & a new board, the end of the game or a refused move throw it away
 *
 */

const { game, chessInst } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE BOARD THAT'S DRAWN
const { createPremove } = require("./queue.js");

const { startSlide } = require("../moves/board.js"); // STARTS THE QUEUED MOVE'S SLIDE

const { canPremoveNow, queuePremove, clearPremove, firePremove } = createPremove({ game, chessInst, startSlide });


// Named one by one: a file that imports these by name (import { clearPremove }) only finds names it can read here
module.exports = { canPremoveNow, queuePremove, clearPremove, firePremove };
