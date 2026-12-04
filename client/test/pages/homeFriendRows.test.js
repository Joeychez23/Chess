// HOME'S FRIEND ROWS: ONE LINE EACH, THE NAME LINKS TO THE PROFILE, ONLINE OR OFFLINE WITH A DOT, WATCH & CHALLENGE. NO PROFILE OR REMOVE (REMOVE IS ON THE PROFILE PAGE).
// friends.js IMPORTS ITS ELEMENTS FROM index.js, WHICH STARTS HOME, SO ITS SOURCE IS RUN ON STUBS
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/friends.js"), "utf8")
	.replace(/^import [\s\S]*?;$/gm, "").replace(/^const \{[^}]*\} = require\(.*\);$/gm, "").replace(/^export /gm, "");

class El { // JUST ENOUGH DOM FOR friends.js: innerHTML IS KEPT AS A STRING, NEVER PARSED
	constructor(tag) { Object.assign(this, { tagName: tag.toUpperCase(), children: [], className: "", innerText: "", textContent: "", innerHTML: "", href: "", type: "", hidden: false, value: "", listeners: [], attributes: {} }); }
	setAttribute(name, value) { this.attributes[name] = String(value); }
	append(...nodes) { this.children.push(...nodes); }
	replaceChildren(...nodes) { this.children = nodes; }
	addEventListener(type, listener) { if (type == "click") { this.listeners.push(listener); } }
	click() { this.listeners.forEach((listener) => listener()); }
	focus() {}
	all() { return this.children.flatMap((child) => typeof child == "string" ? [] : [child, ...child.all()]); }
	text() { return this.children.map((child) => typeof child == "string" ? child : child.text()).join("") + this.innerText + this.textContent; }
	querySelectorAll(selector) { return this.all().filter((e) => selector.startsWith(".") ? e.className.split(" ").includes(selector.slice(1)) : e.tagName == selector.toUpperCase()); }
	querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}

function loadRows() {
	const els = { friendRequests: new El("ul"), sentRequests: new El("ul"), friendList: new El("ul"), noFriends: new El("p"), friendNote: new El("p"), addFriendInput: new El("input"), addFriendBtn: new El("button"), multiEmailInput: new El("input") };
	const document = { createElement: (tag) => new El(tag) };
	const { t, tm } = makeI18n({ lang: "en", words: {} });
	const deps = { ...els, document, t, tm, USER_URL: "", refreshHome: async () => {}, validateUsername: () => true, clearPlayerSearch: () => {}, resetInviteBtn: () => {}, friendAction: async () => ({ status: 200 }) };
	const module = new Function(...Object.keys(deps), `${source}\nreturn { loadFriends, friendLine };`)(...Object.values(deps));
	return { ...module, ...els };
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

test("an offline friend: a dimmed dot, Offline and an outline Challenge", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "Bob", online: false });
	assert.equal(row.querySelector(".dot").className, "dot off");
	assert.equal(row.querySelector(".spec").text(), "Offline");
	assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Challenge", "btn btnLine"]]);
});

test("a friend game that can be watched adds Watch before Challenge", () => {
	const { friendLine } = loadRows();
	const row = friendLine({ username: "Bob", online: true, watch_game_id: "g 1" });
	assert.deepEqual(buttons(row).map((b) => [b.innerText, b.className]), [["Watch", "btn btnLine"], ["Challenge", "btn btnCream"]]);
	globalThis.window = { location: { href: "" } };
	buttons(row)[0].click();
	assert.equal(window.location.href, "/watch/g%201");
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
	assert.equal(rows.friendList.children.length, 2);
	const texts = rows.friendList.querySelectorAll("button").map((b) => b.innerText);
	assert.deepEqual(texts, ["Watch", "Challenge", "Challenge"]);
	assert.ok(!/confirmRemove|handleRemoveFriend/.test(source));
});
