// THE FRIENDS PAGE'S MARKUP: THE IDS friends/{index,friends,invites}.js LOOK UP, THE BOX ORDER, THE CLOCKS & THE MENU
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const template = require("lodash/template");
const { siteBar, siteMenuFoot } = require("../../src/js/pages/utils/siteBar.js");
const FRIENDS = path.join(__dirname, "../../src/js/pages/friends");
// THE PAGE AS WEBPACK BUILDS IT (THE SITE BAR IS GENERATED: siteBar.js)
const html = template(fs.readFileSync(path.join(FRIENDS, "friends.html"), "utf8"))({ process, siteBar, siteMenuFoot, signedIn: true, current: "friends" });

// A SMALL TREE FROM THE PAGE'S OWN WELL-FORMED MARKUP: COMMENTS, <style> & <head> DROPPED, VOID TAGS CLOSE THEMSELVES (AS homeMarkup.test.js)
const VOID = new Set(["meta", "link", "input", "br", "img", "hr"]);
function parse(source) {
	let text = source;
	let previous;
	do { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!--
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
const els = all(parse(html));
const byId = (id) => els.filter((el) => el.attrs.id === id);
const one = (id) => { const found = byId(id); assert.equal(found.length, 1, id); return found[0]; };
const inside = (el, ancestor) => { for (let p = el.parent; p; p = p.parent) { if (p === ancestor) { return true; } } return false; };

// THE SHARED BRIEF'S IDS (friends/index.js READS THEM); THE SCRIPTS' OWN getElementById CALLS ARE ADDED ONCE THE FILES EXIST
const BRIEF = ["menuContainer", "menuButtonList", "resultDisplay", "langBtn",
	"onlineFact", "waitingFact",
	"waiting", "waitCount", "inviteGroup", "inviteCount", "inviteList", "requestGroup", "requestCount", "friendRequests", "inviteNote",
	"roster", "friendCount", "noFriends", "onlineGroup", "onlineCount", "onlineList", "offlineGroup", "offlineCount", "offlineList",
	"sentGroup", "sentCount", "sentRequests", "addFriendForm", "addFriendName", "addFriendBtn", "friendNote",
	"challenge", "muliplayerForm", "enterMultiEmail", "friendColor", "friendTime", "playerResults", "playerSearchNote",
	"friendTakebacks", "friendSpectators", "friendDays", "friendFen", "enterMultiSubmit", "createChallenge", "multiNote",
	"sentInvite", "sentInviteText", "challengeLinkField", "challengeLink", "copyChallenge", "cancelInvite"];

function scriptIds() {
	const ids = [];
	for (const name of ["index.js", "friends.js", "invites.js"]) {
		const file = path.join(FRIENDS, name);
		if (!fs.existsSync(file)) { continue; } // TASK B WRITES index.js: UNTIL THE JOIN THE BRIEF'S LIST STANDS IN
		for (const [, id] of fs.readFileSync(file, "utf8").matchAll(/getElementById\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) { ids.push(id); }
	}
	return ids;
}

test("every id the friends scripts read is in the page", () => {
	for (const id of new Set([...BRIEF, ...scriptIds()])) { assert.equal(byId(id).length, 1, id); }
	const ids = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "no id twice");
});

test("the boxes come waiting, roster, challenge", () => {
	const grid = els.filter((el) => classes(el).includes("friendsGrid"));
	assert.equal(grid.length, 1);
	const boxes = grid[0].children.map((el) => el.attrs.id);
	assert.deepEqual(boxes, ["waiting", "roster", "challenge"]);
	for (const box of grid[0].children) { assert.equal(box.tag, "section", box.attrs.id); assert.ok(classes(box).includes("box"), box.attrs.id); }
	assert.ok(classes(one("waiting")).includes("boxWalnut"));
	assert.ok(classes(one("roster")).includes("boxBaize"));
	assert.ok(classes(one("challenge")).includes("boxWalnut"));
	assert.ok(inside(one("muliplayerForm"), one("challenge")), "the Challenge form is in #challenge");
	assert.ok(inside(one("sentInvite"), one("challenge")), "the sent invite is in #challenge");
	assert.ok(inside(one("inviteNote"), one("waiting")), "inviteNote is in #waiting");
	assert.ok(inside(one("addFriendForm"), one("roster")), "Add friend is in #roster");
	assert.equal(els.filter((el) => el.tag === "h1").length, 1, "one h1");
});

test("#waiting starts hidden", () => {
	assert.equal(one("waiting").attrs.hidden, "");
	assert.equal(one("waitingFact").attrs.hidden, "");
	for (const id of ["inviteList", "friendRequests", "onlineList", "offlineList", "sentRequests", "sentInvite", "challengeLinkField", "onlineFact", "playerResults"]) {
		assert.equal(one(id).attrs.hidden, "", `${id} starts hidden`);
	}
	for (const name of ["boardPicture", "continueGame"]) { // THE OPEN FRIEND GAME'S BOARD & CONTINUE SHOW ONLY WHEN THERE IS ONE
		const el = els.find((e) => (e.attrs.class || "").split(" ").includes(name));
		assert.equal(el.attrs.hidden, "", `.${name} starts hidden`);
	}
});

test("the clock select keeps Home's options", () => {
	const options = els.filter((el) => el.tag === "option" && inside(el, one("friendTime"))).map((el) => el.attrs.value);
	assert.deepEqual(options, ["", "60+0", "180+2", "300+0", "600+0", "900+10"]);
});

test("the menu lists Waiting on you, Your friends, Challenge", () => {
	const group = els.find((el) => el.tag === "ul" && el.attrs["aria-label"] === "On this page");
	assert.ok(group, "an On this page group");
	const links = all(group).filter((el) => el.tag === "a").map((el) => el.attrs.href);
	assert.deepEqual(links, ["#waiting", "#roster", "#challenge"]);
	assert.match(html, /<a class="menuButton" href="#waiting">Waiting on you<\/a>/);
	assert.match(html, /<a class="menuButton" href="#roster">Your friends<\/a>/);
	assert.match(html, /<a class="menuButton" href="#challenge">Challenge<\/a>/);
	assert.match(html, /<div id="resultDisplay">Friends<\/div>/);
});
