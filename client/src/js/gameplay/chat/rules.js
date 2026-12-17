/*
 *  rules.js  --  chess frontend
 *	Chat Rules (#107 - #111)
 *	What the chat panel (chat/index.js) shows & lets the player send: muting, the unread count, the two players' chat settings,
 *	the message list & where the phone's sheet sits above the keyboard. No page state & no DOM, the client tests run it.
 *	A message is { color: "w" | "b", at: <epoch ms>, text }, never a player id
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
// A MESSAGE'S LENGTH, HOW MANY A GAME KEEPS (THE OLDEST GOES FIRST) & THE QUICK MESSAGES: THE SERVER'S OWN (ALREADY IN THE BOARD PAGES' BUNDLES THROUGH replay/positions.js)
const { CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, QUICK_MESSAGES } = require("../../../../../server/utils/games.js");
// ms BETWEEN ONE PLAYER'S MESSAGES, MESSAGES IN A WINDOW & HOW LONG THE SAME TEXT WAITS: THE SERVER'S FLOOD LIMITS (NO REQUIRES IN IT)
const { GAP_MS: SEND_GAP, WINDOW: SEND_WINDOW, REPEAT_MS } = require("../../../../../server/utils/chatLimits.js");
// THE SERVER'S FIRST CLEANING STEP (NO REQUIRES IN IT): A REPEAT & A MESSAGE'S LENGTH ARE CHECKED ON THE TEXT THE SERVER CHECKS
const { tidyChat } = require("../../../../../server/utils/chatTidy.js");
const CHAT_KEY_TIME = 25 * 24 * 60 * 60 * 1000; // A GAME'S localStorage KEYS GO AFTER THIS LONG (ms): THE GAME ITSELF EXPIRES 25 DAYS AFTER ITS LAST MOVE (data-service GAME_TTL)
const GROUP_GAP = 5 * 60 * 1000; // A PAUSE THIS LONG BETWEEN ONE PLAYER'S MESSAGES STARTS A NEW GROUP: THE NAME & TIME SHOW AGAIN (ms)
const CHAT_KEYS = ["chat-seen:", "chat-muted:"]; // THE KEYS' PREFIXES (+ GAME ID), chat/index.js

/* ---------------------------------------------------------------- */
// Messages
/* ---------------------------------------------------------------- */
/**
 * @description The messages the panel draws: muted, only the player's own
 * @param  {[array]} messages [the game's messages, oldest first]
 * @param  {[string]} myColor ["w" or "b"]
 * @param  {[boolean]} muted [the player muted this game's chat]
 * @return {[array]} messages
 */
function shown(messages, myColor, muted) {
	return muted ? messages.filter((message) => message.color === myColor) : messages;
}

/**
 * @description How many of the opponent's messages came after the newest one the player saw. None while muted
 * @param  {[array]} messages [oldest first]
 * @param  {[string]} myColor ["w" or "b"]
 * @param  {[boolean]} muted
 * @param  {[number]} seenAt [the time of the newest message seen (epoch ms), 0 = none]
 * @return {[number]} count
 */
function unread(messages, myColor, muted, seenAt) {
	if (muted) { return 0; }
	return messages.filter((message) => message.color !== myColor && message.at > seenAt).length;
}

/**
 * @description How long until the server's flood limits (server/utils/chatLimits.js) would take a message, so Send waits instead of being
 * refused. Counts this page's sends only: the server still refuses one from another tab
 * @param  {[array]} sent [this page's sent messages { at, text }, oldest first]
 * @param  {[string]} text [the message, "" for any. Compared tidied (server/utils/chatTidy.js): "gg " repeats "gg"]
 * @param  {[number]} now [epoch ms]
 * @return {[object]} { wait: ms, 0 = now, message: the server's own words, "" for the second between messages (Send just waits it out) }
 */
function sendWait(sent, text, now) {
	const last = sent[sent.length - 1];
	if (last && now - last.at < SEND_GAP) { return { wait: SEND_GAP - (now - last.at), message: "" }; }
	const recent = sent.filter((message) => now - message.at < SEND_WINDOW.ms);
	if (recent.length >= SEND_WINDOW.count) { return { wait: SEND_WINDOW.ms - (now - recent[recent.length - SEND_WINDOW.count].at), message: "Slow down" }; }
	if (text && last && tidyChat(last.text) === tidyChat(text) && now - last.at < REPEAT_MS) { return { wait: REPEAT_MS - (now - last.at), message: "You already said that" }; }
	return { wait: 0, message: "" };
}

/**
 * @description Is a message over the server's length? Counted in characters (code points) after tidying, as the server counts it, not in
 * UTF-16 units as an input's maxlength would (an emoji is two). Links that grow into [link] are left to the server
 * @param  {[string]} text [the message as typed]
 * @return {[boolean]}
 */
function tooLong(text) {
	return [...tidyChat(text)].length > CHAT_MAX_LENGTH;
}

/**
 * @description The sends kept in localStorage (chat/index.js SENT_KEY), read back for sendWait: only well formed entries, the newest
 * SEND_WINDOW.count, junk or another shape reads as none
 * @param  {[string]} stored [the key's value]
 * @return {[array]} sent [{ at, text }, oldest first]
 */
function parseSent(stored) {
	let list;
	try { list = JSON.parse(stored); } catch { return []; }
	if (!Array.isArray(list)) { return []; }
	return list.filter((entry) => Number.isFinite(entry?.at) && typeof entry.text === "string").slice(-SEND_WINDOW.count);
}

/**
 * @description One player's messages in a row make a group, the panel writes its name & time once. A pause of GROUP_GAP starts a new one
 * @param  {[array]} messages [the shown messages, oldest first]
 * @return {[array]} groups [{ color, at: its first message's time, messages }]
 */
function groupMessages(messages) {
	const groups = [];
	for (const message of messages) {
		const last = groups[groups.length - 1];
		if (last && last.color === message.color && message.at - last.messages[last.messages.length - 1].at < GROUP_GAP) { last.messages.push(message); }
		else { groups.push({ color: message.color, at: message.at, messages: [message] }); }
	}
	return groups;
}

/**
 * @description A message from the socket or the fetch joins the list: one already there (the same color & time) is skipped,
 * only the newest CHAT_MAX_MESSAGES are kept. A new list, the old one is left as it was
 * @param  {[array]} messages [oldest first]
 * @param  {[object]} message [{ color, at, text }]
 * @return {[array]} messages
 */
function addMessage(messages, message) {
	if (messages.some((old) => old.color === message.color && old.at === message.at)) { return messages; }
	return [...messages, message].slice(-CHAT_MAX_MESSAGES);
}

/**
 * @description A message as its reader sees it: one of the quick messages in the reader's language (it is always sent in English),
 * anything else exactly as it was typed, never looked up
 * @param  {[string]} text [the message's text as the server sent it]
 * @param  {[function]} t [i18n/index.js t, passed in so this file stays pure]
 * @return {[string]} text
 */
function messageText(text, t) {
	return QUICK_MESSAGES.includes(text) ? t(text) : text;
}

/* ---------------------------------------------------------------- */
// Settings
/* ---------------------------------------------------------------- */
/**
 * @description What the player may send from the two chat settings ("on" | "quick" | "off"; theirs reads "off" while either
 * blocked the other). Free text needs both on, a quick message needs neither off. The note's {name} is the opponent's name
 * @param  {[string]} mine [the player's setting]
 * @param  {[string]} theirs [the opponent's]
 * @return {[object]} { text, quick, note } [note: "" when both are on]
 */
function canSend(mine, theirs) {
	if (mine === "off") { return { text: false, quick: false, note: "Your chat is off" }; }
	if (theirs === "off") { return { text: false, quick: false, note: "{name} has chat off" }; }
	if (mine === "quick") { return { text: false, quick: true, note: "Your chat is set to quick messages" }; }
	if (theirs === "quick") { return { text: false, quick: true, note: "{name} only takes quick messages" }; }
	return { text: true, quick: true, note: "" };
}

/**
 * @description Does a message from the socket ask for the chat settings again? One from the opponent while their setting reads
 * "off" or "quick": they turned it back on or unblocked the player, & the box stays off until the settings are fetched
 * @param  {[object]} message [{ color, at, text }]
 * @param  {[string]} myColor ["w" or "b"]
 * @param  {[string]} theirs [the opponent's setting as last fetched]
 * @return {[boolean]}
 */
function refetchOnMessage(message, myColor, theirs) {
	return message.color !== myColor && theirs !== "on";
}

/**
 * @description Which parts of the form are off. While a message waits for its ack the box stays on (it keeps focus & a phone's
 * keyboard stays up), only Send & the quick buttons wait
 * @param  {[object]} allowed [canSend()]
 * @param  {[boolean]} sending [a message is waiting for its ack]
 * @param  {[boolean]} waiting [the flood limits would refuse the next message yet (sendWait)]
 * @return {[object]} { input, send, quick } [true = disabled]
 */
function formDisabled(allowed, sending, waiting = false) {
	return { input: !allowed.text, send: sending || waiting || !allowed.text, quick: sending || waiting || !allowed.quick }; // WAITING (sendWait): THE BOX STAYS ON, THE KEYBOARD STAYS UP
}

/**
 * @description Does the play page start the chat? Only for the server's chat: true (a friend chess game, chat switched on), never
 * for a spectator or a replay. The page only asks when signed in
 * @param  {[object]} response [the game from the server]
 * @param  {[boolean]} watching [/watch/:gameId]
 * @param  {[boolean]} replay [/replay/:gameId]
 * @return {[boolean]}
 */
function chatStarts(response, watching, replay) {
	return response?.chat === true && !watching && !replay;
}

/* ---------------------------------------------------------------- */
// On Screen
/* ---------------------------------------------------------------- */
/**
 * @description Is the chat on screen (its messages count as seen)? The open sheet always is, even with the panel on the 3D monitor.
 * Otherwise its pane in a panel that's shown & not on the monitor: the selected tab's, or beside the moves whichever tab was last
 * selected when the panel has two columns (#moveList.twoColumns) & the chat has its tab
 * A hidden browser tab (document.hidden) shows nothing: messages that come then stay unread
 * @param  {[object]} state [{ hidden?, sheet, paneShown, panelShown, onMonitor, twoColumns?, chatTab? } (hidden, twoColumns & chatTab absent: false)]
 * @return {[boolean]}
 */
function chatOnScreen({ hidden, sheet, paneShown, panelShown, onMonitor, twoColumns, chatTab }) {
	return !hidden && Boolean(sheet || ((paneShown || (twoColumns && chatTab)) && panelShown && !onMonitor));
}

/* ---------------------------------------------------------------- */
// Storage
/* ---------------------------------------------------------------- */
/**
 * @description The chat's localStorage keys to remove: another game's seen or muted key whose time (epoch ms) is older than
 * CHAT_KEY_TIME, or isn't a time. Other keys & the current game's are kept
 * shortcut: a live game nobody opened for 25 days loses its seen time (its old messages count as unread again), store a last-opened time if that matters
 * @param  {[array]} entries [[key, value], every localStorage key]
 * @param  {[number]} now [Date.now()]
 * @param  {[string]} gameId [the current game, kept]
 * @return {[array]} keys
 */
function staleChatKeys(entries, now, gameId) {
	return entries.filter(function ([key, value]) {
		const prefix = CHAT_KEYS.find((start) => key.startsWith(start));
		if (!prefix || key === prefix + gameId) { return false; }
		const time = Number(value);
		return !Number.isFinite(time) || now - time > CHAT_KEY_TIME;
	}).map(([key]) => key);
}

/* ---------------------------------------------------------------- */
// Sheet
/* ---------------------------------------------------------------- */
/**
 * @description With no room next to the board the panel is a sheet along the page's bottom. A phone's keyboard shrinks the
 * visual viewport, not the page: the sheet is lifted by the part of the page under the visual viewport, so it sits on the keyboard
 * @param  {[number]} layoutHeight [the page's height, window.innerHeight]
 * @param  {[number]} viewportHeight [visualViewport.height]
 * @param  {[number]} viewportTop [visualViewport.offsetTop]
 * @return {[number]} bottom [CSS pixels, never below 0]
 */
function sheetBottom(layoutHeight, viewportHeight, viewportTop) {
	return Math.max(0, layoutHeight - viewportHeight - viewportTop);
}

/* ---------------------------------------------------------------- */
// Report
/* ---------------------------------------------------------------- */
/**
 * @description The line the chat shows after a report is sent: the server's "Reported. ..." when it gave one, else ours
 * @param  {[object]} response [POST /game/:gameId/report's answer, undefined when there was none]
 * @param  {[boolean]} blocked [the report also blocked the opponent]
 * @param  {[string]} name [the opponent's name]
 * @param  {[object]} words [{ t, tm }: the language's]
 * @return {[string]} note
 */
function reportNote(response, blocked, name, { t, tm }) {
	if (response?.status != 200) { return response?.message ? tm(response.message) : t("The report wasn't sent"); }
	const reported = /^Reported\. /.test(response.message || "");
	if (blocked && !reported) { return t("Report sent. You blocked {name}", { name }); }
	return reported ? tm(response.message) : t("Report sent");
}

module.exports = { QUICK_MESSAGES, CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, CHAT_KEY_TIME, GROUP_GAP, SEND_GAP, SEND_WINDOW, REPEAT_MS, shown, unread, sendWait, tooLong, parseSent, groupMessages, addMessage, messageText, canSend, refetchOnMessage, formDisabled, chatStarts, chatOnScreen, staleChatKeys, sheetBottom, reportNote };
