/*
 *  online.js  --  chess frontend
 *	Play Online (Home)
 *	Five clock buttons seek an opponent on Home's socket (socket/index.js startSeek). While it searches the buttons are hidden, a timer
 *	counts the wait & Cancel ends it. "matched" opens the new game, a search that ends otherwise says why in the note. With a friend
 *	game open the first press says it'll be forfeited & the second searches (the server forfeits it before queueing, as Home's Start)
 *
 */

const { t } = require("../../i18n/index.js");
const { startSeek, cancelSeek } = require("../../socket/index.js");
const { readTimeSelect } = require("../utils/timeSelect.js"); // The friend form's "180+2" -> { initial: 180, increment: 2 }

const SEARCH_TICK = 1000; // HOW OFTEN THE SEARCH TIMER REDRAWS (ms)
const timeButtons = document.querySelectorAll(".onlineTime");
const clockGrid = document.getElementById("clockGrid");
const onlineSearching = document.getElementById("onlineSearching");
const onlineStatus = document.getElementById("onlineStatus");
const onlineCancel = document.getElementById("onlineCancel");
const onlineNote = document.getElementById("onlineNote");
let searchClock = null;
let friendOpen = false; // A friend game is open: a press needs a second one, which forfeits it
let confirmForfeit = false; // The first press was made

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
 * @description A guest's Play online clock (guest.html) signs in & comes back as /?online=180%2B2: that clock is searched, as if pressed.
 * startHome calls it once the first draw knows the open friend game, so one open still asks first. Only the box's own clocks are searched
 */
export function searchLinkedClock() {
	const url = new URL(window.location.href);
	const value = url.searchParams.get("online");
	if (value === null) { return; }
	url.searchParams.delete("online");
	window.history.replaceState(null, "", url.pathname + url.search + url.hash); // A reload doesn't search again
	if ([...timeButtons].some((button) => button.dataset.time === value)) { search(value); }
}

/**
 * @description Draws the box for the player's open friend game: while one is open a search needs a second press, which forfeits it
 * @param  {[object]} friendGame [the open friend game or null (drawHome)]
 */
export function showOnlineBox(friendGame) {
	friendOpen = Boolean(friendGame);
	if (friendOpen || !onlineSearching.hidden) { return; } // The search's own end says why (the server ends it "busy")
	confirmForfeit = false;
	if (onlineNote.innerText == seekNote(409)) { onlineNote.innerText = clockGrid.style.minHeight = ""; } // The game it was about is gone
}

/* ---------------------------------------------------------------- */
// Search
/* ---------------------------------------------------------------- */
/**
 * @description Seeks an opponent at one clock & shows the search until it ends
 * @param  {[string]} value [a button's data-time, "180+2"]
 */
function search(value) {
	if (friendOpen && !confirmForfeit) { // First press
		confirmForfeit = true;
		clockGrid.style.minHeight = clockGrid.offsetHeight + "px"; // The warning makes the box taller, not the clocks shorter: the second press lands on the same clock
		return onlineNote.innerText = seekNote(409);
	}
	const replace = friendOpen;
	confirmForfeit = false;
	clockGrid.style.minHeight = "";
	const started = Date.now();
	const draw = () => { onlineStatus.innerText = searchText(Date.now() - started); };
	timeButtons.forEach((button) => { button.hidden = true; });
	onlineSearching.hidden = false;
	onlineNote.innerText = "";
	draw();
	searchClock = setInterval(draw, SEARCH_TICK);
	startSeek(readTimeSelect(value), {
		onAck(response) {
			if (response.status == 200) { friendOpen = friendOpen && !replace; return; } // Queued, the open game forfeited first when asked
			stopSearching(response.status == 503 && replace ? t("Your other game couldn't be closed. Try again.") : seekNote(response.status, response.wait_ms)); // Nothing queued
			if (response.status == 409) { friendOpen = confirmForfeit = true; } // One opened since (another tab): the note asked, the next press forfeits it
		},
		onMatched(data) { location.href = "/play/" + encodeURIComponent(data.game_id); },
		onEnded(reason) { stopSearching(seekNote(reason)); },
	}, replace);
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
 * @description A time as minutes & seconds
 * @param  {[number]} seconds [whole seconds]
 * @return {[string]} time ["0:07", "2:05"]
 */
function minutesSeconds(seconds) {
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * @description The search line & its timer
 * @param  {[number]} elapsedMs [time since the search started]
 * @return {[string]} text ["Searching for an opponent… 0:07"]
 */
export function searchText(elapsedMs) {
	const seconds = Math.floor(elapsedMs / 1000);
	return t("Searching for an opponent… {time}", { time: minutesSeconds(seconds) });
}

/**
 * @description Why a search ended
 * @param  {[string|number]} reason [409 (a friend game is open: the first press's warning), seek-ended's "busy" | "replaced" | "error", or the ack's other status
 * (400 | 401 | 503, 0 = no answer in 5 s)]
 * @param  {[number]} waitMs [a 429's wait_ms: the wait after letting a matched game end without moving. A 429 without it is the join limit]
 * @return {[string]} note
 */
export function seekNote(reason, waitMs) {
	if (reason == 429 && waitMs) {
		const seconds = Math.ceil(waitMs / 1000);
		return t("Your last game ended because you didn't move. You can search again in {time}.", { time: minutesSeconds(seconds) });
	}
	if (reason == 409) { return t("This forfeits your current game. Press again to search."); }
	if (reason == "busy") { return t("You're already in a game."); }
	if (reason == "replaced") { return t("Searching in another tab."); }
	return t("Couldn't find a game. Try again.");
}
