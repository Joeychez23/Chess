// HOME'S MARKUP: THE IDS OTHER CODE LOOKS UP, THE ONLINE CLOCKS' data-time, aria-controls TARGETS, FIELD NAMES & ONE h1. THE LAYOUT IS IN homeRedesignMarkup.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const template = require("lodash/template");
const { siteBar, siteMenuFoot } = require("../../src/js/pages/utils/siteBar.js");
// THE PAGE AS WEBPACK BUILDS IT (THE SITE BAR IS GENERATED: siteBar.js)
const html = template(fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/home.html"), "utf8"))({ process, siteBar, siteMenuFoot, signedIn: true, current: "home" });

// A SMALL TREE FROM THE PAGE'S OWN WELL-FORMED MARKUP: COMMENTS, <style> & <head> DROPPED, VOID TAGS CLOSE THEMSELVES
const VOID = new Set(["meta", "link", "input", "br", "img", "hr"]);
function parse(source) {
	let text = source;
	let previous;
	do { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!-- (CodeQL js/incomplete-multi-character-sanitization)
		previous = text;
		text = text.replace(/<!--[\s\S]*?-->/g, "");
	} while (text !== previous);
	text = text.replace(/<head>[\s\S]*?<\/head>/, "");
	const root = { tag: "#root", attrs: {}, children: [], parent: null };
	let node = root;
	for (const [, close, tag, rest] of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const name = tag.toLowerCase();
		if (close) {
			while (node !== root && node.tag !== name) { node = node.parent; }
			if (node !== root) { node = node.parent; }
			continue;
		}
		const attrs = {};
		for (const [, key, , value] of rest.matchAll(/([\w:-]+)(="([^"]*)")?/g)) { attrs[key] = value ?? ""; }
		const el = { tag: name, attrs, children: [], parent: node };
		node.children.push(el);
		if (!VOID.has(name) && !rest.trim().endsWith("/")) { node = el; }
	}
	return root;
}
const all = (node, out = []) => { for (const c of node.children) { out.push(c); all(c, out); } return out; };
const classes = (el) => (el.attrs.class || "").split(/\s+/);
const tree = parse(html);
const els = all(tree);
const byId = (id) => els.filter((el) => el.attrs.id === id);
const inside = (el, ancestor) => { for (let p = el.parent; p; p = p.parent) { if (p === ancestor) { return true; } } return false; };

const KEEP = ["optBtn", "menuContainer", "menuButtonList", "resultDisplay",
	"aiLevel", "aiColor", "aiFen", "optNewSolo", "soloNote",
	"onlineSearching", "onlineStatus", "onlineCancel", "onlineNote",
	"waitingLink", "waitingTitle", "waitingDetail",
	"gameList", "finishedList", "notifyPrompt"];
// THE FRIEND BOXES MOVED TO /friends (friends.html)
const GONE = ["invites", "friendBox", "friends", "muliplayerForm", "enterMultiEmail", "playerResults", "playerSearchNote", "friendColor", "friendTime", "multiNote",
	"noInvites", "inviteList", "sentInvite", "challengeLink", "inviteNote", "friendRequests", "sentRequests", "friendList", "addFriendForm", "friendNote"];

test("every id other code looks up is on the page exactly once", () => {
	for (const id of KEEP) { assert.equal(byId(id).length, 1, id); }
	for (const id of GONE) { assert.equal(byId(id).length, 0, id); }
	const ids = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "no id twice");
});

test("the five online clock buttons keep their data-time", () => {
	const times = els.filter((el) => classes(el).includes("onlineTime")).map((el) => el.attrs["data-time"]);
	assert.deepEqual(times, ["60+0", "180+2", "300+0", "600+0", "900+10"]);
});

test("every aria-controls names an id on the page", () => {
	for (const el of els.filter((e) => e.attrs["aria-controls"])) { assert.equal(byId(el.attrs["aria-controls"]).length, 1, el.attrs["aria-controls"]); }
});

test("every field has a name a screen reader can read", () => {
	for (const el of els.filter((e) => ["input", "select", "textarea"].includes(e.tag))) {
		assert.ok(el.attrs["aria-label"] || els.some((l) => l.tag === "label" && l.attrs.for === el.attrs.id), `${el.attrs.id} has an aria-label or a label`);
	}
});

test("the page has one h1, the welcome", () => {
	assert.equal(els.filter((el) => el.tag === "h1").length, 1);
	assert.equal(byId("welcome")[0].tag, "h1");
});

test("an old challenge link goes to /friends", () => {
	const source = fs.readFileSync(path.join(__dirname, "../../src/js/pages/home/index.js"), "utf8");
	const redirect = /^if \(new URLSearchParams\(location\.search\)\.has\("challenge"\)\).*$/m.exec(source);
	assert.ok(redirect, "index.js has the redirect");
	assert.ok(redirect.index < source.indexOf("startLanguage();"), "before anything draws");
	const run = (search) => { const location = { search, replaced: null, replace(url) { this.replaced = url; } }; new Function("location", redirect[0])(location); return location.replaced; };
	assert.equal(run("?challenge=bob"), "/friends?challenge=bob");
	assert.equal(run("?online=180%2B2"), null); // PLAY ONLINE'S CLOCK STAYS ON HOME
	assert.equal(run(""), null);
});
