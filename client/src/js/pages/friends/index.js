/*
 *  index.js  --  chess frontend
 *	Friends Page (/friends, signed in)
 *	Three boxes: Waiting on you (game invites & friend requests to the player, only while something waits or its note has text), Your friends
 *	(online first, each with Watch & Challenge, the requests the player sent & Add friend) & Challenge (invite by username or make a challenge
 *	link, the sent invite or link, the open friend game's board & Continue current game). A player has one friend game open at a time:
 *	accepting or sending another forfeits it (after a second press). The socket redraws the page when an invite or a friend changes.
 *	friends.js & invites.js draw the rows, search.js finds players; all four take the page's elements & state from page.js. Everything from the server is written as text, never as HTML
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES & ROWS AS HOME
import "../../../css/homeLayout.css"; // THE PAGE'S HEAD (.homeHead, .homeFacts) & THE FORM'S BUTTONS (.friendActions), SHARED WITH HOME
import "../../../css/friends.css"; // THE PAGE'S GRID, GROUPS & ROSTER, AFTER homeLayout.css SO IT WINS
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO
require("../../gameplay/themes/index.js").applySiteTheme(); // THIS DEVICE'S THEME PICKS THE SITE'S COLORS (nav.css), BEFORE ANYTHING DRAWS
const { startSession, signedIn, playerIdOf } = require("../utils/sitePage.js"); // THE SESSION CHECK, THE LOGIN REDIRECT & THE BAR'S PROFILE LINK
const { getUserGameData, getFriends } = require("../../gameplay/validate/index.js");
const { t, startLanguage } = require("../../i18n/index.js");
const { preloadImages } = require("../../gameplay/images/index.js");
const { watchGames } = require("../../socket/index.js");
const {
	startBoxNav, startDropdowns, startLogoutButtons, showCurrentGame, hideCurrentGame, startGameLinks, showPageWhenDrawn, holdPageHeight, fetchOpenGame,
} = require("../utils/index.js");
const {
	CHESS_URL, USER_URL, state, drawFriendsWith, refreshFriends, syncWaiting,
	inviteNote, addFriendForm, challengeBox, muliplayerForm, multiEmailInput, multiEmailBtn, friendColorSelect, friendTimeSelect, createChallengeBtn, cancelInviteBtn, copyChallengeBtn,
} = require("./page.js"); // THE PAGE'S ELEMENTS (READ HERE, BEFORE invites.js & friends.js LOAD) & STATE
const {
	handleMultiSubmit, handleCreateChallenge, handleCopyChallenge, handleCancelInvite, loadInvites, resetInviteBtn, handleTimeChange,
} = require("./invites.js");
const { handleAddFriend, loadFriends, challengeFriend } = require("./friends.js");
const { handlePlayerSearch } = require("./search.js");
const { isUsername } = require("../utils/username.js");

const { auth, sessionCheck } = startSession(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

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

drawFriendsWith(drawFriends); // WHAT refreshFriends (page.js) REDRAWS WITH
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
	if (!signedIn(sessionUser, auth, "/friends")) { return; } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	state.playerId = playerIdOf(sessionUser);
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
	return username && isUsername(username) ? username : null;
}

/**
 * @description Loads the player's games & friends & draws the three boxes with them. Never touches what's typed or picked in the
 * Challenge form, nor a pending Accept warning (loadFriendBox keeps it while its game is open). Only call it through refreshFriends()
 * @param  {[boolean]} firstLoad [true also starts the color on the player's default start settings]
 */
async function drawFriends(firstLoad) {
	const [gameData, friendData] = await Promise.all([getUserGameData(CHESS_URL, state.playerId), getFriends(USER_URL)]);
	if (firstLoad && gameData?.settings) { friendColorSelect.value = gameData.settings.friend_color; } // ONLY ON LOAD, A REDRAW DOESN'T UNDO A PICK
	const releaseHeight = holdPageHeight(); // THE PAGE DOESN'T GET SHORTER WHILE IT'S REDRAWN, SO THE SCROLL STAYS PUT
	try {
		const friendGame = await fetchOpenGame(CHESS_URL, gameData?.friend_game_id, state.playerId);
		if (state.confirmAccept && gameData?.status == 200 && !(gameData.received_invites || []).some((invite) => invite.game_id == state.confirmAccept)) {
			state.confirmAccept = null; // ITS INVITE WAS CANCELLED OR DECLINED SINCE: NO "PRESS AGAIN" LEFT WITH NOTHING TO PRESS
			inviteNote.innerText = "";
		}
		loadInvites(gameData);
		loadFriends(friendData);
		await loadFriendBox(gameData, friendGame);
		syncWaiting();
	} finally { releaseHeight(); }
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
	if (friendGameId != state.friendGameId) { // THE GAME A WARNING WAS ABOUT IS GONE
		resetInviteBtn();
		if (state.confirmAccept) {
			state.confirmAccept = null;
			inviteNote.innerText = "";
		}
	}
	state.friendGameId = friendGameId;
	state.friendName = friendGame?.opponent_name || t("Friend");
	multiEmailBtn.classList.replace(state.friendGameId ? "btnCream" : "btnLine", state.friendGameId ? "btnLine" : "btnCream");

	if (friendGame) { await showCurrentGame(challengeBox, friendGame, `/play/${encodeURIComponent(friendGameId)}`); }
	else { hideCurrentGame(challengeBox); }
}
