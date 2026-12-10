/*
 *  index.js  --  chess frontend
 *	Chat (#107 - #111)
 *	The two players of a friend game chat in the move list panel's Chat tab (play.html #chatPane), or in a sheet along the page's bottom
 *	from the menu's Chat item when the panel has no room or is on the 3D monitor. pages/play/index.js starts it only when the game's
 *	payload says chat: true, so a spectator, a replay, an AI, a card or a guest game never has one.
 *	A message is drawn when the server sends it back on the socket ("chat"), the sender's own too, never when it's sent.
 *	Mute & the newest message seen live in this browser only (localStorage), the opponent is never told.
 *	Every message & name is written with textContent, never as HTML, & a link in one is never an anchor
 *
 */

/* ---------------------------------------------------------------- */
// Global
/* ---------------------------------------------------------------- */
const { QUICK_MESSAGES, SEND_WINDOW, shown, unread, sendWait, parseSent, groupMessages, canSend, refetchOnMessage, formDisabled, addMessage, staleChatKeys, sheetBottom, messageText } = require("./rules.js"); // WHAT'S SHOWN & WHAT MAY BE SENT
const { t, tn, tm, lang } = require("../../i18n/index.js"); // THE PLAYER'S LANGUAGE, tm: A SERVER MESSAGE. A NAME OR A TYPED MESSAGE IS NEVER LOOKED UP
const { request } = require("../validate/index.js"); // fetch() FOR THE CHESS ROUTES, RE-UPS THE SESSION ONCE ON A 401
const { confirmPress, disarmConfirm } = require("../../pages/utils/confirm.js"); // BLOCK NEEDS A SECOND PRESS, LIKE FORFEIT & LOGOUT
// import, NOT require: menu/endGame.js (WHICH menu/index.js IMPORTS) LOADS THIS FILE WHILE menu/index.js IS STILL LOADING, THESE ARE READ ONLY WHEN USED
import { socketHandlers, closeMenu } from "../menu/index.js"; // THE FRIEND GAME SOCKET'S HANDLERS (THE chat ONE IS SET HERE), THE CHAT ITEM CLOSES THE MENU
const { showChatTab, hideChatTab, chatOnScreen, setSheet } = require("../movelist/index.js"); // THE PANEL'S CHAT TAB & THE SHEET
const { peekSheet } = require("../movelist/peekSheet.js"); // A PHONE'S PEEK SHEET: THE UNREAD COUNT SHOWS IN ITS PEEK
import { sendChat } from "../../socket/index.js";

const CHESS_URL = "/api/chess"; // THE CHAT ROUTES (server/controllers/chess/chess.chat.js)
const MUTED_KEY = "chat-muted:"; // localStorage + GAME ID: WHILE MUTED, THE TIME IT WAS MUTED OR LAST OPENED (epoch ms, rules.js staleChatKeys SWEEPS OLD ONES)
const SENT_KEY = "chat-sent"; // localStorage: THE PLAYER'S NEWEST SENDS [{ at, text }], EVERY GAME & TAB, LIKE THE SERVER'S FLOOD LIMITS (PER PLAYER). A RELOAD KEEPS THE WAIT. NEVER MORE THAN SEND_WINDOW.count, SO NOT SWEPT
const SEEN_KEY = "chat-seen:"; // localStorage + GAME ID: THE TIME OF THE NEWEST MESSAGE SEEN (epoch ms)

const panel = document.getElementById("moveList");
const chatTab = document.getElementById("chatTab");
const chatUnread = document.getElementById("chatUnread"); // THE TAB'S COUNT
const chatClose = document.getElementById("chatClose"); // CLOSES THE SHEET
const chatOpponent = document.getElementById("chatOpponent");
const chatMenu = document.getElementById("chatMenu");
const chatMenuList = document.getElementById("chatMenuList");
const chatMute = document.getElementById("chatMute");
const chatReportPlayer = document.getElementById("chatReportPlayer");
const chatBlock = document.getElementById("chatBlock");
const chatRows = document.getElementById("chatRows");
const chatNote = document.getElementById("chatNote");
const chatQuick = document.getElementById("chatQuick");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
const chatSend = document.getElementById("chatSend");
const chatReport = document.getElementById("chatReport"); // THE REPORT DIALOG
const chatReportForm = document.getElementById("chatReportForm");
const chatReportTitle = document.getElementById("chatReportTitle");
const chatReportNote = document.getElementById("chatReportNote");
const chatReportBlock = document.getElementById("chatReportBlock");
const chatReportCancel = document.getElementById("chatReportCancel");
const optChat = document.getElementById("optChat"); // THE MENU'S CHAT ITEM
const chatStrip = document.getElementById("chatStrip"); // ON THE MOVES TAB: THE NEWEST UNREAD MESSAGE, OPENS THE CHAT
const chatStripCount = document.getElementById("chatStripCount");
const chatStripName = document.getElementById("chatStripName");
const chatStripText = document.getElementById("chatStripText");
const optChatUnread = document.getElementById("optChatUnread");

let chat = null; // THE RUNNING CHAT: { gameId, myColor, opponentName, messages, mine, theirs, muted, seenAt }, null = NONE
let sending = false; // A MESSAGE IS WAITING FOR ITS ACK, SEND & THE QUICK BUTTONS WAIT (THE BOX STAYS ON)
let refusal = ""; // THE LAST REFUSAL'S TEXT, SHOWN UNTIL THE NEXT SEND
let sent = []; // THE SENDS WHEN localStorage IS BLOCKED (PRIVATE MODE): THIS PAGE'S OWN (readSent)
let holdTimer = null; // DRAWS AGAIN WHEN THE WAIT ENDS
let reportAt = null; // THE MESSAGE BEING REPORTED (ITS at), null = THE PLAYER
let listenersOn = false;
let loading = false; // loadChat IS WAITING FOR THE FETCH, A BURST OF MESSAGES MAKES ONE REQUEST
let loadId = 0; // THE NEWEST loadChat, ONLY IT CLEARS loading
let loadAgain = false; // AN OPPONENT'S MESSAGE CAME DURING A LOAD, ONE MORE LOAD WHEN IT ENDS

/* ---------------------------------------------------------------- */
// Start & Stop
/* ---------------------------------------------------------------- */
/**
 * @description Starts the chat of a friend game: fetches it, shows the Chat tab & takes the socket's "chat" events
 * @param  {[object]} options [{ gameId, playerColor: "w" | "b", opponentName }]
 */
export function startChat({ gameId, playerColor, opponentName }) {
	chat = { gameId: `${gameId}`, myColor: playerColor, opponentName: opponentName || t("Your opponent"), messages: [], mine: "on", theirs: "on", muted: false, seenAt: 0 };
	chat.muted = Boolean(readStorage(MUTED_KEY));
	if (chat.muted) { writeStorage(MUTED_KEY, `${Date.now()}`); } // ITS TIME IS WHEN IT WAS LAST OPENED, SO THE SWEEP KEEPS IT
	chat.seenAt = Number(readStorage(SEEN_KEY)) || 0;
	sweepStorage();
	refusal = "";
	loadAgain = false; // THE LAST GAME'S, NOT THIS ONE'S
	chatOpponent.textContent = chat.opponentName;
	if (!listenersOn) { addChatListeners(); }
	socketHandlers.chat = receiveMessage;
	socketHandlers.chatRejoined = loadChat; // MESSAGES SENT WHILE THIS PAGE WAS OFFLINE
	showChatTab(markSeen);
	loadChat();
}

/**
 * @description Stops the chat: no tab, no menu item, no sheet, the socket's events are ignored
 */
export function stopChat() {
	chat = null;
	clearTimeout(holdTimer);
	delete socketHandlers.chat;
	delete socketHandlers.chatRejoined;
	hideChatTab();
	listenViewport(false);
	chatClose.hidden = true;
	optChat.parentElement.hidden = true;
	chatStrip.hidden = true;
	peekSheet().setUnread(""); // NO CHAT, NO COUNT
}

/* ---------------------------------------------------------------- */
// Messages
/* ---------------------------------------------------------------- */
/**
 * @description Fetches the game's messages & both chat settings (GET /game/:gameId/chat). The socket's messages that came first are kept
 * @param  {[boolean]} quiet [started by a message: a failure leaves the note as it was]
 */
async function loadChat(quiet = false) {
	const current = chat;
	if (!current) { return; }
	const id = ++loadId;
	loading = true;
	let response;
	try { response = await request(`${CHESS_URL}/game/${encodeURIComponent(current.gameId)}/chat`, { method: "GET" }); }
	finally {
		if (id === loadId) { loading = false; if (loadAgain) { loadAgain = false; loadChat(true); } }
	}
	if (chat !== current) { return; } // STOPPED, OR ANOTHER GAME'S CHAT, WHILE IT LOADED
	if (response?.status != 200) {
		if (!quiet) { refusal = response?.message ? tm(response.message) : t("Chat couldn't be loaded"); }
		return render();
	}
	current.mine = response.mine;
	current.theirs = response.theirs;
	for (const message of response.messages || []) { current.messages = addMessage(current.messages, message); }
	current.messages.sort((a, b) => a.at - b.at);
	render();
}

/**
 * @description A message from the socket, the player's own too. One from another game's room (a rematch's old game) is ignored
 * @param  {[object]} message [{ color, at, text }]
 * @param  {[string]} gameId [the game it was sent in]
 */
function receiveMessage(message, gameId) {
	if (!chat || `${gameId}` !== chat.gameId) { return; }
	chat.messages = addMessage(chat.messages, message);
	render();
	if (refetchOnMessage(message, chat.myColor, chat.theirs)) { if (loading) { loadAgain = true; } else { loadChat(true); } } // THEY TURNED CHAT BACK ON OR UNBLOCKED THE PLAYER
}

/**
 * @description The chat is on screen: the newest of the opponent's messages counts as seen
 */
function markSeen() {
	if (!chat) { return; }
	const theirs = chat.messages.filter((message) => message.color !== chat.myColor);
	const newest = theirs.length ? theirs[theirs.length - 1].at : 0;
	if (newest > chat.seenAt) {
		chat.seenAt = newest;
		writeStorage(SEEN_KEY, `${newest}`);
	}
	showUnread();
}

/* ---------------------------------------------------------------- */
// Draw
/* ---------------------------------------------------------------- */
/**
 * @description Draws the rows, the note, what may be sent & the unread counts. The rows scroll to the newest only if they were at the bottom
 */
function render() {
	if (!chat) { return; }
	const atBottom = chatRows.scrollHeight - chatRows.scrollTop - chatRows.clientHeight < 4;
	const groups = groupMessages(shown(chat.messages, chat.myColor, chat.muted));
	chatRows.replaceChildren(...(groups.length ? groups.map(groupRow) : [emptyRow()]));
	if (atBottom) { chatRows.scrollTop = chatRows.scrollHeight; }

	const allowed = canSend(chat.mine, chat.theirs);
	const hold = sendWait(readSent(), "", Date.now());
	clearTimeout(holdTimer);
	if (hold.wait) { holdTimer = setTimeout(render, hold.wait); } // SEND & THE QUICK BUTTONS COME BACK ON THEIR OWN
	chatNote.textContent = refusal || (hold.message && tm(hold.message)) || (allowed.note && t(allowed.note, { name: chat.opponentName }));
	const disabled = formDisabled(allowed, sending, hold.wait > 0); // THE BOX STAYS ON WHILE SENDING: DISABLED IT WOULD DROP FOCUS & CLOSE A PHONE'S KEYBOARD
	chatInput.disabled = disabled.input;
	chatSend.disabled = disabled.send;
	for (const button of chatQuick.children) { button.disabled = disabled.quick; }
	chatMute.textContent = chat.muted ? t("Unmute") : t("Mute");
	if (chatOnScreen()) { markSeen(); } else { showUnread(); }
}

/**
 * @description One group's row (rules.js groupMessages): who said it & when, once, then each message as text. The opponent's have a
 * Report button, shown on hover, focus or a tap on the message (css/style.css)
 * @param  {[object]} group [{ color, at, messages }]
 * @return {[HTMLElement]} row
 */
function groupRow(group) {
	const mine = group.color === chat.myColor;
	const row = make("li", mine ? "mine" : "theirs");
	const head = make("p", "chatHead");
	const time = make("time", "chatTime", new Date(group.at).toLocaleTimeString(lang(), { hour: "numeric", minute: "2-digit" }));
	time.dateTime = new Date(group.at).toISOString();
	head.append(make("span", "chatWho", mine ? t("You") : chat.opponentName), time);
	row.append(head);
	for (const message of group.messages) {
		const line = make("p", "chatLine");
		line.append(make("span", "chatText", messageText(message.text, t))); // A QUICK MESSAGE IN THE READER'S LANGUAGE, ANY OTHER AS TYPED
		if (!mine) {
			const report = make("button", "chatReportMessage", t("Report"));
			report.type = "button";
			report.dataset.at = `${message.at}`;
			report.setAttribute("aria-label", t("Report this message from {name}", { name: chat.opponentName }));
			line.append(report);
		}
		row.append(line);
	}
	return row;
}

/** @return {[HTMLElement]} the row an empty chat shows */
function emptyRow() {
	return make("li", "chatEmpty", t("No messages yet"));
}

/**
 * @description An element with its class & text (textContent: a name or a message is never read as HTML)
 * @return {[HTMLElement]} element
 */
function make(tag, className, text) {
	const element = document.createElement(tag);
	element.className = className;
	if (text != null) { element.textContent = text; }
	return element;
}

/**
 * @description The opponent's messages after the newest one seen, on the Chat tab & the menu's Chat item. The item shows while the
 * panel isn't on screen (no room next to the board, or on the 3D monitor)
 */
function showUnread() {
	if (!chat) { return; }
	const count = unread(chat.messages, chat.myColor, chat.muted, chat.seenAt);
	chatUnread.textContent = count ? `${count}` : ""; // A PILL (css/style.css)
	optChatUnread.textContent = count ? ` ${count}` : "";
	const newest = count ? chat.messages.filter((message) => message.color !== chat.myColor).at(-1) : null;
	chatStrip.hidden = !newest;
	chatStripCount.textContent = count ? tn("Chat, {count} unread", "Chat, {count} unread", count) : "";
	chatStripName.textContent = newest ? chat.opponentName : "";
	chatStripText.textContent = newest ? messageText(newest.text, t) : "";
	chatTab.setAttribute("aria-label", count ? tn("Chat, {count} unread", "Chat, {count} unread", count) : t("Chat"));
	optChat.setAttribute("aria-label", count ? tn("Chat, {count} unread", "Chat, {count} unread", count) : t("Chat"));
	peekSheet().setUnread(count ? tn("Chat, {count} unread", "Chat, {count} unread", count) : "");
	syncMenuItem();
}

/**
 * @description The menu's Chat item: only while the panel isn't on screen
 */
function syncMenuItem() {
	optChat.parentElement.hidden = !chat || (!panel.hidden && !panel.hasAttribute("data-on-monitor"));
}

/* ---------------------------------------------------------------- */
// Send
/* ---------------------------------------------------------------- */
/**
 * @description Sends a message on the socket. Send & the quick buttons wait for the ack (sending gates Enter too), the box keeps focus; a refusal shows its message & keeps the text, a 403
 * (a setting or a block changed) fetches both settings again
 * @param  {[string]} text [the box's text or a quick message]
 * @param  {[boolean]} fromBox [empty the box when it's sent]
 */
async function send(text, fromBox) {
	if (!chat || sending || !text.trim()) { return; }
	const hold = sendWait(readSent(), text, Date.now()); // ENTER WHILE SEND WAITS, OR THE SAME QUICK MESSAGE TWICE: THE SERVER WOULD REFUSE IT
	if (hold.wait) {
		refusal = hold.message ? tm(hold.message) : "";
		return render();
	}
	const current = chat;
	sending = true;
	refusal = "";
	render();
	const ack = await sendChat(current.gameId, text);
	sending = false;
	if (chat !== current) { return; }
	if (ack?.status == 200) {
		writeSent([...readSent(), { at: Date.now(), text }].slice(-SEND_WINDOW.count)); // TIMED AT THE ACK, AFTER THE SERVER'S OWN: THE WAIT ERRS LONG
		if (fromBox && chatInput.value == text) { chatInput.value = ""; } // TEXT TYPED WHILE IT WAS SENDING STAYS
	} else {
		refusal = ack?.message ? tm(ack.message) : t("Not sent");
		if (ack?.status == 403) { loadChat(); }
	}
	render();
}

/**
 * @description The form: Enter or Send
 */
function handleSubmit(e) {
	e.preventDefault();
	send(chatInput.value, true);
}

/**
 * @description Escape leaves the box (the board's keys work again). Stopped so the panel & an open menu stay as they are
 */
function handleInputKey(e) {
	if (e.key != "Escape") { return; }
	e.stopPropagation();
	if (!chatClose.hidden) { return chatClose.focus(); } // THE SHEET: THE NEXT ESCAPE CLOSES IT (handleSheetKey)
	chatInput.blur();
}

/**
 * @description A quick message's button
 */
function handleQuick(e) {
	const button = e.target.closest("button");
	if (button) { send(button.dataset.text, false); }
}

/* ---------------------------------------------------------------- */
// Options: Mute, Report, Block
/* ---------------------------------------------------------------- */
/**
 * @description Opens or closes the chat's options (Mute, Report player, Block)
 * @param  {[boolean]} open
 */
function setOptions(open) {
	if (!open) { disarmConfirm((btn) => chatMenuList.contains(btn)); } // BLOCK'S "Are you sure?" GOES WITH THE LIST, NOT FORFEIT'S
	chatMenuList.hidden = !open;
	chatMenu.setAttribute("aria-expanded", open ? "true" : "false");
}

/**
 * @description Mute hides the opponent's messages & the unread count, in this browser only. The opponent isn't told
 */
function handleMute() {
	setOptions(false);
	if (!chat) { return; }
	chat.muted = !chat.muted;
	if (chat.muted) { writeStorage(MUTED_KEY, `${Date.now()}`); } else { removeStorage(MUTED_KEY); }
	render();
}

/**
 * @description Opens the report form for a message (its at) or the player (null)
 * @param  {[number|null]} at
 */
function openReport(at) {
	setOptions(false);
	if (!chat) { return; }
	reportAt = at;
	chatReportTitle.textContent = at == null ? t("Report {name}", { name: chat.opponentName }) : t("Report this message from {name}", { name: chat.opponentName });
	chatReportForm.reset(); // ABUSE, NO NOTE, BLOCK TOO (THE DEFAULTS IN play.html)
	chatReport.showModal();
}

/**
 * @description Sends the report (POST /game/:gameId/report). The note says how it went
 */
async function handleReportSubmit(e) {
	e.preventDefault();
	if (!chat) { return chatReport.close(); }
	const current = chat;
	const body = { reason: new FormData(chatReportForm).get("reason"), block: chatReportBlock.checked };
	if (reportAt != null) { body.at = reportAt; }
	if (chatReportNote.value.trim()) { body.note = chatReportNote.value.trim(); }
	chatReport.close();
	const response = await request(`${CHESS_URL}/game/${encodeURIComponent(current.gameId)}/report`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (chat !== current) { return; }
	refusal = response?.status == 200 ? (body.block && !/^Reported\. /.test(response.message || "") ? t("Report sent. You blocked {name}", { name: current.opponentName }) : response.message && /^Reported\. /.test(response.message) ? tm(response.message) : t("Report sent")) : (response?.message ? tm(response.message) : t("The report wasn't sent"));
	if (response?.status == 200 && body.block) { return loadChat(); } // THEIRS NOW READS OFF
	render();
}

/**
 * @description Blocks the opponent (POST /game/:gameId/block) on the second press, the first asks "Are you sure?" (pages/utils/confirm.js)
 * & leaves the options open. Stopped: the page's click-away (pages/utils/nav.js) would put the question back. They aren't told
 */
async function handleBlock(e) {
	e.stopPropagation();
	if (!chat || !confirmPress(chatBlock)) { return; }
	setOptions(false);
	const current = chat;
	const response = await request(`${CHESS_URL}/game/${encodeURIComponent(current.gameId)}/block`, { method: "POST" });
	if (chat !== current) { return; }
	refusal = response?.status == 200 ? t("You blocked {name}", { name: current.opponentName }) : (response?.message ? tm(response.message) : t("They weren't blocked"));
	if (response?.status == 200) { return loadChat(); }
	render();
}

/* ---------------------------------------------------------------- */
// Sheet
/* ---------------------------------------------------------------- */
/**
 * @description The menu's Chat item: closes the menu & opens the chat as a sheet along the page's bottom. With the panel in two
 * columns (the chat beside the moves) it only focuses the chat's box
 */
function handleOpenSheet(e) {
	e.preventDefault();
	closeMenu();
	if (panel.classList.contains("twoColumns")) { return chatInput.focus(); } // THE CHAT IS ALREADY BESIDE THE MOVES, NO SHEET
	setSheet(true);
	chatClose.hidden = false;
	listenViewport(true);
	placeSheet();
	chatClose.focus(); // NOT THE BOX: A PHONE'S KEYBOARD WOULD COVER THE MESSAGES
}

/**
 * @description The sheet's Close button
 */
function handleCloseSheet(e) {
	e.stopPropagation();
	setSheet(false);
	chatClose.hidden = true;
	listenViewport(false);
	document.getElementById("optBtn").focus();
}

/**
 * @description Escape in the open sheet closes it (the box's own Escape moves focus to Close first, handleInputKey)
 */
function handleSheetKey(e) {
	if (e.key != "Escape" || chatClose.hidden) { return; }
	handleCloseSheet(e);
}

/**
 * @description The sheet follows a phone's keyboard only while it's open
 * @param  {[boolean]} on
 */
function listenViewport(on) {
	const change = on ? "addEventListener" : "removeEventListener";
	window.visualViewport?.[change]("resize", placeSheet);
	window.visualViewport?.[change]("scroll", placeSheet);
}

/**
 * @description A phone's keyboard shrinks the visual viewport, not the page: the sheet sits on top of it (--chat-sheet-bottom, css/style.css)
 */
function placeSheet() {
	const viewport = window.visualViewport;
	const bottom = viewport ? sheetBottom(window.innerHeight, viewport.height, viewport.offsetTop) : 0;
	document.documentElement.style.setProperty("--chat-sheet-bottom", `${bottom}px`);
}

/* ---------------------------------------------------------------- */
// Listeners
/* ---------------------------------------------------------------- */
/**
 * @description The quick buttons & every listener, once
 */
function addChatListeners() {
	listenersOn = true;
	chatQuick.replaceChildren(...QUICK_MESSAGES.map(function (text) {
		const button = document.createElement("button");
		button.type = "button";
		button.dataset.text = text;
		button.textContent = t(text); // THE READER'S LANGUAGE, dataset.text STILL SENDS THE ENGLISH (THE SERVER ONLY TAKES THOSE)
		return button;
	}));
	chatForm.addEventListener("submit", handleSubmit);
	chatInput.addEventListener("keydown", handleInputKey);
	chatInput.addEventListener("input", function () { if (refusal) { refusal = ""; render(); } });
	chatQuick.addEventListener("click", handleQuick);
	chatMenu.addEventListener("click", function () { setOptions(chatMenuList.hidden); });
	chatMute.addEventListener("click", handleMute);
	chatReportPlayer.addEventListener("click", function () { openReport(null); });
	chatBlock.addEventListener("click", handleBlock);
	chatReport.addEventListener("keydown", function (e) { e.stopPropagation(); }); // THE MENU'S KEYS (pages/utils/nav.js) WOULD MOVE FOCUS OUT OF THE MODAL, WHERE IT'S INERT
	panel.addEventListener("keydown", handleSheetKey);
	chatRows.addEventListener("click", function (e) {
		const button = e.target.closest(".chatReportMessage");
		if (button) { return openReport(Number(button.dataset.at)); }
		const line = e.target.closest(".theirs .chatLine"); // A TAP SHOWS ITS REPORT BUTTON (A FINGER HAS NO HOVER), ANOTHER HIDES IT
		if (line) { line.classList.toggle("picked"); }
	});
	chatStrip.addEventListener("click", function (e) { e.stopPropagation(); chatTab.click(); }); // THE CHAT TAB'S OWN CLICK: THE PANE SHOWS & COUNTS AS SEEN
	chatReportForm.addEventListener("submit", handleReportSubmit);
	chatReportCancel.addEventListener("click", function () { chatReport.close(); });
	optChat.addEventListener("click", handleOpenSheet);
	chatClose.addEventListener("click", handleCloseSheet);
	// THE PANEL IS PLACED, HIDDEN (NO ROOM) OR MOVED TO THE 3D MONITOR: THE MENU'S CHAT ITEM FOLLOWS, & A CHAT THAT CAME ON SCREEN IS SEEN
	new MutationObserver(function () { if (chatOnScreen()) { markSeen(); } else { syncMenuItem(); } }).observe(panel, { attributes: true, attributeFilter: ["hidden", "data-on-monitor", "class"] }); // class: THE PEEK SHEET OPENS & CLOSES BY ITS CLASS (movelist/peekSheet.js)
}

/* ---------------------------------------------------------------- */
// Storage
/* ---------------------------------------------------------------- */
function readStorage(key) {
	try { return localStorage.getItem(key + chat.gameId); } catch { return null; } // STORAGE BLOCKED (PRIVATE MODE)
}

function writeStorage(key, value) {
	try { localStorage.setItem(key + chat.gameId, value); } catch { } // NOT SAVED (PRIVATE MODE) -> ONLY UNTIL THE PAGE RELOADS
}

/** @return {[array]} the player's newest sends (SENT_KEY), for sendWait: kept by a reload & shared by the browser's tabs */
function readSent() {
	try {
		const stored = localStorage.getItem(SENT_KEY);
		if (stored !== null) { return parseSent(stored); }
	} catch { } // STORAGE BLOCKED (PRIVATE MODE)
	return sent;
}

function writeSent(list) {
	sent = list;
	try { localStorage.setItem(SENT_KEY, JSON.stringify(list)); } catch { } // NOT SAVED (PRIVATE MODE) -> ONLY UNTIL THE PAGE RELOADS
}

function removeStorage(key) {
	try { localStorage.removeItem(key + chat.gameId); } catch { }
}

/**
 * @description Removes other games' seen & muted keys once their game has expired (rules.js staleChatKeys)
 */
function sweepStorage() {
	try {
		const entries = Object.keys(localStorage).map((key) => [key, localStorage.getItem(key)]);
		for (const key of staleChatKeys(entries, Date.now(), chat.gameId)) { localStorage.removeItem(key); }
	} catch { } // STORAGE BLOCKED (PRIVATE MODE)
}
