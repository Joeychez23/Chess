/*
 *  chatTwoColumns.test.js  --  chess frontend tests
 *	Moves & chat side by side (#moveList.twoColumns, the board-on-the-left layout with a panel at least 500px wide): the chat is on
 *	screen whichever tab was last selected (chat/rules.js chatOnScreen), so its messages count as seen & the strip stays hidden; the
 *	menu's Chat item never opens the sheet there (chat/index.js handleOpenSheet). Leaving the two columns returns to the tab before
 *
 */

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chatOnScreen, unread } = require("../../src/js/gameplay/chat/rules.js");

const CHAT = path.join(__dirname, "../../src/js/gameplay/chat/index.js");

/** Top-level functions of chat/index.js, built together with the given names in their scope */
function load(names, scope) {
	const source = fs.readFileSync(CHAT, "utf8");
	const grab = (name) => {
		const start = source.search(new RegExp(`^(export )?(async )?function ${name}\\(`, "m"));
		assert.notEqual(start, -1, `${name} is in chat/index.js`);
		return source.slice(start, source.indexOf("\n}", start) + 2).replace(/^export /, "");
	};
	return new Function(...Object.keys(scope), `${names.map(grab).join("\n")} return { ${names.join(", ")} };`)(...Object.values(scope));
}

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
