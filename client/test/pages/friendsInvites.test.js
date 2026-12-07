// THE FRIENDS PAGE'S INVITES: EACH INVITE TO THE PLAYER IS A ROW WITH ACCEPT & DECLINE IN WAITING ON YOU, THE SENT INVITE OR CHALLENGE LINK FILLS ITS STATIC ROW
// BY ID IN THE CHALLENGE BOX. WAITING ON YOU HIDES WHEN NOTHING WAITS & ITS NOTE IS EMPTY. THE PAGE NEEDS ITS DOM AS IT LOADS, SO THE FUNCTIONS' SOURCE IS RUN ON STUB ELEMENTS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const invites = src("friends/invites.js");
const friendsPage = src("friends/index.js");
const { t } = makeI18n({ lang: "en", words: {} });

// A MINIMAL ELEMENT: innerHTML IS KEPT AS A STRING, ONLY ITS EMPTY <span>/<button class=...> SLOTS BECOME CHILDREN (THE ROW FILLS THEM)
function el(tag) {
	const node = {
		tagName: tag.toUpperCase(), children: [], attributes: {}, listeners: {}, hidden: false, innerText: "", className: "", html: "",
		get innerHTML() { return node.html; },
		set innerHTML(html) {
			node.html = html;
			for (const [, slot, className] of html.matchAll(/<(span|button) class="([^"]+)"[^>]*><\/\1>/g)) { const kid = el(slot); kid.className = className; node.children.push(kid); }
		},
		append(...kids) { node.children.push(...kids); },
		replaceChildren(...kids) { node.children = kids; },
		setAttribute(name, value) { node.attributes[name] = String(value); },
		addEventListener(type, fn) { node.listeners[type] = fn; },
		querySelectorAll: (selector) => node.children.filter((kid) => (selector.startsWith(".") ? kid.className.split(" ").includes(selector.slice(1)) : kid.tagName == selector.toUpperCase())),
		querySelector: (selector) => node.querySelectorAll(selector)[0] ?? null,
	};
	return node;
}
const document = { createElement: el };

function drawInvites(list, { confirmAccept = null } = {}) {
	const inviteList = el("ul");
	const calls = [];
	new Function("invites", "document", "inviteList", "t", "colorText", "confirmAccept", "handleAccept", "handleDecline", body(invites, "listInvites"))(
		list, document, inviteList, t, (color) => `You play ${color}`, confirmAccept,
		(e, id) => calls.push(`accept:${id}`), (e, id) => calls.push(`decline:${id}`));
	return { inviteList, calls };
}
const text = (row, className) => row.querySelector(`.${className}`).innerText;
const buttons = (row) => row.querySelectorAll("button");

test("two invites draw two rows, each naming who invited you and your color, with Accept then Decline", () => {
	const { inviteList, calls } = drawInvites([{ game_id: "g1", name: "Bob", player_color: "black" }, { game_id: "g2", name: "Ann", player_color: "white" }]);
	assert.equal(inviteList.children.length, 2);
	assert.equal(inviteList.hidden, false);
	assert.equal(text(inviteList.children[0], "inviteName"), "Bob invited you");
	assert.equal(text(inviteList.children[1], "inviteParams"), "You play white");
	for (const row of inviteList.children) {
		assert.equal(row.tagName, "LI");
		assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Accept", "btn btnCream"], ["Decline", "btn btnLine"]]);
		buttons(row).forEach((b) => b.listeners.click({}));
	}
	assert.deepEqual(calls, ["accept:g1", "decline:g1", "accept:g2", "decline:g2"]);
});

test("a name holding <b> shows as text, never as markup", () => {
	const { inviteList } = drawInvites([{ game_id: "g1", name: "<b>Bob</b>", player_color: "black" }]);
	const row = inviteList.children[0];
	assert.equal(text(row, "inviteName"), "<b>Bob</b> invited you");
	assert.doesNotMatch(row.innerHTML, /Bob/, "the name only ever goes in through innerText");
});

test("an invite with no name says a friend invited you", () => {
	const { inviteList } = drawInvites([{ game_id: "g1", player_color: "black" }]);
	assert.equal(text(inviteList.children[0], "inviteName"), "A friend invited you");
});

test("Accept still warns after a redraw while its forfeit is pending", () => {
	const { inviteList } = drawInvites([{ game_id: "g1", name: "Bob" }], { confirmAccept: "g1" });
	assert.equal(buttons(inviteList.children[0])[0].innerText, "Forfeit & accept");
});

test("no invites leaves #inviteList empty and hidden", () => {
	const { inviteList } = drawInvites([]);
	assert.equal(inviteList.children.length, 0);
	assert.equal(inviteList.hidden, true);
});

/** loadInvites on stubs, returning the static elements it fills */
function loadInvites(gameData) {
	const ids = { sentInviteText: el("span"), challengeLinkField: el("div"), challengeLinkInput: el("input"), cancelInviteBtn: el("button"), sentInvite: Object.assign(el("div"), { hidden: true }), inviteCount: el("span") };
	new Function("gameData", "listInvites", "t", "colorText", "window", ...Object.keys(ids), `let SENT_INVITE_ID;${body(invites, "loadInvites")}`)(
		gameData, () => {}, t, (color) => `You play ${color}`, { location: { origin: "https://x" } }, ...Object.values(ids));
	return ids;
}

test("a challenge link fills the sent row by id: its link and Cancel", () => {
	const ids = loadInvites({ sent_invite: { game_id: "s1", open_seat: true, player_color: "white" } });
	assert.equal(ids.sentInvite.hidden, false);
	assert.match(ids.sentInviteText.innerText, /^Challenge link \/\/ You play white/);
	assert.equal(ids.challengeLinkField.hidden, false);
	assert.equal(ids.challengeLinkInput.value, "https://x/play/s1");
	assert.equal(ids.cancelInviteBtn.innerText, "Cancel");
	assert.match(friendsPage, /cancelInviteBtn = document\.getElementById\("cancelInvite"\)/);
});

test("an invite sent to a friend names them and reads Cancel invite, with no link", () => {
	const ids = loadInvites({ sent_invite: { game_id: "s1", name: "Bob", player_color: "black" } });
	assert.match(ids.sentInviteText.innerText, /^Invite sent to Bob/);
	assert.equal(ids.challengeLinkField.hidden, true);
	assert.equal(ids.challengeLinkInput.value, "");
	assert.equal(ids.cancelInviteBtn.innerText, "Cancel invite");
});

test("with nothing sent the sent row hides, and no invites line is touched", () => {
	const ids = loadInvites({});
	assert.equal(ids.sentInvite.hidden, true);
	assert.equal(`${ids.inviteCount.textContent}`, "0");
	assert.doesNotMatch(invites, /noInvites/);
});

test("Game invites counts the invites to the player", () => {
	const ids = loadInvites({ received_invites: [{ game_id: "g1" }, { game_id: "g2" }] });
	assert.equal(`${ids.inviteCount.textContent}`, "2");
});

test("Copy link reports in the Challenge box", async () => {
	for (const [clipboard, said] of [[{ writeText: async () => {} }, "Link copied"], [{ writeText: async () => { throw new Error("no"); } }, "Couldn't copy. The link is selected so you can copy it by hand"]]) {
		const multiNote = { innerText: "" }, inviteNote = { innerText: "" };
		const challengeLinkInput = { value: "https://x/play/s1", select() {} };
		await new Function("navigator", "challengeLinkInput", "multiNote", "inviteNote", "t", `return (async () => {${body(invites, "handleCopyChallenge")}\n})();`)(
			{ clipboard }, challengeLinkInput, multiNote, inviteNote, t);
		assert.equal(multiNote.innerText, said);
		assert.equal(inviteNote.innerText, "", "inviteNote is Accept's, in Waiting on you");
	}
});

/** syncWaiting on stubs: lists with this many rows & the note's text */
function syncWaiting({ invites = 0, requests = 0, note = "" }) {
	const ids = { waitingBox: { hidden: true }, inviteList: { children: Array(invites) }, friendRequests: { children: Array(requests) }, inviteNote: { innerText: note }, waitCount: { textContent: "" }, waitingFact: { textContent: "", hidden: true } };
	new Function(...Object.keys(ids), "t", "tn", body(friendsPage, "syncWaiting"))(...Object.values(ids), t, makeI18n({ lang: "en", words: {} }).tn);
	return ids;
}

test("the waiting box stays while its note has text", () => {
	assert.equal(syncWaiting({ note: "That invite was cancelled" }).waitingBox.hidden, false, "the cancelled invite is gone, its note still shows");
	assert.equal(syncWaiting({}).waitingBox.hidden, true, "nothing waits & no note: no box");
	const waiting = syncWaiting({ invites: 2, requests: 1 });
	assert.equal(waiting.waitingBox.hidden, false);
	assert.equal(`${waiting.waitCount.textContent}`, "3");
	assert.equal(waiting.waitingFact.textContent, "3 waiting on you");
	assert.equal(waiting.waitingFact.hidden, false);
	assert.equal(syncWaiting({ note: "x" }).waitingFact.hidden, true, "the head's count only when something waits");
});

test("a redraw keeps the warning and the typed name", () => {
	const draw = body(friendsPage, "drawFriends");
	assert.doesNotMatch(draw, /multiEmailInput\.value/, "a redraw never rewrites the typed username");
	assert.match(draw, /if \(firstLoad[^)]*\) \{ friendColorSelect\.value = /, "the color default is set on the first load only, a redraw keeps the pick");
	assert.equal((draw.match(/friendColorSelect\.value/g) || []).length, 1);
	// THE SAME OPEN FRIEND GAME: THE ACCEPT WARNING & ITS NOTE STAY (listInvites KEEPS "Forfeit & accept", SEE ABOVE)
	const state = { confirmAccept: "g1", inviteNote: { innerText: "This forfeits your game vs Bob" }, resets: 0 };
	const run = (friendGameId) => new Function("gameData", "friendGame", "FRIEND_GAME_ID", "FRIEND_NAME", "confirmAccept", "resetInviteBtn", "inviteNote", "multiEmailBtn", "challengeBox", "showCurrentGame", "hideCurrentGame", "t", "syncState",
		`return (async () => {${body(friendsPage, "loadFriendBox")}\nsyncState(confirmAccept);})();`)(
		{ friend_game_id: "f1" }, friendGameId ? { opponent_name: "Bob" } : null, "f1", "Bob", state.confirmAccept, () => state.resets++, state.inviteNote,
		{ classList: { replace() {} } }, {}, async () => {}, () => {}, t, (value) => { state.confirmAccept = value; });
	return run(true).then(() => {
		assert.deepEqual([state.confirmAccept, state.inviteNote.innerText, state.resets], ["g1", "This forfeits your game vs Bob", 0]);
		return run(false);
	}).then(() => {
		assert.deepEqual([state.confirmAccept, state.inviteNote.innerText, state.resets], [null, "", 1], "the game the warning was about is gone");
	});
});
