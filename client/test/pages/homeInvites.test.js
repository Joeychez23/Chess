// HOME'S INVITES BOX: EACH INVITE TO THE PLAYER IS A ROW WITH ACCEPT & DECLINE, THE SENT INVITE OR CHALLENGE LINK FILLS ITS STATIC ROW BY ID,
// "No invites" ONLY WHEN THERE ARE NEITHER. HOME NEEDS ITS DOM AS IT LOADS, SO THE FUNCTIONS' SOURCE IS RUN ON STUB ELEMENTS (AS homeChallenge.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const invites = src("home/invites.js");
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
	const ids = { sentInviteText: el("span"), challengeLinkField: el("div"), challengeLinkInput: el("input"), cancelInviteBtn: el("button"), sentInvite: Object.assign(el("div"), { hidden: true }), noInvites: el("p") };
	new Function("gameData", "listInvites", "t", "colorText", "window", ...Object.keys(ids), `let SENT_INVITE_ID;${body(invites, "loadInvites")}`)(
		gameData, () => {}, t, (color) => `You play ${color}`, { location: { origin: "https://x" } }, ...Object.values(ids));
	return ids;
}

test("a challenge link fills the sent row by id: its link, Cancel, and No invites hides", () => {
	const ids = loadInvites({ sent_invite: { game_id: "s1", open_seat: true, player_color: "white" } });
	assert.equal(ids.sentInvite.hidden, false);
	assert.match(ids.sentInviteText.innerText, /^Challenge link \/\/ You play white/);
	assert.equal(ids.challengeLinkField.hidden, false);
	assert.equal(ids.challengeLinkInput.value, "https://x/play/s1");
	assert.equal(ids.cancelInviteBtn.innerText, "Cancel");
	assert.equal(ids.noInvites.hidden, true);
	assert.match(src("home/index.js"), /cancelInviteBtn = document\.getElementById\("cancelInvite"\)/);
});

test("an invite sent to a friend names them and reads Cancel invite, with no link", () => {
	const ids = loadInvites({ sent_invite: { game_id: "s1", name: "Bob", player_color: "black" } });
	assert.match(ids.sentInviteText.innerText, /^Invite sent to Bob/);
	assert.equal(ids.challengeLinkField.hidden, true);
	assert.equal(ids.challengeLinkInput.value, "");
	assert.equal(ids.cancelInviteBtn.innerText, "Cancel invite");
});

test("with nothing sent or received the sent row hides and No invites shows", () => {
	const ids = loadInvites({});
	assert.equal(ids.sentInvite.hidden, true);
	assert.equal(ids.noInvites.hidden, false);
});
