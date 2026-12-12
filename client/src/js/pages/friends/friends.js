// Owns the Friends page's friends: requests to the player (in Waiting on you), the roster online & offline, the requests they sent, add & challenge a friend
const { friendAction } = require("../../gameplay/validate/index.js");
import {
	friendRequests, sentRequests, onlineList, offlineList, noFriends, friendNote, inviteNote, state, USER_URL, refreshFriends, syncWaiting,
	addFriendInput, addFriendBtn, multiEmailInput,
	requestCount, sentCount, onlineCount, offlineCount, friendCount, onlineFact,
} from "./page.js";
import { resetInviteBtn } from "./invites.js";
import { clearPlayerSearch } from "./search.js";
const { t, tm } = require("../../i18n/index.js");
const { isUsername } = require("../utils/username.js");


/* ---------------------------------------------------------------- */
// Friends
/* ---------------------------------------------------------------- */
/**
 * @description Draws the friends: requests to the player (Accept & Decline, in Waiting on you), the ones they sent (Cancel), then their
 * friends online & offline (Watch & Challenge), in the server's order, each list with its count. A failed read keeps what's on screen
 * @param  {[object]} friendData [GET /api/user/friends response]
 */
export function loadFriends(friendData) {
	if (friendData?.status != 200) { return; }
	const { friends, sent, received } = friendData;
	const online = friends.filter((friend) => friend.online);
	const offline = friends.filter((friend) => !friend.online);
	drawFriendRows(friendRequests, received.map(requestRow), requestCount);
	drawFriendRows(sentRequests, sent.map(sentRequestRow), sentCount);
	drawFriendRows(onlineList, online.map(friendLine), onlineCount);
	drawFriendRows(offlineList, offline.map(friendLine), offlineCount);
	friendCount.textContent = friends.length;
	noFriends.hidden = friends.length > 0;
	showOnlineFact(online.length, friends.length);
}

/**
 * @description The page head's "3 of 8 online" with a dot, hidden with no friends
 * @param  {[number]} online [friends online]
 * @param  {[number]} total [all their friends]
 */
function showOnlineFact(online, total) {
	const dot = document.createElement("span");
	dot.className = online ? "dot" : "dot off"; // A GOLD DOT ONLY WHEN SOMEONE IS ON
	onlineFact.replaceChildren(dot, t("{online} of {total} online", { online, total }));
	onlineFact.hidden = !total;
}

/**
 * @description A request to the player: Accept & Decline
 * @param  {[object]} request [{ username }]
 * @return {[element]} row
 */
function requestRow({ username }) {
	return friendRow(t("{name} wants to be friends", { name: username }), "", [
		{ text: t("Accept"), cream: true, press: (button) => runFriendAction("accept", username, button, inviteNote) }, // Its error shows in Waiting on you
		{ text: t("Decline"), press: (button) => runFriendAction("decline", username, button, inviteNote) },
	]);
}

/**
 * @description A request the player sent: Cancel
 * @param  {[object]} request [{ username }]
 * @return {[element]} row
 */
function sentRequestRow({ username }) {
	return friendRow(t("Request sent to {name}", { name: username }), t("Waiting"), [
		{ text: t("Cancel"), press: (button) => runFriendAction("cancel", username, button) },
	]);
}

/**
 * @description A friend on one line: their name (a link to /u/:username), Online, In a game or Offline with a dot, Watch (/watch/:gameId, when their
 * friend game can be watched) & Challenge (outlined & the row dimmed when they're offline). Remove is on their profile
 * @param  {[object]} friend [{ username, online, watch_game_id }]
 * @return {[element]} row [the list item]
 */
export function friendLine({ username, online, watch_game_id }) {
	const listElement = document.createElement("li");
	if (!online) { listElement.className = "offline"; }
	const who = document.createElement("span");
	who.className = "who";
	const link = document.createElement("a");
	link.href = `/u/${encodeURIComponent(username)}`;
	link.innerText = username; // A name is never read as HTML
	const status = document.createElement("span");
	status.className = "spec";
	const dot = document.createElement("span");
	dot.className = online ? "dot" : "dot off";
	status.append(dot, watch_game_id ? t("In a game") : online ? t("Online") : t("Offline"));
	who.append(link, status);
	listElement.append(who, ...[
		...(watch_game_id ? [{ text: t("Watch"), press: () => { window.location.href = `/watch/${encodeURIComponent(watch_game_id)}`; } }] : []),
		{ text: t("Challenge", {}, "button"), cream: online, press: () => challengeFriend(username) },
	].map(rowButton));
	return listElement;
}

/**
 * @description Swaps a list's rows in one step, so a redraw never leaves it empty for a moment, & hides it when there are none (its group
 * hides with it, friends.css). The count beside its heading says how many
 */
function drawFriendRows(list, rows, count) {
	list.replaceChildren(...rows);
	list.hidden = !rows.length;
	count.textContent = rows.length;
}

/**
 * @description One request row (a request to the player or one they sent)
 * @param  {[string]} title [the row's name, innerText: a name is never read as HTML]
 * @param  {[string]} detail [the small text under it, "" = none]
 * @param  {[array]} buttons [{ text, cream (the main button), press(button) }]
 * @return {[element]} row [the list item]
 */
function friendRow(title, detail, buttons) {
	const listElement = document.createElement("li");
	listElement.innerHTML = `<span class="inviteText"><span class="label inviteName"></span><span class="spec inviteParams"></span></span><span class="inviteButtons"></span>`;
	listElement.querySelector(".inviteName").innerText = title;
	listElement.querySelector(".inviteParams").innerText = detail;
	listElement.querySelector(".inviteButtons").append(...buttons.map(rowButton));
	return listElement;
}

/**
 * @description One of a row's buttons
 * @param  {[object]} button [{ text, cream (the main button), press(button) }]
 * @return {[element]} button
 */
function rowButton({ text, cream, press }) {
	const button = document.createElement("button");
	button.type = "button";
	button.className = `btn ${cream ? "btnCream" : "btnLine"}`;
	button.innerText = text;
	button.addEventListener("click", () => press(button));
	return button;
}

/**
 * @description Runs a friend action, then redraws the page. A refusal says why in the note of the box it was pressed in
 * @param  {[string]} action ["request", "accept", "decline" or "cancel"]
 * @param  {[string]} username [their username]
 * @param  {[element]} button [off until the answer, one action per press]
 * @param  {[element]} note [#friendNote (the roster: Add, Cancel), #inviteNote for a request in Waiting on you]
 * @return {[boolean]} done [true when it saved]
 */
async function runFriendAction(action, username, button, note = friendNote) {
	button.disabled = true;
	if (note !== inviteNote || !state.confirmAccept) { note.innerText = ""; } // A PENDING ACCEPT'S FORFEIT WARNING STAYS WHILE ITS BUTTON STILL SAYS SO
	const response = await friendAction(USER_URL, action, username);
	await refreshFriends();
	button.disabled = false;
	if (response?.status == 200) { return true; }
	if (note === inviteNote && state.confirmAccept) { note = friendNote; } // DON'T WRITE OVER A PENDING ACCEPT'S FORFEIT WARNING
	note.innerText = response?.status < 500 ? tm(response.message) : t("Couldn't update your friends. Try again");
	syncWaiting(); // The redraw may have dropped the last request, Waiting on you stays up for its note
	return false;
}

/**
 * @description Sends a friend request to the username typed in the box
 */
export async function handleAddFriend(e) {
	e.preventDefault();
	e.stopPropagation();
	const username = addFriendInput.value.trim();
	if (!isUsername(username)) { return friendNote.innerText = t("Enter a username"); }
	if (await runFriendAction("request", username, addFriendBtn)) { addFriendInput.value = ""; }
}

/**
 * @description Challenge: fills their username in the invite form, the player picks a color & presses Invite
 * @param  {[string]} username [the friend's username]
 */
export function challengeFriend(username) {
	multiEmailInput.value = username;
	clearPlayerSearch();
	resetInviteBtn(); // A forfeit warning was about the last name, the next press warns again
	multiEmailInput.focus();
}
