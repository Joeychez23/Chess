// Owns takeback & draw offers (their flags, buttons, prompts & socket events) and showGameOver, which clears those flags
const { game, chessInst } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { getGame, takeback, declineTakeback, offerDraw, declineDraw } = require("../validate/index.js"); // REQUESTS TO THE CHESS SERVER (/api/chess)
const { clearTouch } = require("../input/index.js"); // REMOTE-ONLY MODE: SELECTS A MENU BUTTON, LETS GO OF A TOUCH
const { handleRemoteMenuEnter } = require("../input/keys.js"); // REMOTE-ONLY MODE: SELECTS A MENU BUTTON
const { revertUnfinishedMove } = require("../moves/index.js"); // LOADS THE GAME, A FRIEND'S MOVE FROM THE SOCKET, RESETS THE BOARD, TAKES BACK A MOVE THAT ISN'T FINISHED
const { showStatus, clearStatus, MESSAGE_TIME } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE
const { syncAnalysis } = require("../analysis/index.js"); // THE HINT, WHAT A GAME FROM THE SERVER MEANS FOR THE HINT & THE EVALUATION BAR
const { disarmConfirm } = require("../../pages/utils/confirm.js"); // FORFEIT & LOGOUT NEED A SECOND PRESS
const { stopFill } = require("../../pages/utils/menuItem.js"); // THE MENU ITEMS' STATES, LIKE THE OTHER PAGES
const { offerFrom } = require("../monitor/data.js"); // PURE, NO DOM
const { endMomentFor } = require("../bots/index.js"); // WHAT THE AI'S BOT SAYS WHEN THE GAME ENDS (#76)
const { sayLine } = require("../bots/say.js"); // & SAYS IT BESIDE THE BOARD
const { clearPremove } = require("../premove/index.js"); // THROWS THE QUEUED PREMOVE AWAY
const { giveAiTurn, cancelAiTurn } = require("../ai/turn.js"); // THE AI'S TURN, STOPPED WHILE THE TAKEBACK IS ASKED FOR
const { syncClocks, stopClocks } = require("../clock/index.js"); // THE CHESS CLOCKS OF A GAME WITH A TIME CONTROL
const { t, tn, tm } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE, tm: A SERVER MESSAGE
const { moveCount } = require("../movelist/index.js"); // THE GAME'S MOVES SO FAR, FOR THE REVIEW LINK
const { reviewable } = require("../review/reviewable.js"); // WHICH GAMES THE REVIEW TAKES
const { createOffer } = require("./createOffer.js"); // A DRAW OFFER'S OR A TAKEBACK REQUEST'S STATE, ITEM, PROMPT & DECLINE
import { optRestartBtn, optResumeBtn, optTakebackBtn, optDrawBtn, optReplayBtn, optReviewBtn, resultAnnouncement, resultDisplay, resultReason } from "./shared.js"; // THE MENU'S ELEMENTS
import { moveInFlight, syncDeadline, openMenu } from "./index.js";
import { loadNewBoard, monitorHoldsMenu, placeEndGroup, showResult, holdBoard, releaseBoard } from "./endGame.js";

const drawPrompt = document.getElementById("drawPrompt"); // ACCEPT & DECLINE, WHILE THE OPPONENT'S OFFER STANDS
const takebackPrompt = document.getElementById("takebackPrompt"); // ACCEPT & DECLINE, WHILE THE OPPONENT'S TAKEBACK REQUEST STANDS
/**
 * @description The draw offer as the 3D monitor's terminal reads it
 * @return {[string|null]} ["sent" | "incoming" | null]
 */
export function drawOffer() {
	return offerFrom(drawItem.sent, drawItem.incoming);
}

/**
 * @description The takeback request as the 3D monitor's terminal reads it
 * @return {[string|null]} ["sent" | "incoming" | null]
 */
export function takebackOffer() {
	return offerFrom(takebackItem.sent, takebackItem.incoming);
}

let drawOpponent = t("Your opponent"); // THE NAME THE MESSAGES USE
const drawItem = createOffer({ // THE DRAW OFFER
	button: optDrawBtn, prompt: drawPrompt, slot: "draw", field: "draw_offer", asked: "offered",
	label: (offer) => (offer.loading ? t("Offering") : offer.incoming ? t("Accept Draw") : offer.sent ? t("Draw Offered") : t("Offer Draw")), // ACCEPT: THE SAME PRESS ACCEPTS, REMOTE-ONLY MODE CAN ONLY REACH THE MENU
	incomingText: () => t("{name} offers a draw", { name: drawOpponent }),
	declinedText: () => t("{name} declined the draw.", { name: drawOpponent }),
	decline: declineDraw, declineLog: "Draw decline failed: no answer from the server",
	declineFailedText: () => t("The draw couldn't be declined. Try again."),
});
const takebackItem = createOffer({ // FRIEND GAMES' TAKEBACK REQUEST, AN AI GAME'S TAKEBACK ONLY LOADS
	button: optTakebackBtn, prompt: takebackPrompt, slot: "takeback", field: "takeback_request", asked: "requested",
	label: function (offer) {
		if (offer.loading) { return game.ai || offer.incoming ? t("Taking Back") : t("Asking"); }
		if (offer.incoming) { return t("Accept Takeback"); } // THE SAME PRESS ACCEPTS, REMOTE-ONLY MODE CAN ONLY REACH THE MENU
		if (offer.sent) { return t("Takeback Asked"); }
		return takebacksLeft === null ? t("Takeback") : tn("Takeback ({count} left)", "Takeback ({count} left)", takebacksLeft);
	},
	incomingText: () => t("{name} asks for a takeback", { name: drawOpponent }),
	declinedText: () => t("{name} declined the takeback.", { name: drawOpponent }),
	decline: declineTakeback, declineLog: "Takeback decline failed: no answer from the server",
	declineFailedText: () => t("The takeback couldn't be declined. Try again."),
});
let takebacksLeft = null; // FRIEND GAMES' TAKEBACKS LEFT, AI GAMES HAVE NO LIMIT: null
const TAKEBACK_RETRY_TIME = 500; // LOADS THE EARLIER BOARD AGAIN AFTER THIS WHEN IT WASN'T READY (ms)
const TAKEBACK_RETRIES = 6;

/* ---------------------------------------------------------------- */
// Takeback Button (Menu)
/* ---------------------------------------------------------------- */
/**
 * @description AI games: takes back the player's last move & the AI's reply, the server works out how many. Friend games: asks the opponent (askTakeback), or
 * accepts their request. Refused while a move is in flight (asked for or sliding in). The old board stays on screen until the answer, then the pieces slide to the
 * earlier position. Between the player's move & asking for the AI's there's no request yet, so its timer is stopped & started again if this fails
 */
export async function handleTakeback(e) {
	e.preventDefault();
	e.stopPropagation();
	if (game.boardReset || game.gameOver) { return; }
	if (!game.ai && !takebackItem.incoming) { return await askTakeback(); }
	if (game.aiTurn || moveInFlight()) { return showStatus("action", game.ai ? t("Wait for the AI's move to finish.") : t("Wait for the move to finish."), MESSAGE_TIME); }
	cancelAiTurn();
	const fromPieces = holdBoard(); // THE PIECES SLIDE BACK FROM WHERE THEY ARE NOW
	takebackItem.loading = true;
	takebackItem.render();
	const response = await takeback(game.GAME_URL, game.GAME_ID);
	takebackItem.loading = false;
	if (response?.status == 409 && !game.ai) { // THE REQUEST ENDED, A MOVE LANDED FIRST
		takebackItem.incoming = false;
		clearStatus("takeback");
	}
	takebackItem.render();
	if (response?.status != 200 || !response.game_board) { // THE GAME GOES ON AS IT WAS (THE MENU STAYS OPEN)
		releaseBoard();
		// THE TIMER STOPPED ABOVE WOULD HAVE ASKED FOR THE AI'S MOVE (refresh IS ALREADY ON: releaseBoard). NOT forfeit's CHECK: A CARD GAME & A GAME THAT'S OVER AREN'T LEFT OUT HERE, KEPT AS IT WAS
		if (game.ai && chessInst.turn() != game.playerColor) { giveAiTurn(); }
		console.log(response?.message || "Takeback failed: no answer from the server");
		showStatus("action", response?.status == 409 ? tm(response.message) : t("The takeback didn't go through. Try again."), MESSAGE_TIME);
		return;
	}
	await loadNewBoard(fromPieces, response);
}

/**
 * @description Friend games: asks the opponent for a takeback, the menu stays open. Their answer comes over the socket. The server refuses a second request at the same move
 */
async function askTakeback() {
	if (takebackItem.loading || takebackItem.sent) { return; }
	if (moveInFlight()) { return showStatus("action", t("Wait for the move to finish."), MESSAGE_TIME); }
	takebackItem.loading = true;
	takebackItem.render();
	const response = await takeback(game.GAME_URL, game.GAME_ID);
	takebackItem.loading = false;
	if (response?.game_board) { return await loadTakeback(response); } // THE OPPONENT'S REQUEST LANDED FIRST, THIS PRESS ACCEPTED IT
	if (response?.requested) {
		takebackItem.sent = true;
		takebackItem.render();
		showStatus("takeback", t("Takeback asked of {name}.", { name: response.opponent_name || drawOpponent }), MESSAGE_TIME);
		return;
	}
	takebackItem.render();
	console.log(response?.message || "Takeback request failed: no answer from the server");
	showStatus("action", response?.status == 409 ? tm(response.message) : t("The takeback request didn't go through. Try again."), MESSAGE_TIME);
}

/**
 * @description Decline: the game goes on & the opponent is told. When it fails the request stands, a move turns it down too
 */
export function handleDeclineTakeback(e) {
	return takebackItem.decline(e);
}

/**
 * @description Brings the takeback request up to date with a game from the server (createOffer.js sync), with the takebacks left
 * @param  {[object]} response [game from the server]
 */
function syncTakeback(response) {
	syncDeadline(response);
	syncClocks(response);
	takebacksLeft = response.ai ? null : response.takebacks_left ?? null;
	optTakebackBtn.parentElement.hidden = response.state != "OPEN" || takebacksLeft === 0;
	takebackItem.sync(response);
}

/**
 * @description The socket's "takeback", another tab of this player's counts too
 * @param  {[object]} event [{ state: "requested" | "declined" | "accepted", mine: this player did it, board: the earlier position when accepted }]
 */
export function handleTakebackEvent({ state, mine, board }) {
	if (state == "accepted") { return loadTakeback(undefined, board); }
	takebackItem.event(state, mine);
}

/**
 * @description Friend games: an accepted takeback, the pieces slide to the earlier position. Waits for a move in flight (the server refused it or it's being put back).
 * A read right after the save can return the old board, so it reads again until it has the one the socket said
 * @param  {[object]} read [the game when it's already been read, left out = reads it]
 * @param  {[string]} board [the earlier position from the socket, already on it = this tab accepted]
 * @param  {[number]} tries [reads so far]
 */
export async function loadTakeback(read, board, tries = 0) {
	const again = function () { setTimeout(function () { loadTakeback(undefined, board, tries + 1); }, TAKEBACK_RETRY_TIME); };
	if (game.gameOver || game.boardReset) { return; }
	if (board && board == game.response?.game_board) { return; }
	if (moveInFlight()) { setTimeout(function () { loadTakeback(undefined, board, tries); }, TAKEBACK_RETRY_TIME); return; }
	const response = read || await getGame(game.GAME_URL, game.GAME_ID, game.PLAYER_ID);
	if (game.gameOver || game.boardReset) { return; }
	if (moveInFlight()) { setTimeout(function () { loadTakeback(undefined, board, tries); }, TAKEBACK_RETRY_TIME); return; }
	if (response?.status != 200 || !response.game_board) {
		if (tries < TAKEBACK_RETRIES) { return again(); }
		console.log(response?.message || "Takeback failed to load: no answer from the server");
		return showStatus("server", t("The game couldn't be loaded. Reload the page to try again."));
	}
	if (board && response.game_board != board && tries < TAKEBACK_RETRIES) { return again(); } // NOT THERE YET, AFTER THE LAST TRY A NEW MOVE MOVED IT ON
	clearTouch();
	revertUnfinishedMove();
	const fromPieces = holdBoard(); // THE PIECES SLIDE BACK FROM WHERE THEY ARE NOW
	await loadNewBoard(fromPieces, response);
}

/* ---------------------------------------------------------------- */
// Draw Offers (Menu)
/* ---------------------------------------------------------------- */
/**
 * @description Brings the draw offer & the takeback request up to date with a game from the server. A new board means a move was made, which ends any offer & gives both players theirs back.
 * On the same board this only adds what it finds, a read can be from before the offer the socket just told about
 * @param  {[object]} response [game from the server]
 */
export function syncDrawOffer(response) {
	if (!response?.game_board) { return; }
	optDrawBtn.parentElement.hidden = response.state != "OPEN";
	syncTakeback(response);
	syncAnalysis(response);
	if (response.opponent_name) { drawOpponent = response.opponent_name; }
	drawItem.sync(response);
}

/**
 * @description The socket's "draw-offer", another tab of this player's counts too
 * @param  {[object]} event [{ state: "offered" | "declined", mine: this player did it }]
 */
export function handleDrawEvent({ state, mine }) {
	drawItem.event(state, mine);
}

/**
 * @description Offer Draw, or Accept while the opponent's offer stands (the server tells them apart). The menu stays open
 */
export async function handleOfferDraw(e) {
	e.preventDefault();
	e.stopPropagation();
	if (drawItem.loading || game.gameOver || (drawItem.sent && !drawItem.incoming)) { return; }
	drawItem.loading = true;
	drawItem.render();
	const response = await offerDraw(game.GAME_URL, game.GAME_ID);
	drawItem.loading = false;
	if (response?.state == "CLOSED") { return showGameOver(response); }
	if (response?.offered || response?.declined) {
		drawItem.sent = true;
		drawItem.render();
		const name = response.opponent_name || drawOpponent;
		showStatus("draw", response.declined ? t("The AI declined the draw.") : t("Draw offered to {name}.", { name }), MESSAGE_TIME);
		return;
	}
	drawItem.render();
	console.log(response?.message || "Draw offer failed: no answer from the server");
	showStatus("action", response?.status == 409 ? tm(response.message) : t("The draw offer didn't go through. Try again."), MESSAGE_TIME);
}

/**
 * @description Decline: the game goes on & the opponent is told. When it fails the offer stands, a move turns it down too
 */
export function handleDeclineDraw(e) {
	return drawItem.decline(e);
}

/**
 * @description Whether the game-over menu offers Replay: the replay page is for signed in players & doesn't know the cards
 * @return {[boolean]}
 */
function replayOffered() {
	return game.SIGNED_IN && !game.readOnly && !game.cardGame;
}

/**
 * @description The game-over menu's Review item: shown with Replay, for a game the review takes (not aborted, 1 to 400 moves). The moves
 * are the move list's, so a move that lands after the game ended is counted on the next call
 */
function showReviewItem() {
	optReviewBtn.parentElement.hidden = !replayOffered() || !reviewable({ reason: game.result?.reason, plies: moveCount() });
}

/**
 * @description Locks the board & opens the menu with the server's result (not while the player is at the 3D room's monitor, it shows the result). AI games offer Restart, friend games offer Rematch.
 * A repeat call only re-checks the Review item
 * @param  {[object]} result [{ winner: "w" | "b" | "draw", reason }]
 * @param  {[boolean]} onLoad [true: the game was already over when it loaded, the bot doesn't speak about it again]
 */
export function showGameOver(result, onLoad) {
	if (game.gameOver) { showReviewItem(); return; } // ALREADY SHOWN. A FRIEND'S LAST MOVE THAT LANDS AFTER THE SOCKET'S GAME OVER COUNTS FOR THE REVIEW LINK
	game.gameOver = true;
	clearPremove(); // NEVER PLAYED INTO A FINISHED GAME
	game.result = result; // THE 3D ROOM'S MONITOR SHOWS IT (gameplay/renderer)
	if (game.ai && !onLoad) { sayLine(endMomentFor(result, game.playerColor == "w" ? "b" : "w")); } // THE BOT WON OR LOST, A DRAW SAYS NOTHING
	syncDeadline(null);
	stopClocks(); // THE FINAL TIMES STAY ON SCREEN
	disarmConfirm(); // THE GAME THE QUESTION WAS ABOUT ENDED, BEFORE THE BUTTON BECOMES REMATCH
	stopFill(optRestartBtn); // A FORFEIT WAS WAITING ON THE SERVER, IT'S ANSWERED OR THE GAME ENDED ANOTHER WAY
	const zoomed = monitorHoldsMenu(); // THE PLAYER IS AT THE 3D ROOM'S MONITOR: IT SHOWS THE RESULT, THE MENU STAYS SHUT UNTIL THEY OPEN IT
	if (!zoomed) { openMenu(); }
	else { // WHAT OPENING THE MENU DOES (onOpen): A HELD PIECE OR OPEN PROMOTION PICKER GOES BACK NOW, NOT AT THE NEXT OPEN (IT WOULD UNLOCK THE BOARD)
		clearTouch();
		revertUnfinishedMove();
	}
	game.opposingMove = true; // NO MORE MOVES (AFTER openMenu, GOING BACK UNLOCKS THE BOARD)
	optResumeBtn.parentElement.hidden = true;
	placeEndGroup(true);
	optDrawBtn.parentElement.hidden = true;
	optTakebackBtn.parentElement.hidden = true;
	syncAnalysis({ ...game.response, state: "CLOSED" }); // A FORFEIT COMES OVER THE SOCKET WITHOUT A GAME
	drawItem.reset();
	takebackItem.reset();
	showResult(result);
	optRestartBtn.textContent = game.ai ? t("Restart") : t("Rematch");
	optReplayBtn.href = `/replay/${encodeURIComponent(game.GAME_ID)}`; // STEP THROUGH THE GAME THAT JUST ENDED (#78)
	optReplayBtn.parentElement.hidden = !replayOffered();
	optReviewBtn.href = `${optReplayBtn.href}?review=1`; // THE REPLAY, WITH ITS REVIEW STARTED (#91)
	showReviewItem();
	if (!zoomed) {
		handleRemoteMenuEnter(optRestartBtn); // REMOTE-ONLY MODE: SELECT RESTART / REMATCH
		if (!game.REMOTE_ONLY_CONDITIONAL) { optRestartBtn.focus(); } // KEYBOARD: THE NEXT THING TO PRESS
	}
	resultAnnouncement.textContent = `${resultDisplay.innerText} ${resultReason.innerText}`.trim(); // AFTER THE FOCUS MOVES, A SCREEN READER READS THE BUTTON THEN THIS
}
