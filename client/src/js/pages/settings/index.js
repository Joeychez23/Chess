/*
 *  index.js  --  chess frontend
 *	Settings Page (/settings, signed in)
 *	Ten boxes: Username (what friends see, Home sends a player who has none here first), Account (the email you sign in with, games finished, Sign out),
 *	Default start settings (what Home's dropdowns start on), User Experience (Chess Cards' status display, cards/statusPref.js, & the chat setting),
 *	Theme (the board & pieces, gameplay/themes: saved on this device & the account as soon as it's picked, with a picture of the start position),
 *	Notifications (email & push switches per event, each saved on tick, & this device's push on or off, notify/push.js), Friends (a link Home),
 *	Blocked players (each with Unblock), Closed games (a placeholder for now)
 *	and Delete my account (deletes the Auth0 login, forfeits & cancels everything, deletes the user_db row & frees the username, then signs out)
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE SAME BOXES AS HOME
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THE SITE'S COLOURS BEFORE ANYTHING IS DRAWN (#153)
const { InternalAuth } = require("../../auth/index.js");
const { t, tm, startLanguage, syncLanguage } = require("../../i18n/index.js");
const { getUserGameData, saveSettings, saveUsername, deleteUserData, getFriends, friendAction, request } = require("../../gameplay/validate/index.js");
const { startBoxNav, startDropdowns, startLogoutButtons, loadLevels, showPageWhenDrawn } = require("../utils/index.js");
const { renderSiteNav, fillSiteNav } = require("../utils/siteNav.js");
const { THEMES, readTheme, storeTheme, syncTheme, applySiteTheme } = require("../../gameplay/themes/index.js");
const { drawBoardPicture, START_PICTURE_GAME } = require("../utils/boardPicture.js");
const { pushState, turnOnPush, turnOffPush, removeThisDevice } = require("../../notify/push.js"); // THIS DEVICE'S PUSH: PERMISSION, THE WORKER & THE SUBSCRIPTION

const CHESS_URL = "/api/chess"; // CHESS ROUTES (server/routes/api/chessRoutes.js), THE GAME LISTS & SAVED SETTINGS
const USER_URL = "/api/user"; // USER ROUTES (server/routes/api/userRoutes.js), SAVE THE USERNAME & SETTINGS, DELETE MY ACCOUNT
const NOTIFY_URL = `${USER_URL}/settings/notify`; // PUT ONE OF THE SIX SWITCHES, e.g. { email_turn: true } -> { status, settings, message }

const signedInAs = document.getElementById("signedInAs"); // "SIGNED IN // EMAIL"
const settingsTitle = document.getElementById("settingsTitle"); // "SETTINGS", OR "PICK A USERNAME" WHEN HOME SENT THEM HERE
const settingsLead = document.getElementById("settingsLead");
const usernameForm = document.getElementById("usernameForm"); // USERNAME: THE NAME & SAVE
const usernameInput = document.getElementById("usernameInput");
const saveUsernameBtn = document.getElementById("saveUsername");
const usernameNote = document.getElementById("usernameNote"); // "SAVED", OR WHY IT WASN'T (TAKEN, RESERVED, NOT 3 - 20 LETTERS)
const accountEmail = document.getElementById("accountEmail"); // ACCOUNT: "YOU SIGN IN WITH EMAIL"
const gamesFinished = document.getElementById("gamesFinished"); // ACCOUNT: "GAMES FINISHED // 3"
const aiLevelSelect = document.getElementById("aiLevel"); // FILLED FROM THE SERVER'S LEVELS
const aiColorSelect = document.getElementById("aiColor"); // ALTERNATE, RANDOM, WHITE OR BLACK VS THE AI
const friendColorSelect = document.getElementById("friendColor"); // ALTERNATE, RANDOM, WHITE OR BLACK VS A FRIEND
const saveSettingsBtn = document.getElementById("saveSettings");
const settingsNote = document.getElementById("settingsNote"); // "SAVED", OR WHY IT WASN'T
const statusDisplaySelect = document.getElementById("statusDisplay"); // USER EXPERIENCE: EFFECTS OR BADGES
const saveUxBtn = document.getElementById("saveUx");
const uxNote = document.getElementById("uxNote"); // "SAVED", OR WHY IT WASN'T
const chatSelect = document.getElementById("chatSetting"); // USER EXPERIENCE: CHAT ON, QUICK OR OFF, SAVED ON CHANGE
const chatSettingNote = document.getElementById("chatSettingNote"); // "SAVED", OR WHY IT WASN'T
const themeSelect = document.getElementById("themeSelect"); // THEME: ONE OPTION PER LISTED THEME, SAVED ON CHANGE
const themePreview = document.getElementById("themePreview"); // THEME: A <figure> HOLDING THE START POSITION'S PICTURE
const themeNote = document.getElementById("themeNote"); // "SAVED", OR WHY IT WASN'T KEPT
const notifyBoxes = document.querySelectorAll("#notifyBox input[type=checkbox]"); // NOTIFICATIONS: ONE PER EVENT & CHANNEL, data-field IS THE SETTING, SAVED ON TICK
const notifySettingNote = document.getElementById("notifySettingNote"); // "SAVED", OR WHY IT WASN'T
const notifyEmail = document.getElementById("notifyEmail"); // "EMAIL GOES TO EMAIL; IT MUST BE VERIFIED"
const notifyDevice = document.getElementById("notifyDevice"); // THIS DEVICE'S ROW, HIDDEN WHEN THE BROWSER CAN'T DO PUSH
const notifyDeviceText = document.getElementById("notifyDeviceText"); // BLOCKED IN THE BROWSER, OR ADD TO HOME SCREEN (iOS)
const notifyDeviceBtn = document.getElementById("notifyDeviceBtn"); // TURN ON / TURN OFF ON THIS DEVICE
const notifyDeviceNote = document.getElementById("notifyDeviceNote"); // WHY IT DIDN'T CHANGE
const noBlocked = document.getElementById("noBlocked"); // "LOADING...", "YOU HAVEN'T BLOCKED ANYONE" OR THE NO-ANSWER TEXT
const blockedList = document.getElementById("blockedList"); // ONE ROW PER BLOCKED NAME, EACH WITH UNBLOCK
const blockedNote = document.getElementById("blockedNote"); // WHY AN UNBLOCK DIDN'T GO THROUGH
const deleteDataBtn = document.getElementById("deleteData");
const deleteNote = document.getElementById("deleteNote"); // "PRESS AGAIN TO DELETE", OR WHY IT DIDN'T

const auth = new InternalAuth;
const sessionCheck = auth.getUser(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

let USERNAME = null; // THE PLAYER'S SAVED USERNAME, null UNTIL THEY PICK ONE
let confirmDelete = false; // DELETE MY ACCOUNT NEEDS A SECOND PRESS
let previewToken = 0; // THE NEWEST THEME PREVIEW, AN OLDER ONE THAT FINISHES LATE IS DROPPED

renderSiteNav({ signedIn: true }); // ONCE, BEFORE startLanguage & THE LOGOUT WIRING: THEY ATTACH TO ITS BUTTONS
startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startBoxNav();
startDropdowns(); // ENTER OPENS A DROPDOWN, A NATIVE <select> CAN'T BE OPENED BY A SCRIPT IN SAFARI
startLogoutButtons(auth); // LOGOUT IN THE MENU & SIGN OUT ARE A POST (#332)
usernameForm.addEventListener("submit", handleSaveUsername); // SAVE BUTTON & ENTER IN THE FIELD
saveSettingsBtn.addEventListener("click", handleSaveSettings);
saveUxBtn.addEventListener("click", handleSaveUx);
chatSelect.addEventListener("change", handleSaveChat);
themeSelect.addEventListener("change", handleSaveTheme);
notifyBoxes.forEach((box) => box.addEventListener("change", handleSaveNotify));
notifyDeviceBtn.addEventListener("click", handleDevice);
deleteDataBtn.addEventListener("click", handleDeleteData);

showThemes();
startSettings();

/* ---------------------------------------------------------------- */
// Start Settings
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then fills the username, the account box & the start settings from the server. Shows the page once they're in (showPageWhenDrawn)
 */
async function startSettings() {
	const sessionUser = await sessionCheck;
	if (!sessionUser) { return auth.login("/settings"); } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	const friends = getFriends(USER_URL); // ONE GET /api/user/friends FOR THE BLOCKED LIST & THE MENU'S FRIENDS COUNT
	fillSiteNav(sessionUser, { friendData: friends }); // NOT AWAITED
	const playerId = sessionUser.userId.split("auth0|")[1];
	USERNAME = sessionUser.username;
	showUsername(sessionUser.screenname);
	if (sessionUser.email) {
		signedInAs.innerText = t("Signed in // {email}", { email: sessionUser.email });
		accountEmail.innerText = sessionUser.email;
	}
	notifyEmail.textContent = notifyEmailText(sessionUser.email);
	const levelsLoaded = loadLevels(CHESS_URL, aiLevelSelect);
	showPageWhenDrawn([levelsLoaded, loadSettings(playerId, levelsLoaded), loadBlocked(friends), pushState().then(showDevice)]);
}

/**
 * @description Puts the saved settings in the dropdowns & the games finished in the account box. A player who hasn't played yet has no row, the dropdowns keep their defaults
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[object]} levelsLoaded [loadLevels() promise, the level is picked once its options are there]
 */
async function loadSettings(playerId, levelsLoaded) {
	const gameData = await getUserGameData(CHESS_URL, playerId); // GET /api/chess/user/:userId: settings & games_finished
	await levelsLoaded;
	if (gameData?.status != 200) { return; } // NO ROW YET
	syncLanguage(gameData.settings.language, (code) => request(`${USER_URL}/settings/language`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: code }) })); // THE ACCOUNT'S LANGUAGE (EMAILS & PUSH) FOLLOWS THIS DEVICE'S CHOICE
	gamesFinished.innerText = t("Games finished // {count}", { count: gameData.games_finished });
	aiLevelSelect.value = `${gameData.settings.ai_level}`;
	aiColorSelect.value = gameData.settings.ai_color;
	friendColorSelect.value = gameData.settings.friend_color;
	statusDisplaySelect.value = gameData.settings.status_display === "badges" ? "badges" : "effects"; // AN OLDER SERVER SENDS NONE: THE DEFAULT
	chatSelect.value = chatValue(gameData.settings.chat);
	chatSelect.dataset.saved = chatSelect.value; // A REFUSED CHANGE GOES BACK TO IT
	showNotify(notifyBoxes, gameData.settings);
	syncTheme(gameData.settings.theme, saveTheme); // A NEW DEVICE TAKES THE ACCOUNT'S THEME AT ONCE (BEFORE ITS FIRST await); THE PAGE DOESN'T WAIT FOR THE ACCOUNT SAVE
	const theme = readTheme();
	if (themeSelect.value !== theme) { // THE SYNC GAVE THIS DEVICE THE ACCOUNT'S THEME
		themeSelect.value = theme;
		applySiteTheme();
		showThemePreview(theme);
	}
}

/**
 * @description The chat select's value for a saved chat setting
 * @param  {[string]} chat [settings.chat: "on", "quick" or "off"; an older server sends none]
 * @return {[string]} value ["quick" or "off" as saved, anything else "on" (the default)]
 */
function chatValue(chat) {
	return chat === "quick" || chat === "off" ? chat : "on";
}

/* ---------------------------------------------------------------- */
// Username
/* ---------------------------------------------------------------- */
/**
 * @description Fills the Username box with the saved username. A player without one (Home sent them here) gets one made from their Auth0 screenname & the page asks them to pick
 * @param  {[string]} screenname [Auth0 user_metadata.screenname, "" when they have none]
 */
function showUsername(screenname) {
	if (USERNAME) { return usernameInput.value = USERNAME; }
	usernameInput.value = suggestUsername(screenname);
	settingsTitle.innerText = t("Pick a username");
	settingsLead.innerText = t("Friends see it on your invites and games. Save it to start playing. You can change it here later.");
	usernameInput.focus();
}

/**
 * @description A first username from the Auth0 screenname: spaces become _, anything else that isn't a letter, number, _ or - is dropped, cut to 20
 * @param  {[string]} screenname [e.g. "Joe Sanchez"]
 * @return {[string]} username [e.g. "Joe_Sanchez", it can still be too short or taken, Save says so]
 */
function suggestUsername(screenname) {
	return (screenname || "").trim().replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20);
}

/**
 * @description Saves the username (PUT /api/user/username). The first one goes Home, Home sends a player without one back here
 */
async function handleSaveUsername(e) {
	e.preventDefault();
	e.stopPropagation();
	saveUsernameBtn.disabled = true; // ONE SAVE PER PRESS
	usernameNote.innerText = "";
	const response = await saveUsername(USER_URL, usernameInput.value);
	if (response?.status != 200) {
		saveUsernameBtn.disabled = false;
		return usernameNote.innerText = response?.status == 400 || response?.status == 409 ? tm(response.message) : t("Couldn't save. Try again"); // TAKEN, RESERVED OR NOT 3 - 20 LETTERS
	}
	const firstName = !USERNAME;
	USERNAME = response.username;
	usernameInput.value = USERNAME;
	if (firstName) { // HOME LETS THEM IN NOW
		usernameNote.innerText = t("Saved. Going Home...");
		return window.location.href = "/";
	}
	saveUsernameBtn.disabled = false;
	usernameNote.innerText = t("Saved. New invites and rematches show it."); // NOT THE NAME ITSELF, THE NOTE IS IN CAPITALS
}

/* ---------------------------------------------------------------- */
// Save Settings
/* ---------------------------------------------------------------- */
/**
 * @description Saves the Default start settings (PUT /api/user/settings), Home's dropdowns start on them next time
 */
async function handleSaveSettings(e) {
	e.preventDefault();
	e.stopPropagation();
	saveSettingsBtn.disabled = true; // ONE SAVE PER PRESS
	settingsNote.innerText = "";
	const response = await saveSettings(USER_URL, { ai_level: aiLevelSelect.value, ai_color: aiColorSelect.value, friend_color: friendColorSelect.value });
	settingsNote.innerText = response?.status == 200 ? t("Saved. Home starts on these now.") : t("Couldn't save. Try again");
	saveSettingsBtn.disabled = false;
}

/* ---------------------------------------------------------------- */
// Save User Experience
/* ---------------------------------------------------------------- */
/**
 * @description Saves the status display (PUT /api/user/settings/status-display), only that field: the start settings are kept. The server lets one through every 5 minutes
 */
async function handleSaveUx(e) {
	e.preventDefault();
	e.stopPropagation();
	saveUxBtn.disabled = true; // ONE SAVE PER PRESS
	uxNote.innerText = "";
	const response = await request(`${USER_URL}/settings/status-display`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status_display: statusDisplaySelect.value }) });
	uxNote.innerText = response?.status == 200 ? t("Saved. Your next card game shows it.") : response?.status == 429 ? t("Changed in the last 5 minutes (here or in a game). It can be saved again in 5 minutes.") : t("Couldn't save. Try again"); // 429: ONE BUCKET WITH THE IN-GAME TOGGLE, A RETRY FAILS TOO (REVIEW m2)
	saveUxBtn.disabled = false;
}

/**
 * @description Saves the chat setting as soon as it's picked (PUT /api/user/settings/chat), only that field. A refusal puts the select back on the saved value
 */
async function handleSaveChat() {
	const chat = chatSelect.value;
	chatSelect.disabled = true; // ONE SAVE AT A TIME
	chatSettingNote.innerText = "";
	const response = await request(`${USER_URL}/settings/chat`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat }) });
	if (response?.status == 200) {
		chatSelect.value = chatValue(response.settings?.chat ?? chat);
		chatSettingNote.innerText = t("Saved. Your games use it now.");
	} else {
		chatSelect.value = chatSelect.dataset.saved || "on";
		chatSettingNote.innerText = response?.status == 429 ? t("Too many changes. Try again in a few minutes.") : t("Couldn't save. Try again");
	}
	chatSelect.dataset.saved = chatSelect.value;
	chatSelect.disabled = false;
}

/* ---------------------------------------------------------------- */
// Theme
/* ---------------------------------------------------------------- */
/**
 * @description Fills the theme select from the listed themes, on this device's choice, & draws its preview
 */
function showThemes() {
	for (const theme of THEMES) {
		const option = document.createElement("option");
		option.value = theme.id;
		option.textContent = t(theme.label);
		themeSelect.append(option);
	}
	themeSelect.value = readTheme();
	showThemePreview(themeSelect.value);
}

/**
 * @description Draws the start position in a theme into a fresh canvas & shows it, unless a newer preview was asked for meanwhile
 * @param  {[string]} theme [a listed theme id]
 */
async function showThemePreview(theme) {
	const token = ++previewToken;
	const canvas = document.createElement("canvas");
	try { await drawBoardPicture(canvas, START_PICTURE_GAME, theme); } catch (err) { return console.log(err); } // AN IMAGE DIDN'T LOAD, THE OLD PICTURE STAYS
	if (token === previewToken) { themePreview.replaceChildren(canvas); }
}

/**
 * @description Saves the account's theme (PUT /api/user/settings/theme), only that field
 * @param  {[string]} theme [a theme id]
 * @return {[Promise]} response [{ status, theme, message }, or null when there was no answer]
 */
function saveTheme(theme) {
	return request(`${USER_URL}/settings/theme`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ theme }) });
}

/**
 * @description Keeps a picked theme on this device, recolours the page, redraws the preview, then saves it to the account. A refused account save keeps the device's choice
 */
async function handleSaveTheme() {
	const theme = themeSelect.value;
	const kept = storeTheme(theme);
	applySiteTheme();
	showThemePreview(theme);
	themeSelect.disabled = true; // ONE SAVE AT A TIME, LIKE THE CHAT SELECT, SO THE NOTES ARRIVE IN ORDER
	themeNote.textContent = "";
	const response = await saveTheme(theme);
	themeSelect.disabled = false;
	themeNote.textContent = !kept ? t("This browser can't keep it (storage is blocked).")
		: response?.status == 200 ? t("Saved. Your next game uses it.")
		: response?.status == 429 ? t("Too many changes. Try again in a few minutes.")
		: t("Saved on this device. Couldn't save it to your account. Try again.");
}

/* ---------------------------------------------------------------- */
// Notifications
/* ---------------------------------------------------------------- */
/**
 * @description Ticks each switch from the saved settings. A field the server didn't send keeps the default: email off, push on
 * @param  {[object]} notifyBoxes [the six checkboxes, each with data-field]
 * @param  {[object]} settings [the user payload's settings]
 */
function showNotify(notifyBoxes, settings) {
	notifyBoxes.forEach((box) => box.checked = typeof settings?.[box.dataset.field] === "boolean" ? settings[box.dataset.field] : box.dataset.field.startsWith("push_"));
}

/**
 * @description The line under the switches: where the email goes
 * @param  {[string]} email [the session's email, none from an older session]
 * @return {[string]} text
 */
function notifyEmailText(email) {
	return email ? t("Email goes to {email}; it must be verified.", { email }) : t("Email goes to the address you sign in with; it must be verified.");
}

/**
 * @description Saves the ticked switch as soon as it changes (PUT /api/user/settings/notify), only that field. A refusal puts the box back
 */
async function handleSaveNotify(e) {
	const box = e.target;
	const field = box.dataset.field;
	const checked = box.checked;
	box.disabled = true; // ONE SAVE AT A TIME FOR THIS BOX
	notifySettingNote.textContent = "";
	const response = await request(NOTIFY_URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: checked }) });
	if (response?.status === 200) {
		box.checked = typeof response.settings?.[field] === "boolean" ? response.settings[field] : checked;
		notifySettingNote.textContent = t("Saved.");
	} else {
		box.checked = !checked;
		notifySettingNote.textContent = response?.status === 429 ? t("Too many changes. Try again in a few minutes.") : response?.status === 400 && response.message ? tm(response.message) : t("Couldn't save. Try again");
	}
	box.disabled = false;
}

/**
 * @description Draws this device's row from its push state: a Turn on / Turn off button, the browser's block or iOS's Add to Home Screen line, or nothing
 * @param  {[string]} state [pushState(): "unsupported" | "ios-install" | "denied" | "off" | "on"]
 */
function showDevice(state) {
	const text = state === "denied" ? t("Notifications are blocked for this site. Allow them in your browser's site settings, then reload this page.")
		: state === "ios-install" ? t("Add this site to your Home Screen to get notifications: Share, then Add to Home Screen.") : "";
	notifyDevice.hidden = state === "unsupported"; // THE PUSH SWITCHES STILL SAVE, FOR THE PLAYER'S OTHER DEVICES
	notifyDeviceBtn.hidden = state !== "on" && state !== "off";
	notifyDeviceBtn.dataset.state = state;
	notifyDeviceBtn.textContent = state === "on" ? t("Turn off on this device") : t("Turn on notifications on this device");
	notifyDeviceText.hidden = !text;
	notifyDeviceText.textContent = text;
}

/**
 * @description Turns push on or off for this device, then redraws the row. turnOnPush() is called before anything is awaited: the browser only asks permission inside the click
 */
async function handleDevice() {
	const turningOff = notifyDeviceBtn.dataset.state === "on";
	const changing = turningOff ? turnOffPush() : turnOnPush();
	notifyDeviceBtn.disabled = true;
	notifyDeviceNote.textContent = "";
	const state = await changing.catch(() => notifyDeviceBtn.dataset.state);
	showDevice(state);
	notifyDeviceNote.textContent = state === "on" ? (turningOff ? t("Couldn't turn them off. Try again") : t("On for this device.")) : state === "off" ? (turningOff ? t("Off for this device.") : t("Couldn't turn them on. Try again")) : "";
	notifyDeviceBtn.disabled = false;
}

/* ---------------------------------------------------------------- */
// Blocked Players
/* ---------------------------------------------------------------- */
/**
 * @description Lists the blocked players from GET /api/user/friends (blocked: [{ username }]), each with Unblock
 * @param  {[Promise]} answer [optional: the one the page sent on load; after an unblock it asks again]
 */
async function loadBlocked(answer = getFriends(USER_URL)) {
	const friends = await answer;
	if (friends?.status != 200) {
		noBlocked.innerText = t("Couldn't load your blocked players. Try again.");
		noBlocked.hidden = false; // IT'S HIDDEN WHILE THE LIST HAS NAMES
		return;
	}
	const blocked = friends.blocked || [];
	const rows = blocked.map(function (player) {
		const listElement = document.createElement("li");
		const name = document.createElement("span");
		const unblock = document.createElement("button");
		name.innerText = player.username;
		unblock.className = "btn btnLine";
		unblock.type = "button";
		unblock.innerText = t("Unblock");
		unblock.setAttribute("aria-label", t("Unblock {name}", { name: player.username }));
		unblock.addEventListener("click", () => handleUnblock(player.username, unblock));
		listElement.append(name, unblock);
		return listElement;
	});
	blockedList.replaceChildren(...rows);
	noBlocked.hidden = blocked.length > 0;
	if (!blocked.length) { noBlocked.innerText = t("You haven't blocked anyone."); }
}

/**
 * @description Unblocks a player (POST /api/user/friends/unblock), then redraws the list
 * @param  {[string]} username [the blocked player's username]
 * @param  {[object]} button [their Unblock button, disabled while it sends]
 */
async function handleUnblock(username, button) {
	button.disabled = true;
	blockedNote.innerText = "";
	const response = await friendAction(USER_URL, "unblock", username);
	if (response?.status != 200) {
		button.disabled = false;
		return blockedNote.innerText = tm(response?.message) || t("Couldn't reach the server. Try again.");
	}
	blockedNote.innerText = t("{name} is unblocked.", { name: username });
	button.closest("li").remove(); // GONE EVEN IF THE RELOAD BELOW FAILS
	await loadBlocked();
}

/* ---------------------------------------------------------------- */
// Delete My Account
/* ---------------------------------------------------------------- */
/**
 * @description First press warns, the second deletes (DELETE /api/user): the server deletes the Auth0 login, forfeits the open games,
 * cancels & declines the invites & deletes the user_db row. Then it signs out
 */
async function handleDeleteData(e) {
	e.preventDefault();
	e.stopPropagation();
	if (!confirmDelete) { // FIRST PRESS
		confirmDelete = true;
		deleteDataBtn.innerText = t("Press again to delete");
		deleteNote.innerText = t("This forfeits your open games and can't be undone.");
		setTimeout(function () { // 5 SECONDS TO PRESS AGAIN, LIKE THE GAME'S FORFEIT
			if (!confirmDelete) { return; }
			confirmDelete = false;
			deleteDataBtn.innerText = t("Delete my account");
			deleteNote.innerText = "";
		}, 5000);
		return;
	}
	confirmDelete = false;
	deleteDataBtn.disabled = true;
	deleteNote.innerText = t("Deleting...");
	const response = await deleteUserData(USER_URL);
	if (response?.status != 200) {
		deleteDataBtn.disabled = false;
		deleteDataBtn.innerText = t("Delete my account");
		return deleteNote.innerText = t("Couldn't delete your account. Try again");
	}
	await removeThisDevice(); // THE NEXT PLAYER ON THIS DEVICE DOESN'T GET THIS ACCOUNT'S PUSH, 2 SECONDS AT MOST
	auth.logout(); // POST /api/auth/logout, THEN THE GUEST PAGE
}
