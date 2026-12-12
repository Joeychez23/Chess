// The opponent's move: fetching it, retrying, and landing its slide
const { game, chessInst, validateState } = require("../state/index.js"); // THE GAME'S SHARED STATE, THE BOARD THAT'S DRAWN, THE SCRATCH BOARD
const { getGame } = require("../validate/index.js"); // REQUESTS TO THE CHESS SERVER (/api/chess)
const { lastMoveBy } = require("../utils/index.js"); // A SIDE'S LAST MOVE
const { showGameOver, syncDrawOffer, loadTakeback } = require("../menu/offers.js"); // THE GAME OVER SCREEN (CHECKMATE, DRAW OR FORFEIT), THE DRAW OFFER'S BUTTONS
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { showStatus, clearStatus, MESSAGE_TIME } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE
const { noAnswer } = require("../status/answer.js"); // NO USABLE ANSWER: THE NETWORK OR A 5xx
const { addMove, showOpening } = require("../movelist/index.js"); // THE MOVE LIST PANEL & THE OPENING UNDER IT
const { firePremove } = require("../premove/index.js"); // PLAYS THE QUEUED PREMOVE, OR DROPS IT IF THE NEW POSITION DOESN'T ALLOW IT
const { dropPremovePicker } = require("../premove/clicks.js"); // CLOSES A PREMOVE'S OPEN PROMOTION PICKER WHEN THEIR MOVE STARTS TO SLIDE IN
const { trackMove } = require("./facing.js"); // KEEPS THE KNIGHT & PIECE LISTS IN STEP WITH A MOVE UNTIL THE SERVER'S COME BACK
import { startSlide, playMoveSound, refreshData } from "./board.js"; // NOT ./index.js: IT IMPORTS THIS FILE
import { moveInFlight } from "../menu/index.js"; // A MOVE BEING SLID OR SAVED (menu/index.js REQUIRES THIS FILE, THE BINDING IS READ AT CALL TIME)

const OPPONENT_RETRY_TIME = 5000; // ASKS FOR A FRIEND'S MOVE AGAIN AFTER THIS WHEN THE SERVER DIDN'T ANSWER (ms)
let opponentRetry = null; // THE TIMER FOR THAT

/**
 * @description Finds the opponent's last move for its highlight when a game loads (a new game has none, so Restart & Rematch clear it).
 * prev_move can't say: it's the player's when they moved last. moves only has SAN, so they're played on the scratch board
 */
export function setLastOpponentMove() {
	try {
		const startFen = game.response.start_params?.fen;
		if (startFen) { validateState.load(startFen); } else { validateState.reset(); }
		game.lastOpponentMove = lastMoveBy(validateState, game.response.moves || [], game.response.opponent_color);
	} catch (err) { console.log(err); game.lastOpponentMove = null; } // ONLY THE HIGHLIGHT IS MISSING, THE GAME STILL OPENS
}

/**
 * @description Checks if opponent made a new move [No AI]. The socket calls this when the friend moved: it gets the game,
 * works out their move from prev_move (a pawn that became another piece was a promotion) & starts its slide.
 * The move is finished by updateOpponentStateSlide() when the slide lands
 */
export async function checkOpponentMove() { // PROMOTIONS OF OPPOSING PLAYER THROWS INVALID MOVE
	try {
		const asked = game.revert = game.response; // THE GAME THIS READ IS CHECKED AGAINST
		const updatedResponse = await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID); // GET THE GAME
		if (updatedResponse?.status != 200) { return opponentMoveFailed(updatedResponse); }
		// A MOVE WENT OUT OR LANDED WHILE THIS READ WAS ON ITS WAY: THE PLAYER'S OWN MOVE WOULD READ AS THE OPPONENT'S. THAT MOVE'S ANSWER BRINGS THE BOARD (moveFailed CHECKS AGAIN)
		if (moveInFlight() || game.response !== asked) { return; }
		clearStatus("server");
		if (updatedResponse.takebacks_left < game.revert.takebacks_left) { return await loadTakeback(updatedResponse); } // A RECONNECT MISSED AN ACCEPTED TAKEBACK. ONLY GOES DOWN ON ONE, AN OLD READ HAS A HIGHER COUNT
		syncDrawOffer(updatedResponse); // THEIR MOVE ENDS ANY OFFER, A RECONNECT CATCHES UP ON ONE
		if (updatedResponse.game_board != game.revert.game_board && !game.opposingMove) { return await loadTakeback(updatedResponse); } // THE PLAYER'S OWN MOVE WAS SAVED BUT ITS ANSWER WAS LOST (moveFailed): LOAD THE SAVED GAME (#640)
		if (updatedResponse.game_board != game.revert.game_board && game.opposingMove) { // THE BOARD CHANGED ON THE OPPONENT'S TURN
			validateState.load(updatedResponse.game_board);
			const serverPiece = validateState.get(updatedResponse.prev_move[1]) // PIECE RETURNED FROM THE SERVER GAME BOARD

			validateState.load(game.revert.game_board);
			const clientPiece = validateState.get(updatedResponse.prev_move[0]); // PIECE RETURNED FROM LOCAL/CLIENT GAME BOARD

			if ((serverPiece.color == clientPiece.color) && (serverPiece.type != 'p' && clientPiece.type == 'p')) { // PROMOTION
				game.moveObj = { from: updatedResponse.prev_move[0], to: updatedResponse.prev_move[1], promotion: serverPiece.type }
			} else {
				game.moveObj = { from: updatedResponse.prev_move[0], to: updatedResponse.prev_move[1] }
			}

			validateState.move(game.moveObj); // CHECK IT ON THE SCRATCH BOARD (THROWS IF IT'S NOT LEGAL)
			dropPremovePicker(game); // A PREMOVE'S OPEN PICKER CLOSES SO THE SLIDE DRAWS & LANDS (DECISION 4)
			startSlide(game.moveObj.from, game.moveObj.to);
		} else if (updatedResponse.state == "CLOSED" && updatedResponse.game_board == game.revert.game_board && !game.gameOver) {
			showGameOver(updatedResponse); // ENDED WITHOUT A MOVE (OUT OF TIME, A FORFEIT, A DRAW) & THE SOCKET'S "game-over" NEVER CAME (IT WAS DOWN)
		}
	} catch (err) { console.log(err); }
}

/**
 * @description A friend's move couldn't be fetched, the board stays locked on their turn. No answer: says so & asks again
 * until there's one (checkOpponentMove clears the message). Any other answer won't change by asking again
 * @param  {[object]} response [from validate/index.js]
 */
function opponentMoveFailed(response) {
	console.log(response?.message || "Opponent move failed: no answer from the server");
	if (!noAnswer(response)) { return showStatus("server", t("Your opponent's move couldn't be loaded. Reload the page to try again.")); }
	showStatus("server", t("The server isn't answering. Trying again…"));
	clearTimeout(opponentRetry);
	opponentRetry = setTimeout(checkOpponentMove, OPPONENT_RETRY_TIME);
}

/* ---------------------------------------------------------------- */
// On Opponent Slide Complete
/* ---------------------------------------------------------------- */
/**
 * @description Updates board data on slide completion for opposing player (AI or friend). Plays the move sound, moves the
 * piece on the local board, knight list & piece list, then loads the saved game (the AI's came with its move, a friend game is fetched)
 * & gives the turn back to the player, then plays a queued premove
 * !NOTE: KEEP THE AWAIT ON THE AI LINE, WITHOUT IT refreshData() RESETS THE TILES WHILE THE FRAME IS STILL DRAWING
 * & A TAKEN PIECE CAN BE LEFT ON THE BOARD
 * @param  {[number]} index [tile that slid]
 */
export async function updateOpponentStateSlide(index) {
	try {
		if (game.premovePromotion) { game.premovePromotion = null; game.currPromotion = false; } // A PREMOVE'S OPEN PICKER CLOSES, NOTHING IS QUEUED (DECISION 4)
		playMoveSound();
		game.tiles[index].xSlideTo = 0;
		game.tiles[index].ySlideTo = 0;
		const playedMove = chessInst.move(game.moveObj); // LOCAL BOARD
		game.annotations = []; // ANY MOVE CLEARS THE MARKS & ARROWS

		trackMove(game.response, game.opponentColor, game.moveObj, chessInst); // KEEP THE LOCAL KNIGHT & PIECE LISTS IN STEP

		game.revert = game.response;
		let savedGame;
		if (game.ai) { savedGame = await new Promise((resolve) => setTimeout(() => resolve(game.moveObj.response))); } // ALREADY SAVED BY THE SERVER (NO PUT), WAITS A TICK LIKE A PUT WOULD SO THE FRAME FINISHES DRAWING BEFORE refreshData() RESETS THE TILES
		else { savedGame = await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID); }
		if (savedGame?.status != 200) { // BACK TO THE PREVIOUS BOARD, STILL THEIR TURN
			game.opposingMove = true;
			opponentMoveFailed(savedGame);
			return refreshData(game.revert);
		}
		chessInst.load(savedGame.game_board); // UPDATE BOARD
		game.response = savedGame;
		syncDrawOffer(savedGame);
		game.lastOpponentMove = [game.moveObj.from, game.moveObj.to];
		addMove(playedMove.san);
		showOpening(game.response.opening);
		clearStatus("server");
		game.currSlide = false;
		game.opposingMove = false;
		refreshData(game.response);
		if (game.response.state == "CLOSED") { showGameOver(game.response); } // CHECKMATE OR DRAW
		setTimeout(firePremove); // A TICK LATER: THE LANDING IS MID-FRAME (SEE THE AWAIT ABOVE). A GAME THAT ENDED HAS NONE (showGameOver)
	} catch (err) {
		game.currSlide = false;
		console.log(err);
		showStatus("move", t("Something went wrong. The board was reset."), MESSAGE_TIME);
		return refreshData(game.response);
	}
}
