// Owns the friends list: requests, rows & their actions, add, remove & challenge a friend
const { friendAction } = require("../../gameplay/validate/index.js");
import {
	friendRequests, sentRequests, friendList, friendNote, USER_URL, refreshHome,
	addFriendInput, validateUsername, addFriendBtn, multiEmailInput, clearPlayerSearch,
} from "./index.js";
import { resetInviteBtn } from "./invites.js";
const { t, tm } = require("../../i18n/index.js");

let confirmRemove = null; // The friend whose Remove was pressed once
let expanded = false; // All pressed: every friend shown, with Remove
const SHOWN = 6; // Friends shown before All
const PICKS = 4; // Online friends offered on the Play a friend line


/* ---------------------------------------------------------------- */
// Friends
/* ---------------------------------------------------------------- */
/**
 * @description Draws Friends: requests to the player (Accept & Decline), the ones they sent (Cancel), then their friends, online
 * first: six, or all with Remove once All is pressed. Also fills the quick picks with up to four online friends.
 * A failed read keeps what's on screen
 * @param  {[object]} friendData [GET /api/user/friends response]
 */
export function loadFriends(friendData) {
	if (friendData?.status != 200) { return; }
	const { friends, sent, received } = friendData;
	const online = friends.filter((friend) => friend.online);
	const sorted = [...online, ...friends.filter((friend) => !friend.online)];
	drawFriendRows(friendRequests, received.map(requestRow));
	drawFriendRows(sentRequests, sent.map(sentRequestRow));
	const few = sorted.length <= SHOWN; // Nothing to expand: every row has Remove
	if (few) { expanded = false; }
	drawFriendRows(friendList, (expanded ? sorted : sorted.slice(0, SHOWN)).map((friend) => friendListRow(friend, expanded || few)));
	const friendsAll = document.getElementById("friendsAll");
	if (friendsAll) {
		friendsAll.hidden = few;
		friendsAll.setAttribute("aria-expanded", String(expanded));
		friendsAll.innerText = expanded ? t("Fewer") : t("All {count}", { count: sorted.length });
		friendsAll.onclick = () => { // onclick, not a listener: each redraw replaces it
			expanded = !expanded;
			confirmRemove = null; // A collapsed list has no Remove to press again
			friendNote.innerText = "";
			loadFriends(friendData);
		};
	}
	const friendPicks = document.getElementById("friendPicks");
	if (friendPicks) {
		friendPicks.replaceChildren(...online.slice(0, PICKS).map(({ username }) => rowButton({ text: username, label: t("Challenge {name}", { name: username }), press: () => challengeFriend(username) })));
		friendPicks.hidden = !online.length;
	}
}

/**
 * @description A request to the player: Accept & Decline
 * @param  {[object]} request [{ username }]
 * @return {[element]} row
 */
function requestRow({ username }) {
	return friendRow(t("{name} wants to be friends", { name: username }), "", [
		{ text: t("Accept"), cream: true, press: (button) => runFriendAction("accept", username, button) },
		{ text: t("Decline"), press: (button) => runFriendAction("decline", username, button) },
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
 * @description A friend, online or not: their name links to /u/:username, then Watch (/watch/:gameId, when their friend game can
 * be watched), Challenge & Remove (while the list is expanded, or always at six or fewer). A Remove pressed once still warns after a redraw
 * @param  {[object]} friend [{ username, online, watch_game_id }]
 * @param  {[boolean]} removable [true = the row has Remove]
 * @return {[element]} row
 */
function friendListRow({ username, online, watch_game_id }, removable) {
	return friendRow(username, online ? t("Online") : "", [
		...(watch_game_id ? [{ text: t("Watch"), press: () => { window.location.href = `/watch/${encodeURIComponent(watch_game_id)}`; } }] : []),
		{ text: t("Challenge", {}, "button"), cream: true, press: () => challengeFriend(username) },
		...(removable ? [{ text: confirmRemove == username ? t("Press again") : t("Remove"), remove: true, press: (button) => handleRemoveFriend(username, button) }] : []),
	], `/u/${encodeURIComponent(username)}`);
}

/**
 * @description Swaps a list's rows in one step, so a redraw never leaves it empty for a moment, & hides it when there are none
 */
function drawFriendRows(list, rows) {
	list.replaceChildren(...rows);
	list.hidden = !rows.length;
}

/**
 * @description One row of the Friends box
 * @param  {[string]} title [the row's name, innerText: a name is never read as HTML]
 * @param  {[string]} detail [the small text under it, "" = none]
 * @param  {[array]} buttons [{ text, cream (the main button), press(button) }]
 * @param  {[string]} href [the name links here, absent = plain text]
 * @return {[element]} row [the list item]
 */
function friendRow(title, detail, buttons, href) {
	const listElement = document.createElement("li");
	const text = rowPart("span", "inviteText");
	const name = rowPart(href ? "a" : "span", "label inviteName", title);
	if (href) { name.href = href; }
	text.append(name, rowPart("span", "spec inviteParams", detail));
	const buttonBox = rowPart("span", "inviteButtons");
	buttonBox.append(...buttons.map(rowButton));
	listElement.append(text, buttonBox);
	return listElement;
}

/**
 * @description One element of a row, its text set with innerText
 */
function rowPart(tag, className, text = "") {
	const part = document.createElement(tag);
	part.className = className;
	part.innerText = text;
	return part;
}

/**
 * @description One of a row's buttons
 * @param  {[object]} button [{ text, cream (the main button), remove (a Remove button), label (aria-label, absent = the text), press(button) }]
 * @return {[element]} button
 */
function rowButton({ text, cream, remove, label, press }) {
	const button = document.createElement("button");
	button.type = "button";
	button.className = `btn ${cream ? "btnCream" : "btnLine"}${remove ? " removeBtn" : ""}`;
	button.innerText = text;
	if (label) { button.setAttribute("aria-label", label); }
	button.addEventListener("click", () => press(button));
	return button;
}

/**
 * @description Runs a friend action, then redraws Home. A refusal says why in the box
 * @param  {[string]} action ["request", "accept", "decline", "cancel" or "remove"]
 * @param  {[string]} username [their username]
 * @param  {[element]} button [off until the answer, one action per press]
 * @return {[boolean]} done [true when it saved]
 */
async function runFriendAction(action, username, button) {
	button.disabled = true;
	friendNote.innerText = "";
	const response = await friendAction(USER_URL, action, username);
	confirmRemove = null;
	await refreshHome();
	button.disabled = false;
	if (response?.status == 200) { return true; }
	friendNote.innerText = response?.status < 500 ? tm(response.message) : t("Couldn't update your friends. Try again");
	return false;
}

/**
 * @description Sends a friend request to the username typed in the box
 */
export async function handleAddFriend(e) {
	e.preventDefault();
	e.stopPropagation();
	const username = addFriendInput.value.trim();
	if (!validateUsername(username)) { return friendNote.innerText = t("Enter a username"); }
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

/**
 * @description Remove: only they can put it back by accepting a new request, so the first press says so & the second removes them
 * @param  {[string]} username [the friend's username]
 * @param  {[element]} button [their Remove button]
 */
function handleRemoveFriend(username, button) {
	if (confirmRemove != username) {
		friendList.querySelectorAll(".removeBtn").forEach((other) => other.innerText = t("Remove")); // One warning at a time
		confirmRemove = username;
		button.innerText = t("Press again");
		return friendNote.innerText = t("This removes {name} from your friends. Press again to remove them.", { name: username });
	}
	return runFriendAction("remove", username, button);
}
