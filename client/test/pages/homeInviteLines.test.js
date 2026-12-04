// RECEIVED INVITES ARE LEDGER LINES (li.box.ln[data-line=invite]); THE SENT INVITE STAYS IN ITS STATIC LINE, FILLED BY ID.
// HOME NEEDS ITS DOM AS IT LOADS, SO THE FUNCTIONS' SOURCE IS RUN ON STUB ELEMENTS (AS homeChallenge.test.js DOES)
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { makeI18n } = require("../../src/js/i18n/index.js");

const src = (file) => fs.readFileSync(path.join(__dirname, "../../src/js/pages", file), "utf8");
const body = (source, name) => new RegExp(`function ${name}\\([^)]*\\) \\{([\\s\\S]*?)\\n\\}`).exec(source)[1];
const invites = src("home/invites.js");
const { t } = makeI18n({ lang: "en", words: {} });

// A MINIMAL ELEMENT: ENOUGH FOR createElement, append, classes, attributes & listeners
function el(tag) {
	return {
		tagName: tag.toUpperCase(), children: [], attributes: {}, dataset: {}, listeners: {}, hidden: false, innerText: "", className: "", id: "",
		append(...kids) { this.children.push(...kids); },
		replaceChildren(...kids) { this.children = kids; },
		setAttribute(name, value) { this.attributes[name] = String(value); },
		addEventListener(type, fn) { this.listeners[type] = fn; },
		get classList() { return { contains: (c) => this.className.split(" ").includes(c) }; },
	};
}
const all = (node) => node.children.flatMap((kid) => [kid, ...all(kid)]);
const find = (node, cls) => all(node).filter((kid) => kid.classList.contains(cls));
const document = { createElement: el };

function drawInvites(list, { confirmAccept = null } = {}) {
	const inviteList = el("ul");
	const calls = [];
	new Function("invites", "document", "inviteList", "t", "colorText", "confirmAccept", "handleAccept", "handleDecline", body(invites, "listInvites"))(
		list, document, inviteList, t, (color) => `You play ${color}`, confirmAccept,
		(e, id) => calls.push(`accept:${id}`), (e, id) => calls.push(`decline:${id}`));
	return { inviteList, calls };
}

test("two invites draw two invite lines, each with one Accept in .lnAct and Decline in its settings", () => {
	const { inviteList, calls } = drawInvites([{ game_id: "g1", name: "Bob", player_color: "black" }, { game_id: "g2", name: "Ann", player_color: "white" }]);
	assert.equal(inviteList.children.length, 2);
	inviteList.children.forEach((line, i) => {
		assert.equal(line.tagName, "LI");
		assert.ok(line.classList.contains("box") && line.classList.contains("ln"));
		assert.equal(line.dataset.line, "invite");
		assert.equal(line.dataset.gameId, ["g1", "g2"][i]);
		assert.equal(line.attributes.tabindex, "-1");
		const [act] = find(line, "lnAct");
		assert.equal(act.children.length, 1);
		assert.equal(act.children[0].innerText, "Accept");
		const [head] = find(line, "lnHead");
		const [set] = find(line, "lnSet");
		assert.equal(head.attributes["aria-expanded"], "false");
		assert.equal(head.attributes["aria-controls"], set.id);
		assert.equal(set.hidden, true);
		assert.deepEqual(set.children.map((b) => b.innerText), ["Decline"]);
		act.children[0].listeners.click({});
		set.children[0].listeners.click({});
	});
	assert.equal(find(inviteList.children[0], "lnTitle")[0].innerText, "Invite from Bob");
	assert.equal(find(inviteList.children[1], "lnMeta")[0].innerText, "You play white");
	assert.notEqual(find(inviteList.children[0], "lnSet")[0].id, find(inviteList.children[1], "lnSet")[0].id);
	assert.deepEqual(calls, ["accept:g1", "decline:g1", "accept:g2", "decline:g2"]);
});

test("a name holding <b> shows as text, never as markup", () => {
	const { inviteList } = drawInvites([{ game_id: "g1", name: "<b>Bob</b>", player_color: "black" }]);
	assert.equal(find(inviteList.children[0], "lnTitle")[0].innerText, "Invite from <b>Bob</b>");
	assert.ok(all(inviteList).every((node) => node.tagName != "B"));
	assert.doesNotMatch(body(invites, "listInvites"), /innerHTML/);
});

test("Accept still warns after a redraw while its forfeit is pending", () => {
	const { inviteList } = drawInvites([{ game_id: "g1", name: "Bob" }], { confirmAccept: "g1" });
	assert.equal(find(inviteList.children[0], "lnAct")[0].children[0].innerText, "Forfeit & accept");
});

test("no invites leaves #inviteList empty", () => {
	const { inviteList } = drawInvites([]);
	assert.equal(inviteList.children.length, 0);
	assert.equal(inviteList.hidden, true);
});

test("the sent invite fills its static line by id, Cancel keeps #cancelInvite, and the empty note is gone", () => {
	const ids = { sentInviteText: el("span"), challengeLinkField: el("div"), challengeLinkInput: el("input"), cancelInviteBtn: el("button"), sentInvite: Object.assign(el("div"), { hidden: true }) };
	const run = new Function("gameData", "listInvites", "t", "colorText", "window", "sentInviteText", "challengeLinkField", "challengeLinkInput", "cancelInviteBtn", "sentInvite",
		`let SENT_INVITE_ID;${body(invites, "loadInvites")}`);
	run({ sent_invite: { game_id: "s1", open_seat: true, player_color: "white" } }, () => {}, t, (color) => `You play ${color}`, { location: { origin: "https://x" } }, ...Object.values(ids));
	assert.equal(ids.sentInvite.hidden, false);
	assert.match(ids.sentInviteText.innerText, /^Challenge link/);
	assert.equal(ids.challengeLinkInput.value, "https://x/play/s1");
	assert.equal(ids.cancelInviteBtn.innerText, "Cancel");
	assert.match(src("home/index.js"), /cancelInviteBtn = document\.getElementById\("cancelInvite"\)/);
	assert.doesNotMatch(invites, /noInvites/);
});
