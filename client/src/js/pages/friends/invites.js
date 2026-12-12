// Owns the Friends page's invites: the Challenge form & challenge link, the invites in Waiting on you, accept, decline & cancel
const { initMultiplayerGame, createChallenge, declineInvite, acceptInvite } = require("../../gameplay/validate/index.js");
const { colorText, startLoading, goToPage, stopLoading } = require("../utils/index.js");
const { t, tm } = require("../../i18n/index.js");
const { readTimeSelect } = require("../utils/timeSelect.js"); // The clock select, shared with Home's Play online
const { isUsername } = require("../utils/username.js");
import { multiEmailInput, multiNote, multiEmailBtn, CHESS_URL, state, friendColorSelect, friendFenInput, friendTakebacksSelect, friendSpectatorsSelect, friendDaysSelect, friendTimeSelect, refreshFriends, syncWaiting, createChallengeBtn, challengeLinkInput, sentInviteText, challengeLinkField, cancelInviteBtn, sentInvite, inviteList, inviteCount, inviteNote } from "./page.js";
import { clearPlayerSearch } from "./search.js";

let SENT_INVITE_ID = null; // THE PLAYER'S SENT INVITE (ONE AT A TIME)
let confirmInvite = false; // INVITE NEEDS A SECOND PRESS WHILE A FRIEND GAME IS OPEN, IT FORFEITS THAT ONE
let confirmChallenge = false; // CREATE CHALLENGE LINK NEEDS A SECOND PRESS WHILE A FRIEND GAME IS OPEN (SAME WARNING)

/**
 * @description Invites a friend by username with the picked color (Random is drawn now), they accept it on their Friends page. Stays here & the invite shows under the form.
 * While a friend game is open the first press says it'll be forfeited, the second sends the invite (the server forfeits the open one)
 */
export async function handleMultiSubmit(e) {
	e.preventDefault();
	e.stopPropagation();
	clearPlayerSearch();
	const opponent = multiEmailInput.value.trim();
	if (!isUsername(opponent)) { return multiNote.innerText = t("Enter a username"); }
	if (state.friendGameId && !confirmInvite) { // FIRST PRESS
		confirmInvite = true;
		multiEmailBtn.innerText = t("Forfeit & invite");
		return multiNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to send the invite.", { name: state.friendName });
	}
	multiNote.innerText = "";
	multiEmailBtn.disabled = true; // ONE INVITE PER PRESS
	const limits = friendLimits();
	try {
		const response = await initMultiplayerGame(CHESS_URL, state.playerId, opponent, confirmInvite, friendColorSelect.value, friendFenInput.value, limits.takebacks, limits.daysPerMove, spectatorsSetting(friendSpectatorsSelect), limits.timeControl);
		if (response?.status == 200) {
			multiEmailInput.value = "";
			friendFenInput.value = "";
			resetInviteBtn();
			await refreshFriends(); // SHOWS THE SENT INVITE UNDER THE FORM
		} else if (response?.status == 409 && response.open) { // A FRIEND GAME OPENED SINCE (ANOTHER TAB): SHOW IT INSTEAD. "They already invited you" IS A 409 TOO, WITHOUT open
			await refreshFriends();
			multiNote.innerText = t("You already have a friend game open");
		} else {
			resetInviteBtn(); // NOTHING WAS FORFEITED, THE NEXT TRY WARNS AGAIN
			multiNote.innerText = inviteError(response);
		}
	} catch (err) { console.log(err); resetInviteBtn(); multiNote.innerText = t("Couldn't send the invite. Try again"); }
	multiEmailBtn.disabled = false;
}

/**
 * @description Makes a challenge link with the picked start settings, it shows under the form. While a friend game is open the first press says it'll be forfeited,
 * the second makes the link (the server forfeits the open one)
 */
export async function handleCreateChallenge(e) {
	e.preventDefault();
	e.stopPropagation();
	if (state.friendGameId && !confirmChallenge) { // FIRST PRESS
		confirmChallenge = true;
		createChallengeBtn.innerText = t("Forfeit & create link");
		return multiNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to create the link.", { name: state.friendName });
	}
	multiNote.innerText = "";
	createChallengeBtn.disabled = true; // ONE LINK PER PRESS
	const limits = friendLimits();
	const response = await createChallenge(CHESS_URL, confirmChallenge, friendColorSelect.value, friendFenInput.value, limits.takebacks, limits.daysPerMove, spectatorsSetting(friendSpectatorsSelect), limits.timeControl);
	if (response?.status == 200) {
		friendFenInput.value = "";
		resetInviteBtn();
		await refreshFriends(); // SHOWS THE LINK UNDER THE FORM
	} else if (response?.status == 409 && response.game_id) { // A FRIEND GAME OPENED SINCE (ANOTHER TAB): SHOW IT INSTEAD
		await refreshFriends();
		multiNote.innerText = t("You already have a friend game open");
	} else {
		resetInviteBtn(); // NOTHING WAS FORFEITED, THE NEXT TRY WARNS AGAIN
		multiNote.innerText = response?.status == 400 || response?.status == 429 ? tm(response.message) : t("Couldn't create the link. Try again"); // 400: THE FEN CAN'T BE PLAYED, 429: TOO MANY NEW GAMES
	}
	createChallengeBtn.disabled = false;
}

/**
 * @description Copies the challenge link, the Challenge box says how it went. Where the browser won't, the link is selected to copy by hand
 */
export async function handleCopyChallenge() {
	try {
		await navigator.clipboard.writeText(challengeLinkInput.value);
		multiNote.innerText = t("Link copied");
	} catch {
		challengeLinkInput.select();
		multiNote.innerText = t("Couldn't copy. The link is selected so you can copy it by hand");
	}
}

/**
 * @description The invite form's spectators setting as the server takes it: only "off" is sent
 * @param  {[element]} select [#friendSpectators]
 * @return {[number]} spectators [0 when off, undefined when allowed]
 */
export function spectatorsSetting(select) {
	return select.value == "0" ? 0 : undefined;
}

/**
 * @description The invite form's takebacks, time per move & clock as the server takes them: a clock sends takebacks off & no time per move
 * whatever the disabled selects hold (a restored form can skip the change event)
 * @return {[object]} limits [{ takebacks, daysPerMove, timeControl }]
 */
function friendLimits() {
	const timeControl = readTimeSelect(friendTimeSelect.value);
	if (timeControl) { return { takebacks: 0, daysPerMove: undefined, timeControl }; }
	return { takebacks: Number(friendTakebacksSelect.value), daysPerMove: Number(friendDaysSelect.value) || undefined, timeControl };
}

/**
 * @description Picking a clock sets Takebacks off & Time per move none & disables them, Clock: none enables them again
 */
export function handleTimeChange() {
	const timed = Boolean(friendTimeSelect.value);
	if (timed) {
		friendTakebacksSelect.value = "0";
		friendDaysSelect.value = "";
	}
	friendTakebacksSelect.disabled = timed;
	friendDaysSelect.disabled = timed;
}

/**
 * @description Why an invite didn't go through, from the server's answer ({ status, message })
 */
function inviteError(response) {
	const message = response?.message; // THE SERVER'S ENGLISH, COMPARED AS IT CAME
	if (message == "Opponent not found") { return t("No player has that username"); }
	if (message == "That's your username") { return t("That's your username, invite a friend"); }
	if (message == "They already invited you") { return t("They already invited you. Accept it in Waiting on you"); }
	if (response?.status == 400 || response?.status == 429) { return tm(message); } // 400: THE FEN CAN'T BE PLAYED, 429: TOO MANY NEW GAMES
	return t("Couldn't send the invite. Try again");
}

/**
 * @description Puts the invite & challenge link buttons back: the next press warns about the forfeit again
 */
export function resetInviteBtn() {
	confirmInvite = false;
	multiEmailBtn.innerText = t("Invite");
	confirmChallenge = false;
	createChallengeBtn.innerText = t("Create challenge link");
	multiNote.innerText = "";
}


/* ---------------------------------------------------------------- */
// Invites
/* ---------------------------------------------------------------- */
/**
 * @description Draws the invites: invites to the player in Waiting on you (Accept & Decline, counted in Game invites), then under the Challenge form their sent
 * invite (Cancel invite) or challenge link (Copy link & Cancel). Each one says the player's color. Whether Waiting on you shows is syncWaiting's call
 * @param  {[object]} gameData [GET /api/chess/user/:userId response]
 */
export function loadInvites(gameData) {
	const received = gameData?.received_invites || [];
	const sent = gameData?.sent_invite;
	listInvites(received);
	SENT_INVITE_ID = sent?.game_id || null;
	const sentTo = sent?.open_seat ? t("Challenge link") : t("Invite sent to {name}", { name: sent?.name || t("your friend") });
	sentInviteText.innerText = sent ? `${sentTo} // ${colorText(sent.player_color, sent.start_params)} // ${t("Waiting")}` : "";
	challengeLinkField.hidden = !sent?.open_seat;
	challengeLinkInput.value = sent?.open_seat ? `${window.location.origin}/play/${encodeURIComponent(sent.game_id)}` : "";
	cancelInviteBtn.innerText = sent?.open_seat ? t("Cancel") : t("Cancel invite");
	sentInvite.hidden = !SENT_INVITE_ID;
	inviteCount.textContent = received.length;
}

/**
 * @description "Bob invited you // You play black (random)" rows, each with Accept & Decline
 * @param  {[array]} invites [received_invites: [{ game_id, name, player_color, start_params }]]
 */
function listInvites(invites) {
	const rows = [];
	for (let i = 0; i < invites.length; i++) {
		const listElement = document.createElement("li");
		listElement.innerHTML = `<span class="inviteText"><span class="label inviteName"></span><span class="spec inviteParams"></span></span><span class="inviteButtons"><button class="btn btnCream" type="button"></button><button class="btn btnLine" type="button"></button></span>`;
		listElement.querySelector(".inviteName").innerText = invites[i].name ? t("{name} invited you", { name: invites[i].name }) : t("A friend invited you"); // innerText, THE NAME IS NEVER READ AS HTML
		listElement.querySelector(".inviteParams").innerText = colorText(invites[i].player_color, invites[i].start_params); // THE START SETTINGS THEY PICKED
		const [acceptBtn, declineBtn] = listElement.querySelectorAll("button");
		acceptBtn.innerText = state.confirmAccept == invites[i].game_id ? t("Forfeit & accept") : t("Accept"); // STILL WARNING AFTER A REDRAW
		declineBtn.innerText = t("Decline");
		acceptBtn.addEventListener("click", (e) => handleAccept(e, invites[i].game_id, acceptBtn));
		declineBtn.addEventListener("click", (e) => handleDecline(e, invites[i].game_id, declineBtn));
		rows.push(listElement);
	}
	inviteList.replaceChildren(...rows); // BUILT FIRST, THEN SWAPPED IN ONE STEP (#240)
	inviteList.hidden = !invites.length;
}

/**
 * @description Starts an invited game & opens it. While a friend game is open the first press says it'll be forfeited
 */
async function handleAccept(e, gameId, acceptBtn) {
	e.preventDefault();
	e.stopPropagation();
	if (state.friendGameId && state.confirmAccept != gameId) { // FIRST PRESS
		inviteList.querySelectorAll(".btnCream").forEach((button) => button.innerText = t("Accept")); // ONE WARNING AT A TIME
		state.confirmAccept = gameId;
		acceptBtn.innerText = t("Forfeit & accept");
		return inviteNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to accept.", { name: state.friendName });
	}
	startLoading(acceptBtn); // "LOADING" & THE FILL, ONE GAME PER PRESS
	inviteNote.innerText = "";
	const response = await acceptInvite(CHESS_URL, gameId, state.confirmAccept == gameId);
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

/**
 * @description Declines an invite, the inviter's page drops it too
 */
async function handleDecline(e, gameId, declineBtn) {
	e.preventDefault();
	e.stopPropagation();
	declineBtn.disabled = true;
	if (!state.confirmAccept) { inviteNote.innerText = ""; } // AN OLD ERROR GOES WITH THE NEXT PRESS; A FORFEIT WARNING GOES WITH ITS INVITE (drawFriends)
	const response = await declineInvite(CHESS_URL, gameId);
	if (response?.status != 200) { console.log(response); }
	await refreshFriends();
}

/**
 * @description Cancels the sent invite, the friend's page drops it too
 */
export async function handleCancelInvite(e) {
	e.preventDefault();
	e.stopPropagation();
	if (!SENT_INVITE_ID) { return; }
	cancelInviteBtn.disabled = true;
	const response = await declineInvite(CHESS_URL, SENT_INVITE_ID);
	if (response?.status != 200) { console.log(response); }
	await refreshFriends();
	cancelInviteBtn.disabled = false;
}
