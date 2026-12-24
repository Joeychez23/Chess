// THE FRIENDS PAGE'S LISTS: REQUESTS TO THE PLAYER (WAITING ON YOU), THE ONES THEY SENT, & THEIR FRIENDS SPLIT ONLINE / OFFLINE, EACH HIDDEN WHEN EMPTY, "No friends yet" WHEN THEY HAVE NO FRIENDS.
// THE ROWS: ONE LINE EACH, THE NAME LINKS TO THE PROFILE, ONLINE, IN A GAME OR OFFLINE WITH A DOT, WATCH & CHALLENGE. NO PROFILE OR REMOVE (REMOVE IS ON THE PROFILE PAGE).
// friends.js IMPORTS ITS ELEMENTS FROM page.js, WHICH READS THEM FROM THE PAGE AS IT LOADS, SO ITS SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readSrc, strictFunction } = require("../helpers/source.js");
const { makeI18n } = require("../../src/js/i18n/index.js");

const source = readSrc("js/pages/friends/friends.js")
	.replace(/^import [\s\S]*?;$/gm, "").replace(/^const \{[^}]*\} = require\(.*\);$/gm, "").replace(/^export /gm, "");

class El { // JUST ENOUGH DOM FOR friends.js: innerHTML IS KEPT AS A STRING, ONLY ITS EMPTY <span class=...> SLOTS BECOME CHILDREN (A REQUEST ROW FILLS THEM)
	constructor(tag) { Object.assign(this, { tagName: tag.toUpperCase(), children: [], className: "", innerText: "", textContent: "", innerHTML: "", href: "", type: "", hidden: false, value: "", listeners: [], attributes: {} }); }
	get innerHTML() { return this.html; }
	set innerHTML(html) {
		this.html = html;
		for (const [, className] of html.matchAll(/<span class="([^"]+)"><\/span>/g)) { const slot = new El("span"); slot.className = className; this.children.push(slot); }
	}
	setAttribute(name, value) { this.attributes[name] = String(value); }
	append(...nodes) { this.children.push(...nodes); }
	replaceChildren(...nodes) { this.children = nodes; }
	addEventListener(type, listener) { if (type == "click") { this.listeners.push(listener); } }
	click() { return Promise.all(this.listeners.map((listener) => listener())); }
	focus() {}
	all() { return this.children.flatMap((child) => typeof child == "string" ? [] : [child, ...child.all()]); }
	text() { return this.children.map((child) => typeof child == "string" ? child : child.text()).join("") + this.innerText + this.textContent; }
	querySelectorAll(selector) { return this.all().filter((e) => selector.startsWith(".") ? e.className.split(" ").includes(selector.slice(1)) : e.tagName == selector.toUpperCase()); }
	querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

function loadRows({ answer = { status: 200 }, confirm = null } = {}) {
	const els = {
		friendRequests: new El("ul"), sentRequests: new El("ul"), onlineList: new El("ul"), offlineList: new El("ul"), noFriends: new El("p"), friendNote: new El("p"), inviteNote: new El("p"),
		addFriendInput: new El("input"), addFriendBtn: new El("button"), multiEmailInput: new El("input"),
		requestCount: new El("span"), sentCount: new El("span"), onlineCount: new El("span"), offlineCount: new El("span"), friendCount: new El("span"), onlineFact: new El("p"),
	};
	const calls = [];
	const document = { createElement: (tag) => new El(tag) };
	const { t, tm } = makeI18n({ lang: "en", words: {} });
	const deps = { ...els, document, t, tm, state: { confirmAccept: confirm }, USER_URL: "", refreshFriends: async () => calls.push("refresh"), syncWaiting: () => calls.push("sync"), isUsername: () => true, clearPlayerSearch: () => {}, resetInviteBtn: () => {}, friendAction: async () => answer };
	const module = strictFunction(...Object.keys(deps), `${source}\nreturn { loadFriends, friendLine, handleAddFriend };`)(...Object.values(deps));
	return { ...module, ...els, calls };
}

const buttons = (row) => row.querySelectorAll("button");

test("a name is shown as text, never as HTML, and links to the profile", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "<b>x</b>", online: true });
	assert.equal(row.tagName, "LI");
	const link = row.querySelector(".who").querySelector("a");
	assert.equal(link.href, "/u/%3Cb%3Ex%3C%2Fb%3E");
	assert.equal(link.text(), "<b>x</b>");
	assert.ok(!row.all().some((e) => e.innerHTML.includes("<b>")));
});

test("an online friend: a dot, Online and a cream Challenge", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "Bob", online: true });
	assert.equal(row.querySelector(".dot").className, "dot");
	assert.equal(row.querySelector(".spec").text(), "Online");
	assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Challenge", "btn btnCream"]]);
});

test("an offline friend's Challenge is outlined", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "Bob", online: false });
	assert.equal(row.className, "offline", "the row dims");
	assert.equal(row.querySelector(".dot").className, "dot off");
	assert.equal(row.querySelector(".spec").text(), "Offline");
	assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Challenge", "btn btnLine"]]);
});

test("a friend in a watchable game reads In a game with Watch", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "Bob", online: true, watch_game_id: "g 1" });
	assert.equal(row.querySelector(".spec").text(), "In a game");
	assert.equal(row.className, "");
	assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Watch", "btn btnLine"], ["Challenge", "btn btnCream"]]);
	globalThis.window = { location: { href: "" } };
	buttons(row)[0].click();
	assert.equal(globalThis.window.location.href, "/watch/g%201");
	delete globalThis.window;
});

test("Challenge puts their name in the invite box", () => {
	const rows = loadRows();
	buttons(rows.friendLine({ username: "Bob", online: false }))[0].click();
	assert.equal(rows.multiEmailInput.value, "Bob");
});

test("the friends list has no Profile or Remove buttons", () => {
	const rows = loadRows();
	rows.loadFriends({ status: 200, sent: [], received: [], friends: [{ username: "Bob", online: true, watch_game_id: "g1" }, { username: "Cara", online: false }] });
	assert.equal(rows.onlineList.children.length + rows.offlineList.children.length, 2);
	const texts = [rows.onlineList, rows.offlineList].flatMap((list) => list.querySelectorAll("button")).map((b) => b.innerText);
	assert.deepEqual(texts, ["Watch", "Challenge", "Challenge"]);
	assert.ok(!/confirmRemove|handleRemoveFriend/.test(source));
});

const friendData = ({ friends = [], sent = [], received = [] }) => ({ status: 200, friends, sent, received });
const rowTexts = (list) => list.children.map((row) => row.text());

test("each list draws its own rows: requests to the player, the ones they sent, then their friends online and offline", () => {
	const box = loadRows();
	box.loadFriends(friendData({ received: [{ username: "Ann" }], sent: [{ username: "Bob" }], friends: [{ username: "Cy", online: true }, { username: "Di", online: false }, { username: "Ed", online: true }] }));
	assert.equal(box.friendRequests.children.length, 1);
	assert.match(rowTexts(box.friendRequests)[0], /Ann/);
	assert.match(rowTexts(box.sentRequests)[0], /Bob/);
	assert.deepEqual(rowTexts(box.onlineList).map((text) => text.match(/Cy|Ed/)[0]), ["Cy", "Ed"], "online as the server sends them");
	assert.deepEqual(rowTexts(box.offlineList).map((text) => text.match(/Di/)[0]), ["Di"]);
	assert.deepEqual([box.requestCount, box.sentCount, box.onlineCount, box.offlineCount, box.friendCount].map((count) => `${count.textContent}`), ["1", "1", "2", "1", "3"]);
	assert.match(box.onlineFact.text(), /^2 of 3 online$/);
	assert.equal(box.onlineFact.hidden, false);
	assert.equal(box.noFriends.hidden, true);
});

test("an empty group hides with its heading", () => {
	const box = loadRows();
	box.loadFriends(friendData({ friends: [{ username: "Di", online: false }] }));
	assert.equal(box.onlineList.hidden, true, "no one online: the Online group hides (friends.css hides a group whose list is hidden)");
	assert.equal(box.offlineList.hidden, false);
	box.loadFriends(friendData({ friends: [{ username: "Cy", online: true }] }));
	assert.equal(box.onlineList.hidden, false);
	assert.equal(box.offlineList.hidden, true, "everyone online: the Offline group hides");
});

test("No friends yet shows whenever there are no friends, a sent request or not", () => {
	const box = loadRows();
	box.loadFriends(friendData({ sent: [{ username: "Bob" }] }));
	assert.equal(box.friendRequests.hidden, true);
	assert.equal(box.onlineList.hidden, true);
	assert.equal(box.offlineList.hidden, true);
	assert.equal(box.sentRequests.hidden, false);
	assert.equal(box.noFriends.hidden, false);
	assert.equal(box.onlineFact.hidden, true, "no friends: no online count in the head");
});

test("a failed read keeps what is on screen", () => {
	const box = loadRows();
	box.loadFriends(friendData({ friends: [{ username: "Cy", online: true }] }));
	box.loadFriends({ status: 500 });
	assert.equal(box.onlineList.children.length, 1);
});

test("a friend request's error shows in Waiting on you", async () => {
	const box = loadRows({ answer: { status: 404, message: "Request not found" } });
	box.loadFriends(friendData({ received: [{ username: "Ann" }] }));
	await box.friendRequests.children[0].querySelectorAll("button")[0].click();
	assert.equal(box.inviteNote.innerText, "Request not found");
	assert.equal(box.friendNote.innerText, "", "the roster's note is for Add & Cancel");
	assert.deepEqual(box.calls, ["refresh", "sync"], "the note is set after the redraw, then the box is kept up for it");
});

test("a friend request's press keeps a pending Accept warning", async () => {
	const box = loadRows({ confirm: "i1" });
	box.loadFriends(friendData({ received: [{ username: "Ann" }] }));
	box.inviteNote.innerText = "This forfeits your game vs Bob, so they win. Press again to accept.";
	await box.friendRequests.children[0].querySelectorAll("button")[0].click();
	assert.equal(box.inviteNote.innerText, "This forfeits your game vs Bob, so they win. Press again to accept.", "the invite's button still says Forfeit & accept");
});

test("a friend request's failed press keeps a pending Accept warning and shows its error in the roster", async () => {
	const box = loadRows({ confirm: "i1", answer: { status: 404, message: "No player has that username" } });
	box.loadFriends(friendData({ received: [{ username: "Ann" }] }));
	box.inviteNote.innerText = "This forfeits your game vs Bob, so they win. Press again to accept.";
	await box.friendRequests.children[0].querySelectorAll("button")[0].click();
	assert.equal(box.inviteNote.innerText, "This forfeits your game vs Bob, so they win. Press again to accept.");
	assert.equal(box.friendNote.innerText, "No player has that username");
});

test("Add friend's error stays in the roster", async () => {
	const box = loadRows({ answer: { status: 404, message: "No player has that username" } });
	box.addFriendInput.value = "Zed";
	await box.handleAddFriend({ preventDefault() {}, stopPropagation() {} });
	assert.equal(box.friendNote.innerText, "No player has that username");
	assert.equal(box.inviteNote.innerText, "");
});

test("the page hands its row drawer to the shared redraw before it first loads the lists", () => {
	const entry = readSrc("js/pages/friends/index.js");
	const hand = entry.search(/^drawFriendsWith\(drawFriends\);/m), start = entry.search(/^startFriends\(\);/m);
	assert.ok(hand !== -1 && start !== -1 && hand < start); // WITHOUT THE HAND-OFF refreshFriends (page.js) HAS NOTHING TO DRAW WITH: THE LISTS STAY EMPTY
});
