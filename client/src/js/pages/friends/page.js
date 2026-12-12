// Owns what the Friends page's four scripts share: its elements, its state & one redraw at a time. It imports none of them
// (index.js starts the page, friends.js draws the friends, invites.js the invites), so they load in one direction
const { tn } = require("../../i18n/index.js");

export const CHESS_URL = "/api/chess"; // CHESS ROUTES LIVE ON THE EXPRESS SERVER (server/routes/api/chessRoutes.js)
export const USER_URL = "/api/user"; // server/routes/api/userRoutes.js

export const onlineFact = document.getElementById("onlineFact"); // THE HEAD'S "3 OF 8 ONLINE"
const waitingFact = document.getElementById("waitingFact"); // THE HEAD'S "3 WAITING ON YOU"
const waitingBox = document.getElementById("waiting"); // WAITING ON YOU, HIDDEN WHEN NOTHING WAITS (syncWaiting)
const waitCount = document.getElementById("waitCount");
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
export const addFriendForm = document.getElementById("addFriendForm");
export const addFriendInput = document.getElementById("addFriendName");
export const addFriendBtn = document.getElementById("addFriendBtn");
export const friendNote = document.getElementById("friendNote"); // WHY ADD OR CANCEL DIDN'T GO THROUGH
export const challengeBox = document.getElementById("challenge"); // CHALLENGE: THE OPEN FRIEND GAME'S BOARD, THE FORM & THE SENT INVITE
export const muliplayerForm = document.getElementById("muliplayerForm"); // CHALLENGE: USERNAME & INVITE
export const multiEmailInput = document.getElementById("enterMultiEmail");
export const playerResults = document.getElementById("playerResults"); // USERNAMES STARTING WITH WHAT WAS TYPED, PRESSING ONE FILLS THE FIELD
export const playerSearchNote = document.getElementById("playerSearchNote"); // NOBODY FOUND, OR WHY THE SEARCH FAILED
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
export const copyChallengeBtn = document.getElementById("copyChallenge");

export const state = {
	playerId: undefined,
	friendGameId: null, // THE PLAYER'S OPEN FRIEND GAME (ONE AT A TIME)
	friendName: "Friend", // ITS OPPONENT, FOR THE FORFEIT WARNINGS
	confirmAccept: null, // THE INVITE WHOSE ACCEPT WAS PRESSED ONCE WHILE A FRIEND GAME IS OPEN (SAME WARNING)
};

let drawFriends = null; // index.js's, handed over with drawFriendsWith: it needs friends.js & invites.js, which need this file
let friendsDrawing = Promise.resolve(); // ONE REDRAW AT A TIME (refreshFriends)

/**
 * @description Sets what refreshFriends draws with (index.js's drawFriends), before anything can ask for a redraw
 * @param  {[function]} draw [drawFriends(firstLoad)]
 */
export function drawFriendsWith(draw) {
	drawFriends = draw;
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
