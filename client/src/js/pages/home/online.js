/*
 *  online.js  --  chess frontend
 *	Play Online (Home)
 *	Five clock buttons seek an opponent on Home's socket (socket/index.js startSeek). While it searches the buttons are hidden, a timer
 *	counts the wait & Cancel ends it. "matched" opens the new game, a search that ends otherwise says why in the note. With a friend
 *	game open the buttons are off: the server refuses a seek then (409)
 *
 */

const { t } = require("../../i18n/index.js");
const { startSeek, cancelSeek } = require("../../socket/index.js");
const { readTimeSelect } = require("./invites.js"); // The friend form's "180+2" -> { initial: 180, increment: 2 }

const SEARCH_TICK = 1000; // HOW OFTEN THE SEARCH TIMER REDRAWS (ms)
const timeButtons = document.querySelectorAll(".onlineTime");
const onlineSearching = document.getElementById("onlineSearching");
const onlineStatus = document.getElementById("onlineStatus");
const onlineCancel = document.getElementById("onlineCancel");
const onlineNote = document.getElementById("onlineNote");
let searchClock = null;

/* ---------------------------------------------------------------- */
// Start
/* ---------------------------------------------------------------- */
/**
 * @description Starts the clock buttons & Cancel (startHome calls it once)
 */
export function startOnline() {
	timeButtons.forEach((button) => button.addEventListener("click", () => search(button.dataset.time)));
	onlineCancel.addEventListener("click", function () {
		cancelSeek();
		stopSearching("");
	});
}

/**
 * @description Draws the box for the player's open friend game: while one is open the buttons are off & the note says why
 * @param  {[object]} friendGame [the open friend game or null (drawHome)]
 */
export function showOnlineBox(friendGame) {
	timeButtons.forEach((button) => { button.disabled = Boolean(friendGame); });
	if (!onlineSearching.hidden) { return; } // The search's own end says why (the server ends it "busy")
	if (friendGame) { onlineNote.innerText = seekNote(409); }
	else if (onlineNote.innerText == seekNote(409)) { onlineNote.innerText = ""; } // The game it was about is gone
}

/* ---------------------------------------------------------------- */
// Search
/* ---------------------------------------------------------------- */
/**
 * @description Seeks an opponent at one clock & shows the search until it ends
 * @param  {[string]} value [a button's data-time, "180+2"]
 */
function search(value) {
	const started = Date.now();
	const draw = () => { onlineStatus.innerText = searchText(Date.now() - started); };
	timeButtons.forEach((button) => { button.hidden = true; });
	onlineSearching.hidden = false;
	onlineNote.innerText = "";
	draw();
	searchClock = setInterval(draw, SEARCH_TICK);
	startSeek(readTimeSelect(value), {
		onAck(response) {
			if (response.status != 200) { stopSearching(seekNote(response.status)); }
			if (response.status == 409) { showOnlineBox(response); } // A friend game is open: the buttons stay off until it ends
		},
		onMatched(data) { location.href = "/play/" + encodeURIComponent(data.game_id); },
		onEnded(reason) { stopSearching(seekNote(reason)); },
	});
}

/**
 * @description Puts the buttons back & says why the search ended
 * @param  {[string]} note [seekNote(), "" for none]
 */
function stopSearching(note) {
	clearInterval(searchClock);
	onlineSearching.hidden = true;
	timeButtons.forEach((button) => { button.hidden = false; });
	onlineNote.innerText = note;
}

/**
 * @description The search line & its timer
 * @param  {[number]} elapsedMs [time since the search started]
 * @return {[string]} text ["Searching for an opponent… 0:07"]
 */
export function searchText(elapsedMs) {
	const seconds = Math.floor(elapsedMs / 1000);
	return t("Searching for an opponent… {time}", { time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` });
}

/**
 * @description Why a search ended
 * @param  {[string|number]} reason [409 (a friend game is open), seek-ended's "busy" | "replaced" | "error", or the ack's other status
 * (400 | 401 | 503, 0 = no answer in 5 s)]
 * @return {[string]} note
 */
export function seekNote(reason) {
	if (reason == 409) { return t("Finish your friend game first."); }
	if (reason == "busy") { return t("You're already in a game."); }
	if (reason == "replaced") { return t("Searching in another tab."); }
	return t("Couldn't find a game. Try again.");
}
