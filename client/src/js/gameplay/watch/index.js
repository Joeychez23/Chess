/*
 *  index.js  --  chess frontend
 *	Spectator Board (#104)
 *	Follows a friend game someone else is playing (/watch/:gameId) on the read-only board. The socket joins the game's room with "watch-game";
 *	every move, forfeit, takeback or reconnect fetches the game again & watch/rules.js decides: one new move slides in, anything else is set
 *	at once. A rematch goes to the new game's /watch page. The board slides & draws like the replay's (replay/index.js)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { game } = require("../state/index.js"); // THE GAME'S SHARED STATE
const { getWatchGame } = require("../validate/index.js"); // THE GAME FROM WHITE'S SIDE, NO PLAYER IDS (GET /api/chess/game/:gameId/watch)
const { showPosition, startSlide, onReadOnlySlide, playMoveSound, facingLists } = require("../moves/board.js"); // DRAWS A POSITION ON THE READ-ONLY BOARD, SLIDES A MOVE & ITS SOUND
const { setMoves, showOpening } = require("../movelist/index.js"); // THE MOVE LIST PANEL & THE OPENING UNDER IT
const { showStatus, showRetry, clearStatus, retrying } = require("../status/index.js"); // THE MESSAGE AREA ON THE PLAY PAGE & WHETHER A FAILED READ WAITS FOR ITS NEXT TRY
const { t } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE (i18n/es/game.json)
const { skipNextAnimation3D } = require("../renderer/index.js"); // A JUMP IS SET AT ONCE ON 3D TOO
const { socketHandlers, OFFLINE_POLL } = require("../menu/index.js"); // THE CONNECTION'S MESSAGES & THE WATCHER COUNT, AS A PLAYER SEES THEM, & HOW OFTEN THE GAME IS READ WITH THE SOCKET DOWN
const { showResult, resultDisplay, resultReason } = require("../menu/endGame.js"); // THE RESULT IN THE MENU'S TITLE & THE LINE UNDER IT
const { watchGame } = require("../../socket/index.js"); // JOINS THE GAME'S ROOM AS A SPECTATOR
const { syncClocks, setClockNames } = require("../clock/index.js"); // THE CHESS CLOCKS OF A GAME WITH A TIME CONTROL & THE NAMES BY THEM
const { watchStep, refetchOutcome, slideStarted, offerText, watchClockNames, SLIDE_LIMIT_MS } = require("./rules.js"); // SLIDE, JUMP OR NOTHING, WHETHER A FAILED FETCH TRIES AGAIN, WHETHER A SLIDE STARTED & A STANDING OFFER'S LINE

let shown = null; // WHAT THE BOARD SHOWS: { moves, board, state }
let sliding = null; // THE FETCHED GAME A SLIDE IS GOING TO, null WHILE NOTHING SLIDES
let busy = false; // A FETCH OR A SLIDE IS GOING: ANOTHER EVENT ONLY MARKS again, SO THE BOARD ENDS ON THE NEWEST GAME & NEVER A HALF-APPLIED ONE
let again = false;
let slideTimer = null; // SETS THE GAME AT ONCE IF A SLIDE NEVER LANDS
let offlinePoll = null; // READS THE GAME EVERY OFFLINE_POLL WHILE THE SOCKET IS DOWN (#567)

/* ---------------------------------------------------------------- */
// Start
/* ---------------------------------------------------------------- */
/**
 * @description Starts following the game once the read-only board has loaded it (pages/play/index.js): opens the spectator's socket. The
 * connection's messages & the watcher count are the players' own (menu socketHandlers), a player leaving isn't shown. A draw offer fetches
 * the game again for its line (showOffers)
 * @param  {[object]} response [the game, from renderCanvas()]
 */
export function startWatch(response) {
	shown = shownOf(response);
	syncClocks(response);
	setClockNames(watchClockNames(response)); // HIDDEN WITH THE CLOCKS IN AN UNTIMED GAME
	showOffers(response);
	if (response.state == "CLOSED") { showEnd(response); }
	onReadOnlySlide(land); // A MOVE'S SLIDE LANDED (gameplay/draw)
	const nothing = function () { };
	watchGame(game.GAME_ID, {
		move: function () { refresh(); },
		gameOver: function () { refresh(); },
		takeback: function () { refresh(); },
		rematch: function (newId) { window.location.replace("/watch/" + encodeURIComponent(newId)); },
		drawOffer: function () { refresh(); }, // OFFERED OR DECLINED
		opponentLeft: nothing,
		opponentBack: nothing,
		connectionLost: function () { socketHandlers.connectionLost(); setOffline(true); },
		reconnected: function () { socketHandlers.reconnected(); setOffline(false); }, // THE REJOIN FETCHES THE GAME ITSELF (rules.js catchesUpOnJoin)
		connectionFailed: function () { socketHandlers.connectionFailed(); setOffline(true); },
		watchers: socketHandlers.watchers,
	});
}

/**
 * @description What watchStep compares a fetched game with
 * @param  {[object]} response [game from the server]
 * @return {[object]} shown [{ moves, board, state }]
 */
function shownOf(response) {
	return { moves: response.moves || [], board: response.game_board, state: response.state };
}

/* ---------------------------------------------------------------- */
// Refresh
/* ---------------------------------------------------------------- */
/**
 * @description With the socket down nothing says a player moved, forfeited or ran out of time, so the game is read every OFFLINE_POLL instead,
 * like a player's board (menu/index.js setOffline). Not once the game is over, nor while a failed read waits for its own next try
 * @param  {[boolean]} lost [true while it's trying to reconnect, or won't without a reload]
 */
function setOffline(lost) {
	clearInterval(offlinePoll);
	offlinePoll = lost ? setInterval(() => { if (!game.gameOver && !retrying("server")) { refresh(); } }, OFFLINE_POLL) : null;
}

/**
 * @description Fetches the game again & brings the board to it: one new move slides, anything else is set at once. While a fetch or a slide
 * is going it only marks again, & runs once more when that's done. A fetch with no answer says so & tries again (showRetry); a
 * refusal (403, 404) says the game can't be watched & stops
 */
async function refresh() {
	if (busy) {
		again = true;
		return;
	}
	busy = true;
	again = false;
	const fetched = await getWatchGame(game.GAME_URL, game.GAME_ID);
	const outcome = refetchOutcome(fetched);
	if (outcome == "stop") { // THE SERVER SAID NO (403, 404): ASKING AGAIN WON'T CHANGE THAT, busy STAYS SET SO LATER EVENTS DON'T FETCH
		console.log(fetched.message || "The game can't be watched");
		return showStatus("server", t("This game can't be watched any more."));
	}
	if (outcome == "retry") {
		console.log(fetched?.message || "The game didn't load");
		busy = false;
		showRetry("server", t("The game couldn't be loaded. Trying again…"), refresh);
		return;
	}
	clearStatus("server");
	showOffers(fetched); // ON THE FETCH, NOT WHEN A SLIDE LANDS: THE MOVE ENDED THE OFFER
	const step = watchStep(shown, fetched);
	if (step.kind === "slide") { // SLIDES LIKE THE OPPONENT'S MOVE IN A GAME (KNIGHTS HOP), THE GAME IS SHOWN WHEN IT LANDS
		sliding = fetched;
		game.moveObj = { from: step.move.from, to: step.move.to, promotion: step.move.promotion };
		startSlide(step.move.from, step.move.to);
		if (!slideStarted(game.tiles, step.move.from)) { // NOTHING SLIDES, SO NOTHING WILL LAND: SET THE GAME AT ONCE
			sliding = null;
			skipNextAnimation3D();
			show(fetched);
			return done();
		}
		slideTimer = setTimeout(slideStuck, SLIDE_LIMIT_MS);
		return;
	}
	if (step.kind === "jump") {
		skipNextAnimation3D();
		show(fetched);
	}
	done();
}

/**
 * @description The slide landed: its sound (the menu's Sound setting), then the fetched game. It lands halfway through drawing a frame
 * (gameplay/draw), so the game is set a tick later, once that frame is done (like replay/index.js landStep)
 */
function land() {
	clearTimeout(slideTimer);
	if (!sliding) { return; }
	const to = sliding;
	playMoveSound();
	setTimeout(function () {
		sliding = null;
		show(to);
		done();
	});
}

/**
 * @description The slide didn't land in SLIDE_LIMIT_MS: the fetched game is set at once so the board doesn't lock. A late landing finds
 * sliding null & does nothing
 */
function slideStuck() {
	if (!sliding) { return; }
	const to = sliding;
	sliding = null;
	skipNextAnimation3D();
	show(to);
	done();
}

/**
 * @description A fetch or a slide is done: another event that came meanwhile fetches again
 */
function done() {
	busy = false;
	if (again) { refresh(); }
}

/* ---------------------------------------------------------------- */
// Show
/* ---------------------------------------------------------------- */
/**
 * @description Puts a fetched game on the board at once: its position, facing & last move, the move list, the opening & a result
 * @param  {[object]} fetched [game from the server]
 */
function show(fetched) {
	game.response = fetched; // showPosition KEEPS THE REST OF game.response: THE NEW MOVES, STATE & OPENING
	showPosition({
		fen: fetched.game_board,
		facing: facingLists(fetched),
		lastMove: fetched.prev_move?.length == 2 ? fetched.prev_move : null
	});
	setMoves(fetched.moves, fetched.start_params?.fen);
	showOpening(fetched.opening);
	shown = shownOf(fetched);
	syncClocks(fetched);
	setClockNames(watchClockNames(fetched)); // THE RATINGS CHANGE WHEN A RATED GAME ENDS
	if (fetched.state == "CLOSED") { showEnd(fetched); }
}

/**
 * @description A standing draw offer or takeback request in the message area, taken away when none stands (a move, a decline, the game over)
 * @param  {[object]} fetched [game from the server]
 */
function showOffers(fetched) {
	const text = offerText(fetched);
	if (text) { showStatus("offer", text); }
	else { clearStatus("offer"); }
}

/**
 * @description The game is over: the result in the menu's title & in the message area (the menu doesn't open by itself)
 * @param  {[object]} fetched [game from the server]
 */
function showEnd(fetched) {
	game.gameOver = true;
	game.result = { winner: fetched.winner, reason: fetched.reason }; // THE 3D ROOM'S MONITOR SHOWS IT
	showResult(game.result);
	showStatus("watch", `${resultDisplay.textContent} ${resultReason.hidden ? "" : resultReason.textContent}`.trim());
}
