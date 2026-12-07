/*
 *  index.js  --  chess frontend
 *	Friends Page (/friends, signed in)
 *	Three boxes: Waiting on you (game invites & friend requests to the player, only while something waits or its note has text), Your friends
 *	(online first, each with Watch & Challenge, the requests the player sent & Add friend) & Challenge (invite by username or make a challenge
 *	link, the sent invite or link, the open friend game's board & Continue current game). A player has one friend game open at a time:
 *	accepting or sending another forfeits it (after a second press). The socket redraws the page when an invite or a friend changes.
 *	friends.js & invites.js draw the rows & import their elements & state from here. Everything from the server is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES & ROWS AS HOME
import "../../../css/homeLayout.css"; // THE INVITE FORM (.friendForm, .moreSettings) & THE DOTS, SHARED WITH HOME
import "../../../css/friends.css"; // THE PAGE'S GRID, GROUPS & ROSTER, AFTER homeLayout.css SO IT WINS
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { InternalAuth } = require("../../auth/index.js");
const { fillSiteBar } = require("../utils/siteBarSession.js"); // THE BAR'S PROFILE LINK, ONCE THE SESSION IS KNOWN
const { validate, getUserGameData, searchPlayers, acceptInvite, getFriends } = require("../../gameplay/validate/index.js");
const { t, tn, tm, startLanguage } = require("../../i18n/index.js");
const { preloadImages } = require("../../gameplay/images/index.js");
const { watchGames } = require("../../socket/index.js");
const {
	startBoxNav, startDropdowns, startLogoutButtons, showCurrentGame, hideCurrentGame, startLoading, goToPage, stopLoading, startGameLinks, showPageWhenDrawn,
} = require("../utils/index.js");
const {
	handleMultiSubmit, handleCreateChallenge, handleCopyChallenge, handleCancelInvite, loadInvites, resetInviteBtn, handleTimeChange,
} = require("./invites.js");
const { handleAddFriend, loadFriends, challengeFriend } = require("./friends.js");

export const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js)
export const USER_URL = "/api/user"; // server/routes/api/userRoutes.js
const SEARCH_DELAY = 250; // MS AFTER THE LAST KEY BEFORE A PLAYER SEARCH, SO A NAME TYPED QUICKLY IS ONE OR TWO SEARCHES

export const onlineFact = document.getElementById("onlineFact"); // THE HEAD'S "3 OF 8 ONLINE"
export const waitingFact = document.getElementById("waitingFact"); // THE HEAD'S "3 WAITING ON YOU"
export const waitingBox = document.getElementById("waiting"); // WAITING ON YOU, HIDDEN WHEN NOTHING WAITS (syncWaiting)
export const waitCount = document.getElementById("waitCount");
export const inviteCount = document.getElementById("inviteCount"); // GAME INVITES' COUNT
export const inviteList = document.getElementById("inviteList"); // "BOB INVITED YOU", ACCEPT & DECLINE
export const requestCount = document.getElementById("requestCount"); // FRIEND REQUESTS' COUNT
export const friendRequests = document.getElementById("friendRequests"); // "BOB WANTS TO BE FRIENDS", ACCEPT & DECLINE
export const inviteNote = document.getElementById("inviteNote"); // ACCEPT'S FORFEIT WARNING, WHY AN ACCEPT DIDN'T GO THROUGH
export const friendCount = document.getElementById("friendCount"); // YOUR FRIENDS' COUNT
export const noFriends = document.getElementById("noFriends"); // "NO FRIENDS YET"
export const onlineCount = document.getElementById("onlineCount");
export const onlineList = document.getElementById("onlineList"); // EACH FRIEND ONLINE, WITH WATCH & CHALLENGE
export const offlineCount = document.getElementById("offlineCount");
export const offlineList = document.getElementById("offlineList"); // EACH FRIEND OFFLINE, WITH CHALLENGE
export const sentCount = document.getElementById("sentCount");
export const sentRequests = document.getElementById("sentRequests"); // "REQUEST SENT TO BOB // WAITING" & CANCEL
const addFriendForm = document.getElementById("addFriendForm");
export const addFriendInput = document.getElementById("addFriendName");
export const addFriendBtn = document.getElementById("addFriendBtn");
export const friendNote = document.getElementById("friendNote"); // WHY ADD OR CANCEL DIDN'T GO THROUGH
const challengeBox = document.getElementById("challenge"); // CHALLENGE: THE OPEN FRIEND GAME'S BOARD, THE FORM & THE SENT INVITE
const muliplayerForm = document.getElementById("muliplayerForm"); // CHALLENGE: USERNAME & INVITE
export const multiEmailInput = document.getElementById("enterMultiEmail");
const playerResults = document.getElementById("playerResults"); // USERNAMES STARTING WITH WHAT WAS TYPED, PRESSING ONE FILLS THE FIELD
const playerSearchNote = document.getElementById("playerSearchNote"); // NOBODY FOUND, OR WHY THE SEARCH FAILED
export const multiEmailBtn = document.getElementById("enterMultiSubmit");
export const friendColorSelect = document.getElementById("friendColor"); // THE INVITER'S COLOR, THE INVITE SHOWS IT & REMATCHES KEEP IT
export const friendTakebacksSelect = document.getElementById("friendTakebacks"); // THE GAME'S TAKEBACK SETTING, REMATCHES KEEP IT
export const friendSpectatorsSelect = document.getElementById("friendSpectators"); // WHETHER SIGNED-IN PLAYERS MAY WATCH THE GAME, REMATCHES KEEP IT
export const friendTimeSelect = document.getElementById("friendTime"); // THE GAME'S CLOCK, IT TURNS TAKEBACKS & TIME PER MOVE OFF
export const friendDaysSelect = document.getElementById("friendDays"); // THE GAME'S TIME PER MOVE, REMATCHES KEEP IT
export const friendFenInput = document.getElementById("friendFen"); // START POSITION (FEN) FOR THE INVITE, BLANK IS THE STANDARD POSITION
export const createChallengeBtn = document.getElementById("createChallenge"); // A LINK ANYONE SIGNED IN CAN OPEN TO PLAY YOU, SAME SETTINGS
export const multiNote = document.getElementById("multiNote"); // WHY AN INVITE DIDN'T GO THROUGH, THE FORFEIT WARNINGS, COPY LINK
export const sentInvite = document.getElementById("sentInvite"); // "INVITE SENT TO BOB // WAITING" & CANCEL INVITE
export const sentInviteText = document.getElementById("sentInviteText");
export const cancelInviteBtn = document.getElementById("cancelInvite");
export const challengeLinkField = document.getElementById("challengeLinkField"); // A SENT CHALLENGE LINK: THE LINK & COPY LINK
export const challengeLinkInput = document.getElementById("challengeLink");
const copyChallengeBtn = document.getElementById("copyChallenge");

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

export let PLAYER_ID;
export let FRIEND_GAME_ID = null; // THE PLAYER'S OPEN FRIEND GAME (ONE AT A TIME)
export let FRIEND_NAME = "Friend"; // ITS OPPONENT, FOR THE FORFEIT WARNINGS
export let confirmAccept = null; // THE INVITE WHOSE ACCEPT WAS PRESSED ONCE WHILE A FRIEND GAME IS OPEN (SAME WARNING)
let searchTimer = null; // THE PLAYER SEARCH WAITING FOR SEARCH_DELAY
let searchTurn = 0; // A NEWER KEY PRESS MAKES AN OLDER SEARCH'S ANSWER STALE
let friendsDrawing = Promise.resolve(); // ONE REDRAW AT A TIME (refreshFriends)

startLanguage(); // BEFORE ANY TEXT IS SET: THE STATIC HTML IS TRANSLATED ONCE & THE MENU GETS ITS LANGUAGE BUTTON
startBoxNav();
startDropdowns(); // ENTER OPENS A DROPDOWN, A SCRIPT CAN'T OPEN A NATIVE <select> IN SAFARI
startLogoutButtons(auth); // LOGOUT IN THE MENU IS A POST
preloadImages(); // THE GAME'S IMAGES, SO AN ACCEPTED GAME OPENS FROM THE BROWSER CACHE
startGameLinks(); // CONTINUE CURRENT GAME SAYS LOADING TOO
muliplayerForm.addEventListener("submit", handleMultiSubmit); // THE INVITE BUTTON & ENTER IN THE USERNAME FIELD
multiEmailInput.addEventListener("input", handlePlayerSearch);
createChallengeBtn.addEventListener("click", handleCreateChallenge);
friendTimeSelect.addEventListener("change", handleTimeChange); // A CLOCK TURNS TAKEBACKS & TIME PER MOVE OFF
handleTimeChange(); // A FORM THE BROWSER RESTORED WITH A CLOCK PICKED FIRES NO change
copyChallengeBtn.addEventListener("click", handleCopyChallenge);
cancelInviteBtn.addEventListener("click", handleCancelInvite);
addFriendForm.addEventListener("submit", handleAddFriend);

startFriends();

/* ---------------------------------------------------------------- */
// Start Friends
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then draws the boxes & shows the page once they're in (showPageWhenDrawn). The socket keeps them up to date.
 * A profile's Challenge (/friends?challenge=<username>) fills the form once it's drawn
 */
async function startFriends() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/friends"); } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	PLAYER_ID = sessionUser.userId.split("auth0|")[1];
	fillSiteBar(sessionUser);
	const friendsDrawn = refreshFriends(true);
	watchGames(refreshFriends); // INVITES, FRIENDS & FRIEND GAMES CHANGE WITHOUT A RELOAD
	const challenged = challengeName(window.location.search);
	if (challenged) { friendsDrawn.then(() => challengeFriend(challenged)); }
	showPageWhenDrawn([friendsDrawn]);
}

/**
 * @description The username a profile's Challenge button asked to invite (/friends?challenge=<username>)
 * @param  {[string]} search [window.location.search]
 * @return {[string]} username [null when there's none, or it couldn't be a username]
 */
function challengeName(search) {
	const username = new URLSearchParams(search).get("challenge");
	return username && validateUsername(username) ? username : null;
}

/**
 * @description Redraws the page from the server, one redraw at a time (the socket can send a few in a row)
 * @param  {[boolean]} firstLoad [true also starts the color on the player's default]
 * @return {[object]} Promise [resolves once it's drawn]
 */
export function refreshFriends(firstLoad) {
	friendsDrawing = friendsDrawing.then(() => drawFriends(firstLoad)).catch((err) => console.log(err));
	return friendsDrawing;
}

/**
 * @description Loads the player's games & friends & draws the three boxes with them. Never touches what's typed or picked in the
 * Challenge form, nor a pending Accept warning (loadFriendBox keeps it while its game is open). Only call it through refreshFriends()
 * @param  {[boolean]} firstLoad [true also starts the color on the player's default start settings]
 */
async function drawFriends(firstLoad) {
	const [gameData, friendData] = await Promise.all([getUserGameData(CHESS_URL, PLAYER_ID), getFriends(USER_URL)]);
	if (firstLoad && gameData?.settings) { friendColorSelect.value = gameData.settings.friend_color; } // ONLY ON LOAD, A REDRAW DOESN'T UNDO A PICK
	const releaseHeight = holdPageHeight(); // THE PAGE DOESN'T GET SHORTER WHILE IT'S REDRAWN, SO THE SCROLL STAYS PUT
	try {
		const friendGame = await openGame(gameData?.friend_game_id);
		if (confirmAccept && gameData?.status == 200 && !(gameData.received_invites || []).some((invite) => invite.game_id == confirmAccept)) {
			confirmAccept = null; // ITS INVITE WAS CANCELLED OR DECLINED SINCE: NO "PRESS AGAIN" LEFT WITH NOTHING TO PRESS
			inviteNote.innerText = "";
		}
		loadInvites(gameData);
		loadFriends(friendData);
		await loadFriendBox(gameData, friendGame);
		syncWaiting();
	} finally { releaseHeight(); }
}

/**
 * @description Keeps the page at least as tall as it is now until the returned function is called (as Home's)
 * @return {[function]} release [puts the page's height back to its CSS]
 */
function holdPageHeight() {
	const body = document.body;
	body.style.minHeight = `${body.offsetHeight}px`;
	return function () { body.style.removeProperty("min-height"); };
}

/**
 * @description GET a game, only if it's still going
 * @param  {[string]} gameId [friend_game_id from the server]
 * @return {[object]} game [GET /api/chess/game/:gameId response, null when there's no id or it ended since]
 */
async function openGame(gameId) {
	if (!gameId) { return null; }
	const game = await validate(CHESS_URL, gameId, PLAYER_ID, false, false, false);
	if (game?.status != 200 || game.state != "OPEN") { return null; }
	return game;
}

/**
 * @description Shows Waiting on you while a game invite or a friend request waits, or while its note has text (an Accept that failed
 * because the invite is gone says so after the redraw dropped it), & the counts in its head & the page's
 */
export function syncWaiting() {
	const total = inviteList.children.length + friendRequests.children.length;
	waitingBox.hidden = !total && !inviteNote.innerText;
	waitCount.textContent = total;
	waitingFact.textContent = tn("{count} waiting on you", "{count} waiting on you", total);
	waitingFact.hidden = !total;
}


/* ---------------------------------------------------------------- */
// Challenge
/* ---------------------------------------------------------------- */
/**
 * @description Draws Challenge's open friend game (board & Continue current game) above the form. While a friend game is open
 * Invite turns into a line button, it forfeits that game
 * @param  {[object]} gameData [GET /api/chess/user/:userId response]
 * @param  {[object]} friendGame [the open friend game or null]
 */
async function loadFriendBox(gameData, friendGame) {
	const friendGameId = friendGame ? gameData.friend_game_id : null;
	if (friendGameId != FRIEND_GAME_ID) { // THE GAME A WARNING WAS ABOUT IS GONE
		resetInviteBtn();
		if (confirmAccept) {
			confirmAccept = null;
			inviteNote.innerText = "";
		}
	}
	FRIEND_GAME_ID = friendGameId;
	FRIEND_NAME = friendGame?.opponent_name || t("Friend");
	multiEmailBtn.classList.replace(FRIEND_GAME_ID ? "btnCream" : "btnLine", FRIEND_GAME_ID ? "btnLine" : "btnCream");

	if (friendGame) { await showCurrentGame(challengeBox, friendGame, `/play/${encodeURIComponent(friendGameId)}`); }
	else { hideCurrentGame(challengeBox); }
}

/**
 * @description Searches for players as a username is typed, once the keys stop for SEARCH_DELAY
 */
function handlePlayerSearch() {
	clearPlayerSearch();
	const prefix = multiEmailInput.value.trim();
	if (!/^[A-Za-z0-9_-]{2,20}$/.test(prefix)) { return; } // server/utils/username.js readSearchPrefix
	const turn = searchTurn;
	searchTimer = setTimeout(() => showPlayers(prefix, turn), SEARCH_DELAY);
}

/**
 * @description Asks for the usernames & lists them under the field, unless another key was pressed since
 * @param  {[string]} prefix [what was typed]
 * @param  {[number]} turn [searchTurn when it was typed]
 */
async function showPlayers(prefix, turn) {
	const response = await searchPlayers(USER_URL, prefix);
	if (turn != searchTurn) { return; }
	if (response?.status == 429) { return playerSearchNote.innerText = tm(response.message); }
	if (response?.status != 200) { return playerSearchNote.innerText = t("Couldn't search for players. Try again"); }
	if (!response.usernames.length) { return playerSearchNote.innerText = t("No players found"); }
	playerResults.replaceChildren(...response.usernames.map(playerResult));
	playerResults.hidden = false;
	playerSearchNote.innerText = tn("{count} player found", "{count} players found", response.usernames.length);
}

/**
 * @description One found player: pressing it fills the field, ready for Invite
 * @param  {[string]} username [as they wrote it]
 * @return {[element]} item [the list item]
 */
function playerResult(username) {
	const item = document.createElement("li");
	const button = document.createElement("button");
	button.type = "button";
	button.className = "btn btnLine";
	button.textContent = username;
	button.addEventListener("click", () => pickPlayer(username));
	item.append(button);
	return item;
}

/**
 * @description A found player was pressed: their username goes in the field & the list closes
 * @param  {[string]} username [as they wrote it]
 */
function pickPlayer(username) {
	multiEmailInput.value = username;
	clearPlayerSearch();
	multiEmailInput.focus();
}

/**
 * @description Clears the found players & cancels a search still waiting or on its way
 */
export function clearPlayerSearch() {
	clearTimeout(searchTimer);
	searchTurn++;
	playerResults.replaceChildren();
	playerResults.hidden = true;
	playerSearchNote.innerText = "";
}

/**
 * @description Checks what was typed could be a username (server/utils/username.js has the full rules) before the invite is sent
 * @param  {[string]} username [what was typed]
 * @return {[boolean]} valid
 */
export function validateUsername(username) {
	return /^[A-Za-z0-9_-]{3,20}$/.test(username);
}


/* ---------------------------------------------------------------- */
// Waiting On You
/* ---------------------------------------------------------------- */
/**
 * @description Starts an invited game & opens it. While a friend game is open the first press says it'll be forfeited
 */
export async function handleAccept(e, gameId, acceptBtn) {
	e.preventDefault();
	e.stopPropagation();
	if (FRIEND_GAME_ID && confirmAccept != gameId) { // FIRST PRESS
		inviteList.querySelectorAll(".btnCream").forEach((button) => button.innerText = t("Accept")); // ONE WARNING AT A TIME
		confirmAccept = gameId;
		acceptBtn.innerText = t("Forfeit & accept");
		return inviteNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to accept.", { name: FRIEND_NAME });
	}
	startLoading(acceptBtn); // "LOADING" & THE FILL, ONE GAME PER PRESS
	inviteNote.innerText = "";
	const response = await acceptInvite(CHESS_URL, gameId, confirmAccept == gameId);
	if (response?.status == 200) { return goToPage(`/play/${encodeURIComponent(gameId)}`); } // ONCE THE IMAGES ARE IN
	stopLoading();
	await refreshFriends(); // THE INVITE OR THE OPEN GAME CHANGED SINCE
	if (response?.status == 409 && response.game_id) { inviteNote.innerText = t("You already have a friend game open"); }
	else if (response?.message == "They're in another game now") { // THE SERVER'S ENGLISH, AS IT CAME
		inviteNote.innerText = t("They're in another game now, so the invite was removed");
	}
	else if (response?.message == "Invite not found") { inviteNote.innerText = t("That invite was cancelled"); }
	else { inviteNote.innerText = t("Couldn't accept. Try again"); }
	syncWaiting(); // THE REDRAW MAY HAVE DROPPED THE INVITE, WAITING ON YOU STAYS UP FOR ITS NOTE
}
