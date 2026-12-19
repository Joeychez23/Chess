/*
 *  index.js  --  chess frontend
 *	Settings Page (/settings, signed in)
 *	Five groups that fold (<details>): Board (the theme, gameplay/themes, & Chess Cards' piece statuses, cards/statusPref.js),
 *	Play (Home's default bot, your colour vs the AI & vs a friend, chat in friend games), Notifications (email & push switches per event,
 *	& this device's push on or off, notify/push.js), Account (the username: what friends see, Home sends a player who has none here first;
 *	the email you sign in with, games finished, Sign out) and People & data (Friends, Blocked players with Unblock, Closed games,
 *	Delete my account: deletes the Auth0 login, forfeits & cancels everything, deletes the user_db row & frees the username, then signs out).
 *	Every setting saves as soon as it changes (autosave.js) but the username (Save, or Enter). Beside the groups, "Your table" (preview.js)
 *	shows what the settings do; under 1024px a small board beside the title does
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

import "../../../css/nav.css"; // MENU (3 LINES, TOP RIGHT), COLORS & FONTS
import "../../../css/home.css"; // THE PAGE, ITS TITLE & LEAD, THE BUTTONS
import "../../../css/settings.css"; // THE GROUPS & "YOUR TABLE"
require("../utils/reportErrors.js").startErrorReports(); // BEFORE THE OTHER MODULES RUN, SO THEIR ERRORS ARE REPORTED TOO (#194)
require("../../gameplay/themes/index.js").applySiteTheme(); // THE SITE'S COLOURS BEFORE ANYTHING IS DRAWN (#153)
const { startSession, signedIn, playerIdOf } = require("../utils/sitePage.js"); // THE SESSION CHECK, THE LOGIN REDIRECT & THE BAR'S PROFILE LINK
const { fillSiteBar } = require("../utils/siteBarSession.js"); // THE BAR'S PROFILE LINK, ONCE THE SESSION IS KNOWN
const { t, tm, startLanguage, syncLanguage } = require("../../i18n/index.js");
const { getUserGameData, saveSettings, saveUsername, saveUserSetting, saveLanguage, saveTheme, deleteUserData, getFriends, friendAction } = require("../../gameplay/validate/index.js");
const { startNav, startDropdowns, startLogoutButtons, loadLevels, showPageWhenDrawn } = require("../utils/index.js");
const { THEMES, readTheme, storeTheme, syncTheme, applySiteTheme } = require("../../gameplay/themes/index.js");
const { pushState, turnOnPush, turnOffPush, removeThisDevice } = require("../../notify/push.js"); // THIS DEVICE'S PUSH: PERMISSION, THE WORKER & THE SUBSCRIPTION
const { saveOnChange } = require("./autosave.js"); // EACH SETTING SAVES AS IT CHANGES, WITH "SAVED" OR WHY NOT BY THE FIELD
const { showTable, drawTable } = require("./preview.js"); // "YOUR TABLE", THE SMALL BOARD BESIDE THE TITLE & THE GROUPS' ONE-LINE SUMMARIES

const CHESS_URL = "/api/chess"; // CHESS ROUTES (server/routes/api/chessRoutes.js), THE GAME LISTS & SAVED SETTINGS
const USER_URL = "/api/user"; // USER ROUTES (server/routes/api/userRoutes.js), SAVE THE USERNAME & SETTINGS, DELETE MY ACCOUNT
const NOTIFY_URL = `${USER_URL}/settings/notify`; // PUT ONE OF THE SIX SWITCHES, e.g. { email_turn: true } -> { status, settings, message }
const WIDE = "(min-width: 1024px)"; // "YOUR TABLE" BESIDE THE GROUPS (settings.css); NARROWER, THE GROUPS FOLD

const settingsTitle = document.getElementById("settingsTitle"); // "SETTINGS", OR "PICK A USERNAME" WHEN HOME SENT THEM HERE
const settingsLead = document.getElementById("settingsLead"); // "SIGNED IN AS EMAIL. CHANGES SAVE AS YOU MAKE THEM..."
const groups = document.querySelectorAll("details.group"); // BOARD, PLAY, NOTIFICATIONS, ACCOUNT, PEOPLE & DATA
const boardGroup = document.getElementById("boardGroup"); // THE ONE LEFT OPEN UNDER 1024PX
const accountGroup = document.getElementById("accountGroup"); // OPEN INSTEAD ON THE FIRST VISIT (NO USERNAME YET)
const themeTiles = document.getElementById("themeTiles"); // BOARD: ONE RADIO TILE PER THEME, FILLED HERE
const themeNote = document.getElementById("themeNote"); // "SAVED", OR WHY IT WASN'T KEPT
const statusField = document.getElementById("statusField"); // BOARD: PIECE STATUSES, EFFECTS OR BADGES
const uxNote = document.getElementById("uxNote");
const aiLevelSelect = document.getElementById("aiLevel"); // PLAY: FILLED FROM THE SERVER'S LEVELS
const aiLevelNote = document.getElementById("aiLevelNote");
const aiColorField = document.getElementById("aiColorField"); // PLAY: ALTERNATE, RANDOM, WHITE OR BLACK VS THE AI
const aiColorNote = document.getElementById("aiColorNote");
const friendColorField = document.getElementById("friendColorField"); // PLAY: ALTERNATE, RANDOM, WHITE OR BLACK VS A FRIEND
const friendColorNote = document.getElementById("friendColorNote");
const chatField = document.getElementById("chatField"); // PLAY: CHAT ON, QUICK OR OFF
const chatSettingNote = document.getElementById("chatSettingNote");
const notifyBoxes = document.querySelectorAll("#notifyBox input[type=checkbox]"); // NOTIFICATIONS: ONE PER EVENT & CHANNEL, data-field IS THE SETTING
const notifySettingNote = document.getElementById("notifySettingNote");
const notifyEmail = document.getElementById("notifyEmail"); // "EMAIL GOES TO EMAIL; IT MUST BE VERIFIED"
const notifyDevice = document.getElementById("notifyDevice"); // THIS DEVICE'S ROW, HIDDEN WHEN THE BROWSER CAN'T DO PUSH
const notifyDeviceText = document.getElementById("notifyDeviceText"); // BLOCKED IN THE BROWSER, OR ADD TO HOME SCREEN (iOS)
const notifyDeviceBtn = document.getElementById("notifyDeviceBtn"); // TURN ON / TURN OFF ON THIS DEVICE
const notifyDeviceNote = document.getElementById("notifyDeviceNote"); // WHY IT DIDN'T CHANGE
const usernameForm = document.getElementById("usernameForm"); // ACCOUNT: THE NAME & SAVE, THE ONE SETTING THAT WAITS FOR A PRESS
const usernameInput = document.getElementById("usernameInput");
const saveUsernameBtn = document.getElementById("saveUsername");
const usernameNote = document.getElementById("usernameNote"); // "SAVED", OR WHY IT WASN'T (TAKEN, RESERVED, NOT 3 - 20 LETTERS)
const accountEmail = document.getElementById("accountEmail"); // ACCOUNT: THE EMAIL YOU SIGN IN WITH
const gamesFinished = document.getElementById("gamesFinished"); // ACCOUNT: "GAMES FINISHED // 3"
const noBlocked = document.getElementById("noBlocked"); // "LOADING...", "YOU HAVEN'T BLOCKED ANYONE" OR THE NO-ANSWER TEXT
const blockedList = document.getElementById("blockedList"); // ONE ROW PER BLOCKED NAME, EACH WITH UNBLOCK
const blockedNote = document.getElementById("blockedNote"); // WHY AN UNBLOCK DIDN'T GO THROUGH
const deleteDataBtn = document.getElementById("deleteData");
const deleteNote = document.getElementById("deleteNote"); // "PRESS AGAIN TO DELETE", OR WHY IT DIDN'T

const { auth, sessionCheck } = startSession(); // STARTS CHECKING THE SESSION NOW INSTEAD OF AFTER THE PAGE LOADS

let USERNAME = null; // THE PLAYER'S SAVED USERNAME, null UNTIL THEY PICK ONE
let EMAIL = null; // THE SESSION'S EMAIL, FOR THE ACCOUNT SUMMARY
let LEVELS = null; // GET /levels: THE BOTS, FOR "YOUR TABLE"
let BLOCKED_COUNT = null; // null WHILE THE BLOCKED LIST LOADS
let themeKept = true; // DID THIS DEVICE KEEP THE LAST PICKED THEME (storeTheme)
let startNote = aiLevelNote; // THE NOTE OF THE START SETTING CHANGED LAST: THE THREE SAVE AS ONE
let confirmDelete = false; // DELETE MY ACCOUNT NEEDS A SECOND PRESS

startLanguage(); // THE PAGE'S OWN TEXT, BEFORE ANY SCRIPT WRITES SOME
startNav(); // THE MENU ONLY: NO .box TO STEP BETWEEN, SO THE BROWSER'S OWN KEYS (TAB, A RADIO GROUP'S ARROWS, SCROLLING) STAY
startDropdowns(); // ENTER OPENS A DROPDOWN, A NATIVE <select> CAN'T BE OPENED BY A SCRIPT IN SAFARI
startLogoutButtons(auth); // LOGOUT IN THE MENU & SIGN OUT ARE A POST (#332)
usernameForm.addEventListener("submit", handleSaveUsername); // SAVE BUTTON & ENTER IN THE FIELD
notifyDeviceBtn.addEventListener("click", handleDevice);
deleteDataBtn.addEventListener("click", handleDeleteData);

showThemes();
const SAVES = startSaving();
startSettings();

/* ---------------------------------------------------------------- */
// Start Settings
/* ---------------------------------------------------------------- */
/**
 * @description Gets the player, then fills the username, the account group & the settings from the server. Shows the page once they're in (showPageWhenDrawn)
 */
async function startSettings() {
	const sessionUser = await sessionCheck;
	if (!signedIn(sessionUser, auth, "/settings")) { return; } // THE SERVER ONLY SENDS THIS PAGE TO SIGNED IN PLAYERS, THIS CATCHES A SESSION THAT ENDED SINCE
	const playerId = playerIdOf(sessionUser);
	USERNAME = sessionUser.username;
	EMAIL = sessionUser.email || null;
	if (EMAIL) {
		settingsLead.textContent = t("Signed in as {email}. Changes save as you make them; the table shows what they do.", { email: EMAIL });
		accountEmail.innerText = EMAIL;
	}
	foldGroups(!USERNAME); // BEFORE THE FIRST VISIT'S SCROLL TO ACCOUNT: THE GROUPS ABOVE IT FOLD FIRST, OR THE SCROLL LANDS SHORT ON A PHONE
	showUsername(sessionUser.screenname);
	notifyEmail.textContent = notifyEmailText(sessionUser.email);
	showState();
	const levelsLoaded = loadLevels(CHESS_URL, aiLevelSelect).then(levelsIn);
	const settingsLoaded = loadSettings(playerId, levelsLoaded).then(markSaved);
	showPageWhenDrawn([levelsLoaded, settingsLoaded, loadBlocked(), pushState().then(showDevice)]);
}

/**
 * @description Puts the saved settings in the controls & the games finished in the account group. A player who hasn't played yet has no row, the controls keep their defaults
 * @param  {[string]} playerId [auth0 user id without "auth0|"]
 * @param  {[object]} levelsLoaded [loadLevels() promise, the level is picked once its options are there]
 */
async function loadSettings(playerId, levelsLoaded) {
	const gameData = await getUserGameData(CHESS_URL, playerId); // GET /api/chess/user/:userId: settings & games_finished
	await levelsLoaded;
	if (gameData?.status != 200) { return; } // NO ROW YET
	SAVES.forEach((save) => { if (save.read() === save.markup) { save.touched = false; } }); // A CHANGE REFUSED & PUT BACK ISN'T ONE: THE ACCOUNT'S VALUE SHOWS & IS THE SAVED ONE
	const changed = SAVES.filter((save) => save.touched).map((save) => [save, save.read()]); // A SLOW LOAD (THE PAGE SHOWS AFTER 8s ANYWAY) KEEPS WHAT THE PLAYER CHANGED MEANWHILE
	syncLanguage(gameData.settings.language, (code) => saveLanguage(USER_URL, code)); // THE ACCOUNT'S LANGUAGE (EMAILS & PUSH) FOLLOWS THIS DEVICE'S CHOICE
	gamesFinished.innerText = t("Games finished // {count}", { count: gameData.games_finished });
	aiLevelSelect.value = `${gameData.settings.ai_level}`;
	setRadio("ai_color", gameData.settings.ai_color);
	setRadio("friend_color", gameData.settings.friend_color);
	setRadio("status_display", gameData.settings.status_display === "badges" ? "badges" : "effects"); // AN OLDER SERVER SENDS NONE: THE DEFAULT
	setRadio("chat", chatValue(gameData.settings.chat));
	showNotify(notifyBoxes, gameData.settings);
	changed.forEach(([save, value]) => save.write(value));
	if (SAVES.theme?.touched) { return; } // A THEME PICKED ALREADY IS ON ITS WAY TO THE ACCOUNT: THE SYNC WOULD SEND IT TWICE
	syncTheme(gameData.settings.theme, (theme) => saveTheme(USER_URL, theme)); // A NEW DEVICE TAKES THE ACCOUNT'S THEME AT ONCE (BEFORE ITS FIRST await); THE PAGE DOESN'T WAIT FOR THE ACCOUNT SAVE
	const theme = readTheme();
	if (checkedValue("theme") !== theme) { // THE SYNC GAVE THIS DEVICE THE ACCOUNT'S THEME
		setRadio("theme", theme);
		applySiteTheme();
		drawTable(theme);
	}
}

/**
 * @description The bots are in: keeps them for "Your table", & the list's default fills the start settings' markup & saved value (no options, so "",
 * when startSaving() ran), so a start change refused & put back before the load still reads as no change
 * @param  {[object]} levels [loadLevels()'s answer, undefined when it has none]
 */
function levelsIn(levels) {
	LEVELS = levels;
	const fill = (value) => { const settings = JSON.parse(value); return JSON.stringify({ ...settings, ai_level: settings.ai_level || aiLevelSelect.value }); };
	SAVES.start.markup = fill(SAVES.start.markup);
	SAVES.start.setSaved(fill(SAVES.start.saved()));
}

/**
 * @description The settings as loaded are the saved ones: a change saves only what differs. Then "Your table" shows them.
 * One the player changed before the load keeps its own saved value, so its save still goes
 */
function markSaved() {
	SAVES.filter((save) => !save.touched).forEach((save) => save.setSaved(save.read()));
	showState();
}

/**
 * @description The chat setting's radio for a saved chat setting
 * @param  {[string]} chat [settings.chat: "on", "quick" or "off"; an older server sends none]
 * @return {[string]} value ["quick" or "off" as saved, anything else "on" (the default)]
 */
function chatValue(chat) {
	return chat === "quick" || chat === "off" ? chat : "on";
}

/* ---------------------------------------------------------------- */
// Groups & Radios
/* ---------------------------------------------------------------- */
/**
 * @description Under 1024px the groups fold so the page fits: only Board stays open, or Account on the first visit (no username yet).
 * 1024px & up they all stay open, as the markup has them
 * @param  {[boolean]} firstRun [true: Home sent them here to pick a username]
 */
function foldGroups(firstRun) {
	if (window.matchMedia(WIDE).matches) { return; }
	const open = firstRun ? accountGroup : boardGroup;
	groups.forEach((group) => group.open = group === open);
}

/**
 * @description The value of a radio group's checked radio
 * @param  {[string]} name [the radios' name, e.g. "ai_color"]
 * @return {[string]} value ["" when none is checked]
 */
function checkedValue(name) {
	return [...document.getElementsByName(name)].find((radio) => radio.checked)?.value ?? "";
}

/**
 * @description Checks a radio group's radio with this value. A value it doesn't offer (a newer server's) leaves the group as it is
 * @param  {[string]} name [the radios' name]
 * @param  {[string]} value [the radio's value]
 */
function setRadio(name, value) {
	const radios = [...document.getElementsByName(name)];
	if (!radios.some((radio) => radio.value === value)) { return; }
	radios.forEach((radio) => radio.checked = radio.value === value);
}

/* ---------------------------------------------------------------- */
// Your Table
/* ---------------------------------------------------------------- */
/**
 * @description What the controls say now, for "Your table", the small board beside the title & the groups' summaries (preview.js showTable)
 * @return {[object]} state [{ theme, themeLabel, bot, aiColor, friendColor, chat, statusDisplay, notify, username, email, blockedCount }]
 */
function tableState() {
	const theme = checkedValue("theme") || readTheme();
	const level = LEVELS?.levels?.find((option) => `${option.level}` === aiLevelSelect.value);
	return {
		theme,
		themeLabel: THEMES.find((listed) => listed.id === theme)?.label || theme, // ENGLISH: preview.js TRANSLATES IT
		bot: level ? { name: level.name, elo: level.elo, avatar: level.avatar ? `${process.env.CHESS_ASSETS_URL}/${level.avatar}` : null } : null,
		aiColor: checkedValue("ai_color"),
		friendColor: checkedValue("friend_color"),
		chat: checkedValue("chat"),
		statusDisplay: checkedValue("status_display"),
		notify: Object.fromEntries([...notifyBoxes].map((box) => [box.dataset.field, box.checked])),
		username: USERNAME || "",
		email: EMAIL || "",
		blockedCount: BLOCKED_COUNT
	};
}

/**
 * @description Redraws "Your table", the theme's name under the board beside the title & the summaries from the controls
 */
function showState() {
	showTable(tableState());
}

/* ---------------------------------------------------------------- */
// Saving
/* ---------------------------------------------------------------- */
/**
 * @description Saves each setting as it changes (autosave.js): the theme, the piece statuses, the start settings (bot & both colours, one request),
 * chat & each notification switch. Every change & every answer redraws "Your table"
 * @return {[array]} saves [each saveOnChange()'s { changed, setSaved, saved } with its read(), write() & touched (changed before the load?), so the loaded values
 * can be marked saved; saves.theme & saves.start are the theme's & the start settings']
 */
function startSaving() {
	const saves = [];
	const save = (options) => {
		const autosave = saveOnChange({ onSettled: showState, ...options });
		const saver = { ...autosave, read: options.read, write: options.write, touched: false, markup: options.read() }; // markup: THE VALUE BEFORE THE LOAD
		saver.changed = () => { saver.touched = true; autosave.changed(); };
		saver.setSaved(options.read()); // THE MARKUP'S VALUES UNTIL THE LOAD: A REFUSAL BEFORE IT PUTS THOSE BACK, NOT null
		saves.push(saver);
		return saver;
	};
	const retry = (response) => response?.status == 429 ? t("Too many changes. Try again in a few minutes.") : t("Couldn't save. Try again");

	const theme = save({
		read: () => checkedValue("theme"),
		write: (value) => setRadio("theme", value),
		send: sendTheme,
		note: () => themeNote,
		wait: 600, // ARROW KEYS ACROSS THE TILES SEND ONCE, NOT A REQUEST A STEP INTO THE SERVER'S RATE LIMIT; THE PAGE RECOLOURS AT ONCE BELOW
		revert: false, // THIS DEVICE KEEPS THE THEME PICKED EVEN IF THE ACCOUNT REFUSES IT
		refused: (response) => response?.storageBlocked ? t("This browser can't keep it (storage is blocked).")
			: response?.status == 429 ? t("Too many changes. Try again in a few minutes.")
			: t("Saved on this device. Couldn't save it to your account. Try again.")
	});
	saves.theme = theme;
	themeTiles.addEventListener("change", () => {
		const picked = checkedValue("theme");
		themeKept = storeTheme(picked);
		applySiteTheme(); // THE PAGE RECOLOURS AT ONCE, THE ACCOUNT SAVE FOLLOWS
		drawTable(picked);
		theme.changed();
		showState();
	});

	const status = save({
		read: () => checkedValue("status_display"),
		write: (value) => setRadio("status_display", value),
		send: (value) => saveUserSetting(`${USER_URL}/settings/status-display`, { status_display: value }),
		note: () => uxNote,
		wait: 800, // QUICK FLIPS SEND ONCE: THE SERVER TAKES ONE EVERY 5 MINUTES
		refused: (response) => response?.status == 429 ? t("Changed in the last 5 minutes (here or in a game). It can be saved again in 5 minutes.") : t("Couldn't save. Try again") // 429: ONE BUCKET WITH THE IN-GAME TOGGLE, A RETRY FAILS TOO (REVIEW m2)
	});
	statusField.addEventListener("change", () => { status.changed(); showState(); });

	const start = save({
		read: () => JSON.stringify({ ai_level: aiLevelSelect.value, ai_color: checkedValue("ai_color"), friend_color: checkedValue("friend_color") }),
		write: (value) => {
			const settings = JSON.parse(value);
			if (settings.ai_level) { aiLevelSelect.value = settings.ai_level; } // "" BEFORE THE LEVELS LOAD: A REFUSAL THEN MUSTN'T BLANK THE DROPDOWN
			setRadio("ai_color", settings.ai_color);
			setRadio("friend_color", settings.friend_color);
		},
		send: (value) => saveSettings(USER_URL, JSON.parse(value)), // PUT /api/user/settings TAKES THE THREE TOGETHER
		note: () => startNote,
		wait: 500, // A BOT & A COLOUR PICKED TOGETHER GO AS ONE REQUEST
		refused: () => t("Couldn't save. Try again")
	});
	saves.start = start;
	[[aiLevelSelect, aiLevelNote], [aiColorField, aiColorNote], [friendColorField, friendColorNote]].forEach(([field, note]) => field.addEventListener("change", () => {
		startNote = note;
		start.changed();
		showState();
	}));

	const chat = save({
		read: () => checkedValue("chat"),
		write: (value) => setRadio("chat", value),
		send: (value) => saveUserSetting(`${USER_URL}/settings/chat`, { chat: value }),
		accept: (response, value) => chatValue(response.settings?.chat ?? value),
		note: () => chatSettingNote,
		refused: retry
	});
	chatField.addEventListener("change", () => { chat.changed(); showState(); });

	notifyBoxes.forEach((box) => {
		const field = box.dataset.field;
		const notify = save({
			read: () => `${box.checked}`,
			write: (value) => box.checked = value === "true",
			send: (value) => saveUserSetting(NOTIFY_URL, { [field]: value === "true" }), // ONLY THIS SWITCH
			accept: (response, value) => typeof response.settings?.[field] === "boolean" ? `${response.settings[field]}` : value,
			note: () => notifySettingNote,
			refused: (response) => t("{setting}: {reason}", { // SIX SWITCHES SHARE ONE NOTE: IT NAMES THE ONE THAT DIDN'T SAVE
				setting: box.getAttribute("aria-label"),
				reason: response?.status === 400 && response.message ? tm(response.message) : retry(response)
			})
		});
		// NEVER DISABLED WHILE IT SAVES (A DISABLED BOX DROPS KEYBOARD FOCUS): autosave.js SENDS ONE REQUEST AT A TIME & SAVES A CHANGE MADE DURING IT AFTERWARDS
		box.addEventListener("change", () => { notify.changed(); showState(); });
	});
	return saves;
}

/* ---------------------------------------------------------------- */
// Username
/* ---------------------------------------------------------------- */
/**
 * @description Fills the username with the saved one. A player without one (Home sent them here) gets one made from their Auth0 screenname,
 * & the page asks them to pick: the Account group open & in view, the field focused
 * @param  {[string]} screenname [Auth0 user_metadata.screenname, "" when they have none]
 */
function showUsername(screenname) {
	if (USERNAME) { return usernameInput.value = USERNAME; }
	usernameInput.value = suggestUsername(screenname);
	settingsTitle.innerText = t("Pick a username");
	settingsLead.innerText = t("Friends see it on your invites and games. Save it to start playing. You can change it here later.");
	accountGroup.open = true;
	accountGroup.scrollIntoView({ block: "start" });
	usernameInput.focus({ preventScroll: true }); // THE GROUP'S TITLE STAYS IN VIEW ABOVE IT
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
	fillSiteBar({ username: USERNAME }); // THE BAR'S PROFILE LINK FOLLOWS THE NEW NAME
	showState(); // THE ACCOUNT SUMMARY TOO
	if (firstName) { // HOME LETS THEM IN NOW
		usernameNote.innerText = t("Saved. Going Home...");
		return window.location.href = "/";
	}
	saveUsernameBtn.disabled = false;
	usernameNote.innerText = t("Saved. New invites and rematches show it."); // NOT THE NAME ITSELF, THE NOTE IS IN CAPITALS
}

/* ---------------------------------------------------------------- */
// Theme
/* ---------------------------------------------------------------- */
/**
 * @description Fills the Board group's theme tiles from the listed themes, on this device's choice, & draws "Your table" in it
 */
function showThemes() {
	const tiles = THEMES.map(function (theme) {
		const tile = document.createElement("label");
		const radio = document.createElement("input");
		const swatch = document.createElement("span");
		const name = document.createElement("span");
		tile.className = "themeTile";
		tile.dataset.themeId = theme.id; // settings.css COLOURS THE SWATCH PER THEME
		radio.type = "radio";
		radio.name = "theme";
		radio.value = theme.id;
		swatch.className = "swatch";
		swatch.setAttribute("aria-hidden", "true");
		swatch.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
		name.textContent = t(theme.label);
		tile.append(radio, swatch, name);
		return tile;
	});
	themeTiles.replaceChildren(...tiles);
	const theme = readTheme();
	setRadio("theme", theme);
	drawTable(theme);
}

/**
 * @description The theme's autosave send: the account save, said as refused when this device couldn't keep the theme (storage blocked)
 * @param  {[string]} theme [a theme id]
 * @return {[Promise]} response [saveTheme()'s, or { status: 0, storageBlocked: true }]
 */
async function sendTheme(theme) {
	const kept = themeKept; // THIS PICK'S, NOT ONE MADE WHILE IT SENDS
	const response = await saveTheme(USER_URL, theme); // THE ACCOUNT SAVE STILL GOES
	return kept ? response : { status: 0, storageBlocked: true };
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
 * @description Lists the blocked players from GET /api/user/friends (blocked: [{ username } | { username: null, ref }]), each with Unblock.
 * One without a username shows as Player & is unblocked by its ref
 */
async function loadBlocked() {
	const friends = await getFriends(USER_URL);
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
		const shown = player.username || t("Player");
		name.innerText = shown;
		unblock.className = "btn btnLine";
		unblock.type = "button";
		unblock.innerText = t("Unblock");
		unblock.setAttribute("aria-label", t("Unblock {name}", { name: shown }));
		unblock.addEventListener("click", () => handleUnblock(player, unblock));
		listElement.append(name, unblock);
		return listElement;
	});
	blockedList.replaceChildren(...rows);
	noBlocked.hidden = blocked.length > 0;
	if (!blocked.length) { noBlocked.innerText = t("You haven't blocked anyone."); }
	BLOCKED_COUNT = blocked.length;
	showState(); // THE PEOPLE & DATA SUMMARY
}

/**
 * @description Unblocks a player (POST /api/user/friends/unblock), then redraws the list. Focus goes to the next Unblock, or the note when none are left
 * @param  {[object]} player [the blocked player, { username } | { username: null, ref }]
 * @param  {[object]} button [their Unblock button, disabled while it sends]
 */
async function handleUnblock(player, button) {
	button.disabled = true;
	blockedNote.innerText = "";
	const response = await friendAction(USER_URL, "unblock", player.username || undefined, player.ref);
	const lost = () => !document.activeElement || document.activeElement === document.body; // THE PLAYER HASN'T MOVED ON: DISABLED OR REMOVED, THE BUTTON DROPPED FOCUS
	if (response?.status != 200) {
		button.disabled = false;
		if (lost()) { button.focus(); }
		return blockedNote.innerText = tm(response?.message) || t("Couldn't reach the server. Try again.");
	}
	blockedNote.innerText = t("{name} is unblocked.", { name: player.username || t("Player") });
	const row = [...blockedList.children].indexOf(button.closest("li"));
	button.closest("li").remove(); // GONE EVEN IF THE RELOAD BELOW FAILS
	BLOCKED_COUNT = Math.max(0, BLOCKED_COUNT - 1); // THE PEOPLE & DATA SUMMARY TOO
	showState();
	await loadBlocked();
	if (lost()) { // THE NEXT ROW'S UNBLOCK (THE LAST ROW'S WHEN IT WAS THE LAST), OR THE NOTE WHEN NONE ARE LEFT
		const buttons = blockedList.querySelectorAll("button");
		(buttons[Math.min(row, buttons.length - 1)] || blockedNote).focus();
	}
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
