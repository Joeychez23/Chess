/*
 *  chatRules.test.js  --  chess frontend tests
 *	The chat panel's rules (gameplay/chat/rules.js): what is shown, what counts as unread, what the player may send, the message
 *	list & where the phone sheet sits
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { QUICK_MESSAGES, CHAT_MAX_LENGTH, GROUP_GAP, SEND_GAP, SEND_WINDOW, REPEAT_MS, sendWait, tooLong, parseSent, shown, unread, groupMessages, canSend, addMessage, sheetBottom, refetchOnMessage } = require("../../src/js/gameplay/chat/rules.js");

const m = (color, at, text = "x") => ({ color, at, text });

test("the client's quick messages and length match the server's", () => {
	const server = require("../../../server/utils/games.js");
	assert.deepEqual(QUICK_MESSAGES, server.QUICK_MESSAGES);
	assert.equal(CHAT_MAX_LENGTH, server.CHAT_MAX_LENGTH);
});

test("muting hides the opponent's messages and keeps mine", () => assert.deepEqual(shown([m("w", 1), m("b", 2)], "w", true), [m("w", 1)]));
test("unmuted, every message is shown", () => assert.deepEqual(shown([m("w", 1), m("b", 2)], "w", false), [m("w", 1), m("b", 2)]));
test("unread counts the opponent's messages after the last one seen", () => assert.equal(unread([m("b", 1), m("w", 2), m("b", 3), m("b", 4)], "w", false, 1), 2));
test("nothing is unread while muted", () => assert.equal(unread([m("b", 3)], "w", true, 0), 0));
test("both on: text and quick", () => assert.deepEqual(canSend("on", "on"), { text: true, quick: true, note: "" }));
test("they are quick-only", () => assert.deepEqual(canSend("on", "quick"), { text: false, quick: true, note: "{name} only takes quick messages" }));
test("I am quick-only", () => assert.deepEqual(canSend("quick", "on"), { text: false, quick: true, note: "Your chat is set to quick messages" }));
test("they have chat off", () => assert.deepEqual(canSend("on", "off"), { text: false, quick: false, note: "{name} has chat off" }));
test("my chat is off", () => assert.deepEqual(canSend("off", "on"), { text: false, quick: false, note: "Your chat is off" }));
test("my chat off is said before theirs", () => assert.equal(canSend("off", "off").note, "Your chat is off"));
test("a message that arrives twice is shown once", () => assert.equal(addMessage([m("w", 1)], m("w", 1)).length, 1));
test("a message from an opponent whose chat read as off or quick asks for the settings again", () => {
	assert.equal(refetchOnMessage({ color: "b" }, "w", "off"), true);
	assert.equal(refetchOnMessage({ color: "b" }, "w", "quick"), true);
	assert.equal(refetchOnMessage({ color: "b" }, "w", "on"), false);
	assert.equal(refetchOnMessage({ color: "w" }, "w", "off"), false);
});
test("the same time from the other color is a different message", () => assert.equal(addMessage([m("w", 1)], m("b", 1)).length, 2));
test("the list keeps the newest 200", () => assert.equal(addMessage(Array.from({ length: 200 }, (_, i) => m("w", i)), m("b", 999))[0].at, 1));
test("adding returns a new list and leaves the old one as it was", () => {
	const old = [m("w", 1)];
	assert.notEqual(addMessage(old, m("b", 2)), old);
	assert.equal(old.length, 1);
});
test("the sheet sits on top of the phone keyboard", () => assert.equal(sheetBottom(800, 500, 0), 300));
test("a scrolled visual viewport moves the sheet with it", () => assert.equal(sheetBottom(800, 500, 100), 200));
test("with no keyboard the sheet sits on the page's bottom edge", () => assert.equal(sheetBottom(800, 800, 0), 0));
test("the sheet never goes below the page's bottom edge", () => assert.equal(sheetBottom(800, 820, 0), 0));
test("a message's text is kept as it came, tags and all", () => assert.equal(addMessage([], m("b", 1, "<b>hi</b>"))[0].text, "<b>hi</b>"));

/* ---- what the panel does with the form, the tab & storage ---- */

const { formDisabled, chatStarts, chatOnScreen, staleChatKeys, CHAT_KEY_TIME } = require("../../src/js/gameplay/chat/rules.js");

test("while a message is sending the text box stays enabled, only Send and the quick buttons wait", () => {
	assert.deepEqual(formDisabled(canSend("on", "on"), true), { input: false, send: true, quick: true });
	assert.deepEqual(formDisabled(canSend("on", "on"), false), { input: false, send: false, quick: false });
	assert.deepEqual(formDisabled(canSend("on", "on"), false, true), { input: false, send: true, quick: true }, "waiting out the flood limits: the box stays on");
});
test("the text box is off when free text isn't allowed", () => assert.deepEqual(formDisabled(canSend("on", "quick"), false), { input: true, send: true, quick: false }));

test("the chat starts only for the server's chat: true on the play page", () => {
	assert.equal(chatStarts({ chat: true }, false, false), true);
	assert.equal(chatStarts({ chat: "true" }, false, false), false);
	assert.equal(chatStarts({}, false, false), false);
	assert.equal(chatStarts(undefined, false, false), false);
	assert.equal(chatStarts({ chat: true }, true, false), false, "a spectator");
	assert.equal(chatStarts({ chat: true }, false, true), false, "a replay");
});

test("the open sheet is on screen even while the panel is on the 3D monitor", () => {
	assert.equal(chatOnScreen({ sheet: true, paneShown: true, panelShown: true, onMonitor: true }), true);
	assert.equal(chatOnScreen({ sheet: false, paneShown: true, panelShown: true, onMonitor: true }), false);
	assert.equal(chatOnScreen({ sheet: false, paneShown: true, panelShown: true, onMonitor: false }), true);
	assert.equal(chatOnScreen({ sheet: false, paneShown: false, panelShown: true, onMonitor: false }), false);
	assert.equal(chatOnScreen({ sheet: false, paneShown: true, panelShown: false, onMonitor: false }), false);
});

test("chat keys older than a game lasts are swept, the current game's and other keys are kept", () => {
	const now = 100 * CHAT_KEY_TIME;
	const old = `${now - CHAT_KEY_TIME - 1}`;
	const recent = `${now - 1000}`;
	const keys = [["chat-seen:1", old], ["chat-muted:1", "1"], ["chat-seen:2", recent], ["chat-muted:3", old], ["chat-seen:9", old], ["MOVE_LIST", "closed"], ["chat-seen:4", "junk"]];
	assert.deepEqual(staleChatKeys(keys, now, "9"), ["chat-seen:1", "chat-muted:1", "chat-muted:3", "chat-seen:4"]);
});

/* ---- chat/index.js's functions, cut from the file & run with stubs (the file needs the page) ---- */

const { readSrc, cutFunction } = require("../helpers/source.js");
const { panelKey } = require("../helpers/movelistRig.js");
const source = (file) => readSrc(`js/${file}`);
const { t, tm } = require("../../src/js/i18n/index.js").makeI18n({ lang: "en" }); // ENGLISH STAND-INS FOR THE BODIES BUILT BELOW

/** A top-level function from a file, built with the given names in its scope */
function load(file, name, scope) {
	const body = cutFunction(source(file), name);
	return new Function(...Object.keys(scope), `return ${body}`)(...Object.values(scope));
}

test("the chat never writes HTML", () => {
	assert.doesNotMatch(source("gameplay/chat/index.js"), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});

test("a message from another game's room is ignored", () => {
	const chat = { gameId: "2", myColor: "w", theirs: "on", messages: [] };
	let drawn = 0;
	const receiveMessage = load("gameplay/chat/index.js", "receiveMessage", { chat, addMessage, render: () => drawn++, loading: false, refetchOnMessage, loadChat: () => {} });
	receiveMessage({ color: "w", at: 1, text: "old game" }, "1");
	assert.equal(chat.messages.length, 0);
	receiveMessage({ color: "w", at: 2, text: "this game" }, 2);
	assert.equal(chat.messages.length, 1);
	assert.equal(drawn, 1);
});

/** receiveMessage & loadChat built together, sharing the file's module state; request() answers only when the test says */
function chatLoads(theirs, state = { loading: false, loadId: 0, loadAgain: false, refusal: "" }) {
	const chat = { gameId: "2", myColor: "w", theirs, mine: "on", messages: [] };
	const pending = [];
	const request = () => new Promise((resolve) => pending.push(resolve));
	const lets = Object.entries(state).map(([key, value]) => `let ${key} = ${JSON.stringify(value)};`).join(" ");
	const bodies = ["loadChat", "receiveMessage"].map((name) => load("gameplay/chat/index.js", name, {}).toString()).join("\n");
	const scope = { chat, addMessage, render: () => {}, refetchOnMessage, request, CHESS_URL: "/api/chess", t, tm };
	const built = new Function(...Object.keys(scope), `${lets} ${bodies} return { loadChat, receiveMessage, state: () => ({ ${Object.keys(state).join(", ")} }) };`)(...Object.values(scope));
	return { ...built, chat, pending };
}
const flush = () => new Promise(setImmediate);
const settings = { status: 200, mine: "on", theirs: "off", messages: [] };

test("a message from an opponent whose chat read as off asks for the settings once", () => {
	const off = chatLoads("off");
	off.receiveMessage(m("b", 1), "2");
	assert.equal(off.pending.length, 1);
	off.receiveMessage(m("b", 2), "2");
	assert.equal(off.pending.length, 1, "no second load while one runs");
	const own = chatLoads("off");
	own.receiveMessage(m("w", 1), "2");
	assert.equal(own.pending.length, 0);
	const on = chatLoads("on");
	on.receiveMessage(m("b", 1), "2");
	assert.equal(on.pending.length, 0);
});

test("an older load ending does not let a message start a load while a newer one runs", async () => {
	const chat = chatLoads("off");
	chat.loadChat();
	chat.loadChat(); // A REJOIN WHILE THE FIRST LOAD RUNS
	chat.pending[0](settings);
	await flush();
	chat.receiveMessage(m("b", 1), "2");
	assert.equal(chat.pending.length, 2);
});

test("opponent messages that arrive during a load make exactly one more load when it ends", async () => {
	const chat = chatLoads("off");
	chat.loadChat();
	chat.receiveMessage(m("b", 1), "2");
	chat.receiveMessage(m("b", 2), "2");
	assert.equal(chat.pending.length, 1);
	chat.pending[0](settings);
	await flush();
	assert.equal(chat.pending.length, 2);
	chat.pending[1](settings);
	await flush();
	assert.equal(chat.pending.length, 2, "nothing more once that load ends");
});

test("a load started by a message leaves the note as it was when it fails; the first load shows the error", async () => {
	const quiet = chatLoads("off");
	quiet.receiveMessage(m("b", 1), "2");
	quiet.pending[0](undefined);
	await flush();
	assert.equal(quiet.state().refusal, "");
	const first = chatLoads("off");
	first.loadChat();
	first.pending[0](undefined);
	await flush();
	assert.equal(first.state().refusal, "Chat couldn't be loaded");
});

test("Block's first press only asks, the second blocks; no native dialog", async () => {
	const calls = [];
	let pressed = 0;
	const chatBlock = { id: "chatBlock" };
	const handleBlock = load("gameplay/chat/index.js", "handleBlock", {
		chat: { gameId: "7", opponentName: "Bob" }, chatBlock, CHESS_URL: "/api/chess",
		confirmPress: (btn) => { assert.equal(btn, chatBlock); return ++pressed === 2; },
		setOptions: (open) => calls.push(`options ${open}`),
		request: async (url, options) => { calls.push(`${options.method} ${url}`); return { status: 200 }; },
		loadChat: () => calls.push("loadChat"), render: () => calls.push("render"), refusal: "", t, tm,
		window: { confirm: () => { throw new Error("native confirm"); } },
	});
	const click = () => { const e = { stopped: false, stopPropagation() { e.stopped = true; } }; return e; };
	const first = click();
	await handleBlock(first);
	assert.deepEqual(calls, [], "the first press leaves the options open and sends nothing");
	assert.equal(first.stopped, true, "stopped, or the page's click-away (pages/utils/nav.js) would put the question back");
	await handleBlock(click());
	assert.deepEqual(calls, ["options false", "POST /api/chess/game/7/block", "loadChat"]);
});

/* ---- the move list panel's tabs & sheet (movelist/index.js), cut from the file & run with stubs ---- */

const el = () => ({ hidden: false, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, hasAttribute(name) { return name in this.attrs; }, classList: { toggle() {} } });

test("going back to the Moves tab keeps the saved collapse", () => {
	const collapsed = [];
	const selectTab = load("gameplay/movelist/index.js", "selectTab", {
		chatPane: el(), toggleBtn: el(), chatTab: el(), rowList: el(), chatOpened: null, markTabs: () => {},
		setCollapsed: (value) => collapsed.push(value), savedCollapsed: () => true,
	});
	selectTab(false);
	assert.deepEqual(collapsed, [true]);
});

/** movelist/index.js's tab functions together, on stub elements */
function tabRig({ chatShown = false, twoColumns = false } = {}) {
	const node = () => ({ ...el(), tabIndex: 0, removeAttribute(name) { delete this.attrs[name]; if (name === "tabindex") { this.tabIndex = 0; } }, getAttribute(name) { return this.attrs[name] ?? null; }, contains: () => false, focus() { focused.push(this); } });
	const focused = [];
	const els = { tablist: node(), toggleBtn: node(), chatTab: node(), rowList: node(), chatPane: node() };
	els.chatTab.hidden = !chatShown;
	els.chatPane.hidden = true;
	if (twoColumns) { els.rowList.attrs["data-title"] = "Moves"; els.rowList.attrs.role = "group"; }
	const scope = { ...els, chatOpened: null, setCollapsed() {}, savedCollapsed: () => false };
	const src = source("gameplay/movelist/index.js");
	const fns = new Function(...Object.keys(scope), `${["markTabs", "setTabRoles", "selectTab", "handleTabKey"].map((name) => cutFunction(src, name)).join("\n")} return { markTabs, setTabRoles, selectTab, handleTabKey };`)(...Object.values(scope));
	return { els, focused, ...fns };
}

test("the Moves toggle is a tab only while the chat has its tab: roles, the selected tab & the Tab order", () => {
	const { els, setTabRoles } = tabRig({ chatShown: true });
	setTabRoles(true);
	assert.deepEqual([els.tablist.attrs.role, els.toggleBtn.attrs.role, els.rowList.attrs.role], ["tablist", "tab", "tabpanel"]);
	assert.deepEqual([els.toggleBtn.attrs["aria-selected"], els.chatTab.attrs["aria-selected"]], ["true", "false"]);
	assert.deepEqual([els.toggleBtn.tabIndex, els.chatTab.tabIndex], [0, -1], "only the selected tab is a Tab stop");
	setTabRoles(false);
	assert.deepEqual([els.tablist.attrs.role, els.toggleBtn.attrs.role, els.rowList.attrs.role, els.toggleBtn.attrs["aria-selected"]], [undefined, undefined, undefined, undefined]);
	assert.equal(els.toggleBtn.tabIndex, 0);
});

test("in two columns the tab roles leave the rows' group role alone (layout/dock.js gives it back)", () => {
	const { els, setTabRoles } = tabRig({ chatShown: true, twoColumns: true });
	setTabRoles(true);
	assert.equal(els.rowList.attrs.role, "group");
	setTabRoles(false);
	assert.equal(els.rowList.attrs.role, "group");
});

test("Left & Right on a tab select & focus the other tab, and stop there", () => {
	const { els, focused, setTabRoles, handleTabKey } = tabRig({ chatShown: true });
	setTabRoles(true);
	for (const [key, target, want] of [["ArrowRight", "toggleBtn", "chatTab"], ["ArrowLeft", "chatTab", "toggleBtn"], ["ArrowLeft", "toggleBtn", "chatTab"]]) {
		const e = { key, target: els[target], stopped: false, prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
		handleTabKey(e);
		assert.equal(focused.at(-1), els[want], `${key} on ${target}`);
		assert.equal(els[want].attrs["aria-selected"], "true");
		assert.equal(els.chatPane.hidden, want !== "chatTab");
		assert.ok(e.stopped && e.prevented);
	}
});

test("without the chat tab Left & Right on the toggle are the page's", () => {
	const { els, focused, handleTabKey } = tabRig();
	const e = { key: "ArrowRight", target: els.toggleBtn, stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; } };
	const acted = [];
	handleTabKey(e);
	panelKey(acted, { rowList: { hidden: false, children: [], contains: () => false } })(e); // THE KEY GOES ON TO THE PANEL (handlePanelKey), FOCUS ON THE TOGGLE & NOT IN THE ROWS
	assert.equal(e.stopped, false);
	assert.deepEqual([focused, acted], [[], []]);
});

test("the play page's Moves toggle and rows have no tab roles until the chat starts", () => {
	const html = readSrc("js/pages/play/play.html");
	assert.doesNotMatch(html.match(/<div id="moveListTablist"[^>]*>/)[0], /role=/);
	assert.doesNotMatch(html.match(/<button id="moveListToggle"[^>]*>/)[0], /role=|aria-selected/);
	assert.doesNotMatch(html.match(/<ol id="moveListRows"[^>]*>/)[0], /role=/);
});

test("closing the sheet asks for a frame, so the panel is placed for the page as it is now", () => {
	const scope = { sheet: false, hiddenBeforeSheet: true, placedFor: "x", panel: el(), game: { refresh: false }, selectTab: () => {} };
	const setSheet = new Function(...Object.keys(scope), `${cutFunction(source("gameplay/movelist/index.js"), "setSheet")} return { setSheet, game };`)(...Object.values(scope));
	setSheet.setSheet(true);
	setSheet.setSheet(false);
	assert.equal(setSheet.game.refresh, true);
});

test("one player's messages in a row are one group, the other player's or a pause of GROUP_GAP start the next", () => {
	assert.equal(GROUP_GAP, 5 * 60 * 1000);
	const groups = groupMessages([
		{ color: "b", at: 1000, text: "Good luck" },
		{ color: "w", at: 2000, text: "Good luck" },
		{ color: "w", at: 3000, text: "You too" },
		{ color: "w", at: 3000 + GROUP_GAP, text: "Still there?" },
		{ color: "b", at: 9000 + GROUP_GAP, text: "Yes" },
	]);
	assert.deepEqual(groups.map((group) => [group.color, group.at, group.messages.map((message) => message.text)]), [
		["b", 1000, ["Good luck"]],
		["w", 2000, ["Good luck", "You too"]],
		["w", 3000 + GROUP_GAP, ["Still there?"]],
		["b", 9000 + GROUP_GAP, ["Yes"]],
	]);
	assert.deepEqual(groupMessages([]), []);
});

test("the client's send limits match the server's flood limits", () => {
	const server = require("../../../server/utils/chatLimits.js");
	assert.equal(SEND_GAP, server.GAP_MS);
	assert.deepEqual(SEND_WINDOW, server.WINDOW);
	assert.equal(REPEAT_MS, server.REPEAT_MS);
});

test("sendWait waits out the second between messages quietly, a full window says Slow down, the same text says You already said that", () => {
	assert.deepEqual(sendWait([], "Hi", 0), { wait: 0, message: "" });
	assert.deepEqual(sendWait([{ at: 1000, text: "Hi" }], "Yo", 1400), { wait: 600, message: "" });
	const eight = Array.from({ length: 8 }, (_, i) => ({ at: 1000 + i * 1000, text: `m${i}` }));
	assert.deepEqual(sendWait(eight, "new", 9500), { wait: 20000 - 8500, message: "Slow down" });
	assert.deepEqual(sendWait(eight, "new", 21000), { wait: 0, message: "" }, "the oldest left the window");
	assert.deepEqual(sendWait([{ at: 1000, text: "Good luck" }], "Good luck", 3000), { wait: 28000, message: "You already said that" });
	assert.deepEqual(sendWait([{ at: 1000, text: "Good luck" }], "", 3000), { wait: 0, message: "" }, "any text: the repeat doesn't hold Send");
});

test("sendWait agrees with the server's check for the same sends", () => {
	let clock = 0;
	const limits = require("../../../server/utils/chatLimits.js").createChatLimits(() => clock);
	const sent = [];
	for (const [at, text] of [[0, "a"], [500, "b"], [1000, "a"], [2000, "a"], [3000, "c"], [4000, "d"], [5000, "e"], [6000, "f"], [7000, "g"], [8000, "h"], [9000, "i"], [21000, "j"]]) {
		clock = at;
		const refused = limits.check("p", text);
		assert.equal(sendWait(sent, text, at).wait > 0, refused !== null, `${text} at ${at}`);
		if (!refused) { sent.push({ at, text }); }
	}
});

test("sendWait counts a repeat the way the server does: spaces, full-width forms and invisible characters don't make it new", () => {
	const { cleanChat } = require("../../../server/utils/chatFilter.js");
	for (const text of ["gg ", " gg", "g\u200bg", "\uff47\uff47"]) {
		assert.deepEqual(sendWait([{ at: 0, text: "gg" }], text, 2000), { wait: 28000, message: "You already said that" }, JSON.stringify(text));
		assert.equal(cleanChat(text, []).text, "gg", "the server cleans it to the same text");
	}
	assert.equal(sendWait([{ at: 0, text: "good  game" }], "good game", 2000).message, "You already said that", "two spaces inside");
	assert.equal(sendWait([{ at: 0, text: "gg" }], "ggg", 2000).wait, 0);
});

test("tooLong counts characters after tidying, as the server does: 200 emoji fit, 201 don't, spaces around don't count", () => {
	const { cleanChat } = require("../../../server/utils/chatFilter.js");
	for (const text of ["😀".repeat(CHAT_MAX_LENGTH), "a".repeat(CHAT_MAX_LENGTH), `  ${"a".repeat(CHAT_MAX_LENGTH)}\u200b `, "👍🏽".repeat(CHAT_MAX_LENGTH / 2)]) {
		assert.equal(tooLong(text), false, text.length);
		assert.equal(cleanChat(text, []).status, undefined, "the server keeps it");
	}
	for (const text of ["😀".repeat(CHAT_MAX_LENGTH + 1), "a".repeat(CHAT_MAX_LENGTH + 1)]) {
		assert.equal(tooLong(text), true);
		assert.equal(cleanChat(text, []).message, "Message too long", "the server refuses it");
	}
});

test("the chat box has no maxlength: it would count an emoji as two", () => {
	const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../src/js/pages/play/play.html"), "utf8");
	assert.match(html, /<input id="chatInput"[^>]*>/);
	assert.doesNotMatch(html.match(/<input id="chatInput"[^>]*>/)[0], /maxlength/);
});

test("parseSent reads back the stored sends: well formed entries only, the newest 8, junk reads as none", () => {
	assert.deepEqual(parseSent(JSON.stringify([{ at: 1, text: "a" }, { at: "x", text: "b" }, null, { at: 2 }, { at: 3, text: "c" }])), [{ at: 1, text: "a" }, { at: 3, text: "c" }]);
	assert.equal(parseSent(JSON.stringify(Array.from({ length: 12 }, (_, i) => ({ at: i, text: `${i}` })))).length, 8);
	assert.deepEqual(parseSent("not json"), []);
	assert.deepEqual(parseSent("{}"), []);
});
