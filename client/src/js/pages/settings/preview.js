/*
 *  preview.js  --  chess frontend
 *	Settings "Your table" (/settings)
 *	What the settings do, shown beside the groups (1024px & up) or as a small board beside the title: the start position in the theme,
 *	Home's bot, your colours, chat & piece statuses, plus each group's one-line summary (shown while it's closed). index.js builds the state
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */

const { t, tn } = require("../../i18n/index.js");
const { drawBoardPicture, START_PICTURE_GAME } = require("../utils/boardPicture.js");

const COLOURS = { alternate: "Alternate", random: "Random", w: "White", b: "Black" };
const CHAT = { on: "On", quick: "Quick messages", off: "Off" };
const CHAT_SUM = { on: "chat on", quick: "quick chat", off: "chat off" };
const EVENTS = [["turn", "your turn"], ["invite", "invites"], ["deadline", "deadlines"]]; // [notify field suffix, summary word]

let drawToken = 0; // THE NEWEST BOARD, AN OLDER ONE THAT FINISHES LATE IS DROPPED
let failedAvatar = null; // THE AVATAR URL THAT DIDN'T LOAD: ITS src STAYS THE SAME, SO NO NEW error COMES TO HIDE IT AGAIN

/* ---------------------------------------------------------------- */
// Text
/* ---------------------------------------------------------------- */

/**
 * @description A colour setting as a word
 * @param  {[string]} value ["alternate", "random", "w" or "b"]
 * @return {[string]} text [t("Alternate"), t("Random"), t("White") or t("Black")]
 */
export function colourText(value) {
	return t(COLOURS[value] || COLOURS.alternate);
}

/**
 * @description The bot as "Ada · ≈1300" (the server's elo already carries its ≈ or +)
 * @param  {[object]} bot [{ name, elo }]
 * @return {[string]} text
 */
function botText(bot) {
	return `${bot.name} · ${bot.elo}`;
}

/**
 * @description Both colours in a few words: "alternate colours" when both alternate, else "AI white, friend random"
 * @param  {[object]} state [the page's state]
 * @return {[string]} text
 */
function coloursText(state) {
	if (state.aiColor === "alternate" && state.friendColor === "alternate") { return t("alternate colours"); }
	return t("AI {ai}, friend {friend}", { ai: colourText(state.aiColor).toLowerCase(), friend: colourText(state.friendColor).toLowerCase() });
}

/**
 * @description The events a channel is on for, e.g. "your turn, invites"
 * @param  {[object]} notify [the six switches]
 * @param  {[string]} channel ["email" or "push"]
 * @return {[string]} list ["" when none]
 */
function eventsOn(notify, channel) {
	return EVENTS.filter(([field]) => notify?.[`${channel}_${field}`]).map(([, word]) => t(word)).join(", ");
}

/**
 * @description One line per group, shown in its summary while it's closed
 * @param  {[object]} state [{ themeLabel, bot, aiColor, friendColor, chat, statusDisplay, notify, username, email, blockedCount }]
 * @return {[object]} lines [{ board, play, notify, account, people }]
 */
export function groupSummaries(state) {
	const push = eventsOn(state.notify, "push");
	const email = eventsOn(state.notify, "email");
	let notify;
	if (!push && !email) { notify = t("Off", null, "notify"); } // ITS OWN KEY: CHAT'S "Off" MAY READ DIFFERENTLY IN ANOTHER LANGUAGE
	else if (push === email) { notify = t("Email & push: {events}", { events: push }); }
	else { notify = [push && t("Push: {events}", { events: push }), email && t("Email: {events}", { events: email })].filter(Boolean).join(" · "); }
	let people = ""; // NOTHING WHILE THE BLOCKED LIST LOADS
	if (state.blockedCount === 0) { people = t("No one blocked"); }
	else if (state.blockedCount > 0) { people = tn("{count} blocked", "{count} blocked", state.blockedCount); } // PLURAL FORMS FOR SPANISH
	return {
		board: `${t(state.themeLabel)} · ${t(state.statusDisplay === "badges" ? "badges" : "effects")}`,
		play: [state.bot && botText(state.bot), coloursText(state), t(CHAT_SUM[state.chat] || CHAT_SUM.on)].filter(Boolean).join(" · "),
		notify,
		account: [state.username, state.email].filter(Boolean).join(" · "),
		people,
	};
}

/* ---------------------------------------------------------------- */
// Show
/* ---------------------------------------------------------------- */

/**
 * @description Sets an element's text by id, if the page has it
 * @param  {[string]} id [element id]
 * @param  {[string]} text [plain text, never read as HTML]
 */
function setText(id, text) {
	const el = document.getElementById(id);
	if (el) { el.textContent = text; }
}

/**
 * @description The bot chip: its avatar, or its initial when there's no avatar or it doesn't load (like gameplay/bots/say.js)
 * @param  {[object]} bot [{ name, elo, avatar (a full URL or null) }, or null while the levels load]
 */
function showBot(bot) {
	const avatar = document.getElementById("previewBotAvatar");
	const initial = document.getElementById("previewBotInitial");
	setText("previewBot", bot ? botText(bot) : "");
	if (!avatar || !initial) { return; }
	initial.textContent = bot ? bot.name[0] : "";
	avatar.onerror = () => { failedAvatar = avatar.dataset.asked; avatar.hidden = true; initial.hidden = false; }; // NO AVATAR ON S3 YET (OR IT DIDN'T LOAD): THE INITIAL, NOT A BROKEN IMAGE
	if (bot?.avatar && bot.avatar !== failedAvatar) {
		if (avatar.dataset.asked !== bot.avatar) { avatar.dataset.asked = bot.avatar; avatar.src = bot.avatar; } // COMPARED AS GIVEN: avatar.src IS THE BROWSER'S NORMALISED URL // THE SAME PICTURE ISN'T ASKED FOR AGAIN ON EVERY CHANGE
		avatar.hidden = false;
		initial.hidden = true;
	} else {
		avatar.hidden = true;
		initial.hidden = !bot;
	}
}

/**
 * @description Fills "Your table", the theme's name under the board beside the title & the five group summaries from the state
 * @param  {[object]} state [{ theme, themeLabel, bot, aiColor, friendColor, chat, statusDisplay, notify, username, email, blockedCount }]
 */
export function showTable(state) {
	const sums = groupSummaries(state);
	const theme = t(state.themeLabel);
	setText("previewTheme", theme);
	showBot(state.bot);
	setText("previewAiColor", colourText(state.aiColor));
	setText("previewFriendColor", colourText(state.friendColor));
	setText("previewChat", t(CHAT[state.chat] || CHAT.on));
	setText("previewStatus", t(state.statusDisplay === "badges" ? "Badges" : "Effects"));
	setText("titleTheme", theme);
	for (const group of ["board", "play", "notify", "account", "people"]) { setText(`${group}Sum`, sums[group]); }
}

/**
 * @description Draws the start position in a theme into a fresh canvas in #themePreview, unless a newer one was asked for meanwhile,
 * then copies it scaled into the board beside the title
 * @param  {[string]} theme [a listed theme id]
 */
export async function drawTable(theme) {
	const token = ++drawToken;
	const canvas = document.createElement("canvas");
	try { await drawBoardPicture(canvas, START_PICTURE_GAME, theme); } catch (err) { return console.log(err); } // AN IMAGE DIDN'T LOAD, THE OLD PICTURE STAYS
	if (token !== drawToken) { return; }
	document.getElementById("themePreview")?.replaceChildren(canvas);
	const small = document.getElementById("titleBoard");
	if (!small) { return; }
	try { // A SMALL BOARD THAT CAN'T DRAW KEEPS ITS OLD PICTURE, THE PANEL'S ONE IS ALREADY UP
		const context = small.getContext("2d");
		context.clearRect(0, 0, small.width, small.height);
		context.drawImage(canvas, 0, 0, small.width, small.height); // 880x720 INTO 168x138 (84PX SHOWN, SHARP AT 2X), NEAR THE SAME SHAPE
	} catch (err) { console.log(err); }
}
