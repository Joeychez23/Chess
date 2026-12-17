/*
 *  chatOnScreen.test.js  --  chess frontend tests
 *	Moves & chat side by side (#moveList.twoColumns, the board-on-the-left layout with a panel at least 500px wide): the chat is on
 *	screen whichever tab was last selected (chat/rules.js chatOnScreen), so its messages count as seen & the strip stays hidden; the
 *	menu's Chat item never opens the sheet there (chat/index.js handleOpenSheet). Leaving the two columns returns to the tab before.
 *	The panel's input to that rule (movelist/index.js chatOnScreen): the closed peek sheet hides the chat, two columns show it
 *
 */

const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, cutFunction, runFunctions } = require("../helpers/source.js");
const { chatOnScreen, unread } = require("../../src/js/gameplay/chat/rules.js");

/** Top-level functions of chat/index.js, built together with the given names in their scope */
const load = (names, scope) => runFunctions(readSrc("js/gameplay/chat/index.js"), names, scope);

const shownPanel = { sheet: false, panelShown: true, onMonitor: false };

test("in two columns with the chat tab the chat is on screen whichever tab was last selected", () => {
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false, twoColumns: true, chatTab: true }), true); // THE MOVES TAB WAS LAST
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: true, twoColumns: true, chatTab: true }), true); // THE CHAT TAB WAS LAST
});

test("in two columns without the chat tab (an AI game, chat off) the chat is not on screen", () => {
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false, twoColumns: true, chatTab: false }), false);
});

test("in two columns the chat is still off screen on the 3D monitor or with the panel hidden", () => {
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false, onMonitor: true, twoColumns: true, chatTab: true }), false);
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false, panelShown: false, twoColumns: true, chatTab: true }), false);
});

test("outside two columns the chat is on screen only on its own tab", () => {
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false, twoColumns: false, chatTab: true }), false); // THE MOVES TAB
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: true, twoColumns: false, chatTab: true }), true); // THE CHAT TAB
});

test("a hidden browser tab shows no chat, even the open sheet: its messages stay unread", () => {
	assert.equal(chatOnScreen({ ...shownPanel, hidden: true, paneShown: true }), false);
	assert.equal(chatOnScreen({ ...shownPanel, hidden: true, sheet: true, paneShown: false }), false);
	assert.equal(chatOnScreen({ ...shownPanel, hidden: true, paneShown: false, twoColumns: true, chatTab: true }), false);
	assert.equal(chatOnScreen({ ...shownPanel, hidden: false, paneShown: true }), true);
});

test("coming back to the browser tab marks the chat seen when it is on screen", () => {
	const source = readSrc("js/gameplay/chat/index.js");
	assert.match(source, /document\.addEventListener\("visibilitychange", function \(\) \{ if \(chatOnScreen\(\)\) \{ markSeen\(\); \} \}\)/);
});

test("without the two columns state the chat is on screen as before", () => {
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: false }), false);
	assert.equal(chatOnScreen({ ...shownPanel, paneShown: true }), true);
	assert.equal(chatOnScreen({ sheet: true, paneShown: false, panelShown: false, onMonitor: true }), true);
});

test("marking the chat seen clears the unread count & hides the strip", () => {
	const element = () => ({ hidden: false, textContent: "", setAttribute() {} });
	const scope = {
		chat: { myColor: "w", opponentName: "Ann", muted: false, seenAt: 0, messages: [{ color: "b", at: 5, text: "hi" }], gameId: "g" },
		unread, messageText: (text) => text, t: (text) => text, tn: (text) => text, writeStorage() {}, SEEN_KEY: "chat-seen:",
		chatUnread: element(), optChatUnread: element(), chatStrip: element(), chatStripCount: element(), chatStripName: element(), chatStripText: element(),
		chatTab: element(), optChat: element(), peekSheet: () => ({ setUnread() {} }), syncMenuItem() {},
	};
	const { markSeen } = load(["markSeen", "showUnread"], scope); // WHAT render() DOES WHEN chatOnScreen() IS TRUE
	markSeen();
	assert.equal(scope.chat.seenAt, 5);
	assert.equal(scope.chatUnread.textContent, "");
	assert.equal(scope.chatStrip.hidden, true);
});

for (const twoColumns of [true, false]) {
	test(`the menu's Chat item ${twoColumns ? "never opens the sheet in two columns" : "opens the sheet outside two columns"}`, () => {
		const sheets = [];
		const focus = [];
		const scope = {
			panel: { classList: { contains: (name) => name === "twoColumns" && twoColumns } },
			closeMenu() {}, setSheet: (open) => sheets.push(open), listenViewport() {}, placeSheet() {},
			chatClose: { hidden: true, focus: () => focus.push("close") }, chatInput: { focus: () => focus.push("input") },
		};
		const { handleOpenSheet } = load(["handleOpenSheet"], scope);
		handleOpenSheet({ preventDefault() {} });
		assert.deepEqual(sheets, twoColumns ? [] : [true]);
		assert.deepEqual(focus, twoColumns ? ["input"] : ["close"]);
	});
}

// ---------------------------------------------------------------- //
// A friend game's chat inside the closed sheet is hidden, so its messages stay unread (movelist/index.js chatOnScreen)
// ---------------------------------------------------------------- //

describe("chat inside the peek sheet", () => {
	const body = cutFunction(readSrc("js/gameplay/movelist/index.js"), "chatOnScreen");

	function load(sheetState) {
		const scope = {
			peekSheet: () => sheetState,
			chatShowing: () => true, // THE PANEL SHOWN WITH ITS CHAT PANE
			document: { hidden: false },
			sheet: false, chatPane: { hidden: false }, panel: { hidden: false, hasAttribute: () => false, classList: { contains: () => false } }, chatTab: { hidden: true },
		};
		return new Function(...Object.keys(scope), `${body} return chatOnScreen;`)(...Object.values(scope));
	}

	test("the closed sheet hides the chat: not on screen, so its messages stay unread", () => {
		assert.equal(load({ isActive: () => true, isOpen: () => false })(), false);
	});

	test("the open sheet shows it, and no sheet leaves the panel's own rule", () => {
		assert.equal(load({ isActive: () => true, isOpen: () => true })(), true);
		assert.equal(load({ isActive: () => false, isOpen: () => false })(), true);
	});
});

// ---------------------------------------------------------------- //
// The panel's side of it (movelist/index.js chatOnScreen): two columns & the chat tab are passed to the rule
// ---------------------------------------------------------------- //

test("the panel tells the chat when it shows in two columns", () => {
	const source = readSrc("js/gameplay/movelist/index.js");
	const body = source.slice(source.indexOf("export function chatOnScreen"), source.indexOf("}", source.indexOf("return chatShowing")));
	assert.match(body, /twoColumns: panel\.classList\.contains\("twoColumns"\)/);
	assert.match(body, /chatTab: !chatTab\.hidden/);
});
