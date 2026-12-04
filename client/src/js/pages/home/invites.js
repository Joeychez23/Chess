// Owns the friend box's invites: the invite form & challenge link, the invites list, decline & cancel
const { initMultiplayerGame, createChallenge, declineInvite } = require("../../gameplay/validate/index.js");
const { colorText } = require("../utils/index.js");
const { t, tm } = require("../../i18n/index.js");
import { clearPlayerSearch, multiEmailInput, validateUsername, FRIEND_GAME_ID, multiNote, multiEmailBtn, FRIEND_NAME, CHESS_URL, PLAYER_ID, friendColorSelect, friendFenInput, friendTakebacksSelect, friendSpectatorsSelect, friendDaysSelect, friendTimeSelect, refreshHome, createChallengeBtn, challengeLinkInput, inviteNote, sentInviteText, challengeLinkField, cancelInviteBtn, sentInvite, inviteList, confirmAccept, handleAccept } from "./index.js";

let SENT_INVITE_ID = null; // THE PLAYER'S SENT INVITE (ONE AT A TIME)
let confirmInvite = false; // INVITE NEEDS A SECOND PRESS WHILE A FRIEND GAME IS OPEN, IT FORFEITS THAT ONE
let confirmChallenge = false; // CREATE CHALLENGE LINK NEEDS A SECOND PRESS WHILE A FRIEND GAME IS OPEN (SAME WARNING)

/**
 * @description Invites a friend by username with the picked color (Random is drawn now), they accept it on their Home. Stays here & the invite shows in Invites.
 * While a friend game is open the first press says it'll be forfeited, the second sends the invite (the server forfeits the open one)
 */
export async function handleMultiSubmit(e) {
	e.preventDefault();
	e.stopPropagation();
	clearPlayerSearch();
	const opponent = multiEmailInput.value.trim();
	if (!validateUsername(opponent)) { return multiNote.innerText = t("Enter a username"); }
	if (FRIEND_GAME_ID && !confirmInvite) { // FIRST PRESS
		confirmInvite = true;
		multiEmailBtn.innerText = t("Forfeit & invite");
		return multiNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to send the invite.", { name: FRIEND_NAME });
	}
	multiNote.innerText = "";
	multiEmailBtn.disabled = true; // ONE INVITE PER PRESS
	const limits = friendLimits();
	try {
		const response = await initMultiplayerGame(CHESS_URL, PLAYER_ID, opponent, confirmInvite, friendColorSelect.value, friendFenInput.value, limits.takebacks, limits.daysPerMove, spectatorsSetting(friendSpectatorsSelect), limits.timeControl);
		if (response?.status == 200) {
			multiEmailInput.value = "";
			friendFenInput.value = "";
			resetInviteBtn();
			await refreshHome(); // SHOWS THE SENT INVITE IN INVITES
		} else if (response?.status == 409 && response.open) { // A FRIEND GAME OPENED SINCE (ANOTHER TAB): SHOW IT INSTEAD. "They already invited you" IS A 409 TOO, WITHOUT open
			await refreshHome();
			multiNote.innerText = t("You already have a friend game open");
		} else {
			resetInviteBtn(); // NOTHING WAS FORFEITED, THE NEXT TRY WARNS AGAIN
			multiNote.innerText = inviteError(response);
		}
	} catch (err) { console.log(err); resetInviteBtn(); multiNote.innerText = t("Couldn't send the invite. Try again"); }
	multiEmailBtn.disabled = false;
}

/**
 * @description Makes a challenge link with the picked start settings, it shows in Invites. While a friend game is open the first press says it'll be forfeited,
 * the second makes the link (the server forfeits the open one)
 */
export async function handleCreateChallenge(e) {
	e.preventDefault();
	e.stopPropagation();
	if (FRIEND_GAME_ID && !confirmChallenge) { // FIRST PRESS
		confirmChallenge = true;
		createChallengeBtn.innerText = t("Forfeit & create link");
		return multiNote.innerText = t("This forfeits your game vs {name}, so they win. Press again to create the link.", { name: FRIEND_NAME });
	}
	multiNote.innerText = "";
	createChallengeBtn.disabled = true; // ONE LINK PER PRESS
	const limits = friendLimits();
	const response = await createChallenge(CHESS_URL, confirmChallenge, friendColorSelect.value, friendFenInput.value, limits.takebacks, limits.daysPerMove, spectatorsSetting(friendSpectatorsSelect), limits.timeControl);
	if (response?.status == 200) {
		friendFenInput.value = "";
		resetInviteBtn();
		await refreshHome(); // SHOWS THE LINK IN INVITES
	} else if (response?.status == 409 && response.game_id) { // A FRIEND GAME OPENED SINCE (ANOTHER TAB): SHOW IT INSTEAD
		await refreshHome();
		multiNote.innerText = t("You already have a friend game open");
	} else {
		resetInviteBtn(); // NOTHING WAS FORFEITED, THE NEXT TRY WARNS AGAIN
		multiNote.innerText = response?.status == 400 || response?.status == 429 ? tm(response.message) : t("Couldn't create the link. Try again"); // 400: THE FEN CAN'T BE PLAYED, 429: TOO MANY NEW GAMES
	}
	createChallengeBtn.disabled = false;
}

/**
 * @description Copies the challenge link. Where the browser won't, the link is selected to copy by hand
 */
export async function handleCopyChallenge() {
	try {
		await navigator.clipboard.writeText(challengeLinkInput.value);
		inviteNote.innerText = t("Link copied");
	} catch {
		challengeLinkInput.select();
		inviteNote.innerText = t("Couldn't copy. The link is selected so you can copy it by hand");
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
 * @description The clock select's value as the server takes it
 * @param  {[string]} value [#friendTime: "180+2" (seconds each + seconds added per move), "" = no clock]
 * @return {[object]} timeControl [{ initial: 180, increment: 2 }, undefined for no clock]
 */
export function readTimeSelect(value) {
	if (!value) { return undefined; }
	const [initial, increment] = value.split("+").map(Number);
	return { initial, increment };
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
	if (message == "They already invited you") { return t("They already invited you. Accept it in Invites"); }
	if (response?.status == 400 || response?.status == 429) { return tm(message); } // 400: THE FEN CAN'T BE PLAYED, 429: TOO MANY NEW GAMES
	return t("Couldn't send the invite. Try again");
}

/**
 * @description Puts the invite & challenge link buttons back: the next press warns about the forfeit again
 */
export function resetInviteBtn() {
	confirmInvite = false;
	multiEmailBtn.innerText = t("Send invite"); // The form's submit (home.html); the line's own button is "Invite"
	confirmChallenge = false;
	createChallengeBtn.innerText = t("Create challenge link");
	multiNote.innerText = "";
}


/* ---------------------------------------------------------------- */
// Invites
/* ---------------------------------------------------------------- */
/**
 * @description Draws Invites: a line per invite to the player (Accept, Decline in its settings), & fills the static sent-invite line (Cancel invite) or challenge link (Copy link & Cancel). Each one says the player's color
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
}

/**
 * @description One ledger line per invite to the player: "Invite from Bob", their start settings, Accept as the main button & Decline in the line's settings
 * @param  {[array]} invites [received_invites: [{ game_id, name, player_color, start_params }]]
 */
function listInvites(invites) {
	const make = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, innerText: text }); // innerText, A NAME IS NEVER READ AS HTML
	const lines = invites.map((invite, i) => {
		const line = make("li", "box ln");
		line.dataset.line = "invite";
		line.dataset.gameId = invite.game_id;
		line.setAttribute("tabindex", "-1");
		const setId = `inviteSet${i}`;
		const head = make("button", "lnHead");
		head.type = "button";
		head.setAttribute("aria-expanded", "false");
		head.setAttribute("aria-controls", setId);
		head.append(make("span", "lnTitle", invite.name ? t("Invite from {name}", { name: invite.name }) : t("A friend invited you")), make("span", "lnMeta spec", colorText(invite.player_color, invite.start_params))); // THE START SETTINGS THEY PICKED
		const acceptBtn = make("button", "btn btnCream", confirmAccept == invite.game_id ? t("Forfeit & accept") : t("Accept")); // STILL WARNING AFTER A REDRAW
		const declineBtn = make("button", "btn btnLine", t("Decline"));
		acceptBtn.type = declineBtn.type = "button";
		acceptBtn.addEventListener("click", (e) => handleAccept(e, invite.game_id, acceptBtn));
		declineBtn.addEventListener("click", (e) => handleDecline(e, invite.game_id, declineBtn));
		const act = make("div", "lnAct");
		act.append(acceptBtn);
		const set = make("div", "lnSet");
		set.id = setId;
		set.hidden = true;
		set.append(declineBtn);
		line.append(make("span", "lnNo spec"), head, act, set);
		return line;
	});
	inviteList.replaceChildren(...lines); // BUILT FIRST, THEN SWAPPED IN ONE STEP (#240)
	inviteList.hidden = !invites.length;
}

/**
 * @description Declines an invite, the inviter's Home drops it too
 */
async function handleDecline(e, gameId, declineBtn) {
	e.preventDefault();
	e.stopPropagation();
	declineBtn.disabled = true;
	const response = await declineInvite(CHESS_URL, gameId);
	if (response?.status != 200) { console.log(response); }
	await refreshHome();
}

/**
 * @description Cancels the sent invite, the friend's Home drops it too
 */
export async function handleCancelInvite(e) {
	e.preventDefault();
	e.stopPropagation();
	if (!SENT_INVITE_ID) { return; }
	cancelInviteBtn.disabled = true;
	const response = await declineInvite(CHESS_URL, SENT_INVITE_ID);
	if (response?.status != 200) { console.log(response); }
	await refreshHome();
	cancelInviteBtn.disabled = false;
}
