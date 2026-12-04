// HOME'S FRIENDS PANEL: ONLINE FIRST, SIX SHOWN WITH AN EXPAND, THE NAME LINKS TO THE PROFILE & UP TO FOUR ONLINE FRIENDS AS QUICK PICKS.
// friends.js IMPORTS ITS ELEMENTS FROM index.js, WHICH STARTS HOME, SO ITS SOURCE IS RUN ON STUBS (AS homeChallenge.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/friends.js"), "utf8")
	.replace(/^import [\s\S]*?;$/gm, "").replace(/^const \{[^}]*\} = require\(.*\);$/gm, "").replace(/^export /gm, "");

class El { // JUST ENOUGH DOM FOR friends.js
	constructor(tag) { Object.assign(this, { tagName: tag.toUpperCase(), children: [], className: "", innerText: "", hidden: false, value: "", listeners: [], attributes: {} }); }
	setAttribute(name, value) { this.attributes[name] = String(value); }
	append(...nodes) { this.children.push(...nodes); }
	replaceChildren(...nodes) { this.children = nodes; }
	addEventListener(type, listener) { if (type == "click") { this.listeners.push(listener); } }
	click() { this.listeners.forEach((listener) => listener()); this.onclick?.(); }
	focus() {}
	all() { return this.children.flatMap((child) => [child, ...child.all()]); }
	querySelectorAll(selector) { return this.all().filter((e) => e.className.split(" ").includes(selector.slice(1))); }
	querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

function loadPanel() {
	const ids = { friendsAll: new El("button"), friendPicks: new El("div") };
	const els = { friendRequests: new El("ul"), sentRequests: new El("ul"), friendList: new El("ul"), friendNote: new El("p"), addFriendInput: new El("input"), addFriendBtn: new El("button"), multiEmailInput: new El("input") };
	const document = { createElement: (tag) => new El(tag), getElementById: (id) => ids[id] ?? null };
	const { t, tm } = makeI18n({ lang: "en", words: {} });
	const deps = { ...els, document, t, tm, USER_URL: "", refreshHome: async () => {}, validateUsername: () => true, clearPlayerSearch: () => {}, resetInviteBtn: () => {}, friendAction: async () => ({ status: 200 }) };
	const module = new Function(...Object.keys(deps), `${source}\nreturn { loadFriends, challengeFriend };`)(...Object.values(deps));
	return { ...module, ...els, ...ids };
}

const friendsOf = (list) => ({ status: 200, sent: [], received: [], friends: list.map(([username, online, watch_game_id]) => ({ username, online, watch_game_id })) });
const names = (list) => list.children.map((row) => row.querySelector(".inviteName").innerText);
const buttonTexts = (list) => list.all().filter((e) => e.tagName == "BUTTON").map((b) => b.innerText);

test("eight friends, the last two online: those two come first and six rows are drawn", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"], ["on7", true], ["on8", true]]));
	assert.deepEqual(names(panel.friendList), ["on7", "on8", "f1", "f2", "f3", "f4"]);
	assert.equal(panel.friendsAll.hidden, false);
	assert.equal(panel.friendsAll.innerText, "All 8");
	assert.ok(!buttonTexts(panel.friendList).includes("Remove"));
});

test("expanding shows all eight rows with Remove, and Fewer collapses them", () => {
	const panel = loadPanel();
	const data = friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"], ["on7", true], ["on8", true]]);
	panel.loadFriends(data);
	panel.friendsAll.click();
	assert.equal(panel.friendList.children.length, 8);
	assert.equal(buttonTexts(panel.friendList).filter((text) => text == "Remove").length, 8);
	assert.equal(panel.friendsAll.innerText, "Fewer");
	panel.loadFriends(data); // A REDRAW KEEPS IT OPEN
	assert.equal(panel.friendList.children.length, 8);
	panel.friendsAll.click();
	assert.equal(panel.friendList.children.length, 6);
	assert.ok(!buttonTexts(panel.friendList).includes("Remove"));
});

test("Remove still asks for a second press while expanded", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"], ["f7"]]));
	panel.friendsAll.click();
	const remove = panel.friendList.children[0].all().find((e) => e.innerText == "Remove");
	remove.click();
	assert.equal(remove.innerText, "Press again");
	assert.match(panel.friendNote.innerText, /f1/);
});

test("six friends hide All, and every row shows Remove", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"]]));
	assert.equal(panel.friendList.children.length, 6);
	assert.equal(panel.friendsAll.hidden, true);
	assert.equal(buttonTexts(panel.friendList).filter((text) => text == "Remove").length, 6);
});

test("with six or fewer friends Remove still asks for a second press", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"]]));
	const remove = panel.friendList.children[1].all().find((e) => e.innerText == "Remove");
	remove.click();
	assert.equal(remove.innerText, "Press again");
	assert.match(panel.friendNote.innerText, /f2/);
});

test("the first Remove press relabels only that row's Remove, a Watch keeps its text", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["w1", true, "g1"], ["f2"]]));
	panel.friendList.children[1].all().find((e) => e.innerText == "Remove").click();
	assert.deepEqual(buttonTexts(panel.friendList), ["Watch", "Challenge", "Remove", "Challenge", "Press again"]);
});

test("All sets aria-expanded as it expands and collapses", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"], ["f7"]]));
	assert.equal(panel.friendsAll.attributes["aria-expanded"], "false");
	panel.friendsAll.click();
	assert.equal(panel.friendsAll.attributes["aria-expanded"], "true");
	panel.friendsAll.click();
	assert.equal(panel.friendsAll.attributes["aria-expanded"], "false");
});

test("a redraw down to six or fewer friends leaves the expanded state", () => {
	const panel = loadPanel();
	const eight = friendsOf([["f1"], ["f2"], ["f3"], ["f4"], ["f5"], ["f6"], ["f7"], ["f8"]]);
	panel.loadFriends(eight);
	panel.friendsAll.click();
	panel.loadFriends(friendsOf([["f1"], ["f2"], ["f3"]]));
	assert.equal(panel.friendsAll.attributes["aria-expanded"], "false");
	panel.loadFriends(eight); // REGROWN: COLLAPSED AGAIN, ALL OFFERED
	assert.equal(panel.friendList.children.length, 6);
	assert.equal(panel.friendsAll.innerText, "All 8");
	assert.ok(!buttonTexts(panel.friendList).includes("Remove"));
});

test("a friend's name links to their profile, encoded, and the row has Watch, Challenge and Remove", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["a b", true, "g/1"]]));
	const name = panel.friendList.children[0].querySelector(".inviteName");
	assert.equal(name.tagName, "A");
	assert.equal(name.href, "/u/a%20b");
	assert.deepEqual(buttonTexts(panel.friendList), ["Watch", "Challenge", "Remove"]);
});

test("five online friends draw four picks, and a pick fills the friend username field", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["off"], ["p1", true], ["p2", true], ["p3", true], ["p4", true], ["p5", true]]));
	assert.equal(panel.friendPicks.hidden, false);
	assert.deepEqual(buttonTexts(panel.friendPicks), ["p1", "p2", "p3", "p4"]);
	assert.equal(panel.friendPicks.children[0].attributes["aria-label"], "Challenge p1");
	panel.friendPicks.children[1].click();
	assert.equal(panel.multiEmailInput.value, "p2");
});

test("no friend online hides the picks", () => {
	const panel = loadPanel();
	panel.loadFriends(friendsOf([["f1"], ["f2"]]));
	assert.equal(panel.friendPicks.hidden, true);
	assert.equal(panel.friendPicks.children.length, 0);
});
