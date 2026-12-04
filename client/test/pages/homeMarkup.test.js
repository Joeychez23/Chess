// HOME'S MARKUP: THE IDS OTHER CODE LOOKS UP, THE LINE SHAPE (ONE HEAD, ONE MAIN ACTION), aria-controls TARGETS, THE SECTIONS THE NAV LINKS TO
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
	const text = source.replace(/<!--[\s\S]*?-->/g, "").replace(/<head>[\s\S]*?<\/head>/, "");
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
	"muliplayerForm", "enterMultiEmail", "playerResults", "playerSearchNote", "friendColor", "friendTakebacks", "friendSpectators", "friendTime", "friendDays", "friendFen", "enterMultiSubmit", "createChallenge", "multiNote",
	"cardsLevel", "cardsColor", "optNewCards", "cardsNote",
	"inviteList", "sentInvite", "sentInviteText", "challengeLinkField", "challengeLink", "copyChallenge", "cancelInvite", "inviteNote",
	"gameList", "finishedList", "friendRequests", "sentRequests", "friendList", "addFriendForm", "addFriendName", "addFriendBtn", "friendNote", "notifyPrompt"];

test("every id other code looks up is on the page exactly once", () => {
	for (const id of KEEP) { assert.equal(byId(id).length, 1, id); }
	const ids = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [], "no id twice");
});

test("the five online clock buttons keep their data-time", () => {
	const times = els.filter((el) => classes(el).includes("onlineTime")).map((el) => el.attrs["data-time"]);
	assert.deepEqual(times, ["60+0", "180+2", "300+0", "600+0", "900+10"]);
});

test("the menu list ships empty, for renderSiteNav to fill", () => {
	assert.equal(byId("menuButtonList")[0].children.length, 0);
});

test("each line has one head and one main-action slot, and a line with settings names them", () => {
	const lines = els.filter((el) => classes(el).includes("ln"));
	assert.ok(lines.length >= 8, "solo, online, friend, puzzles, analysis, review, cards & the sent invite");
	for (const line of lines) {
		const own = (cls) => line.children.filter((c) => classes(c).includes(cls));
		assert.equal(own("lnHead").length, 1, `${line.attrs.id} head`);
		assert.equal(own("lnAct").length, 1, `${line.attrs.id} action`);
		assert.ok(line.attrs["data-line"], `${line.attrs.id} data-line`);
		assert.equal(line.attrs.tabindex, "-1", `${line.attrs.id} tabindex`);
		const head = own("lnHead")[0];
		const set = own("lnSet");
		if (set.length) {
			assert.equal(head.attrs["aria-controls"], set[0].attrs.id, `${line.attrs.id} head controls its settings`);
			assert.equal(head.attrs["aria-expanded"], "false");
			assert.ok("hidden" in set[0].attrs, `${line.attrs.id} settings start closed`);
		} else {
			assert.ok(!("aria-expanded" in head.attrs) && !("aria-controls" in head.attrs), `${line.attrs.id} has no settings to expand`);
		}
		const main = own("lnAct")[0].children;
		assert.equal(main.length, line.attrs.id === "sentInvite" ? 0 : 1, `${line.attrs.id} one main button (the sent invite has none)`);
	}
});

test("every aria-controls names an id on the page", () => {
	for (const el of els.filter((e) => e.attrs["aria-controls"])) { assert.equal(byId(el.attrs["aria-controls"]).length, 1, el.attrs["aria-controls"]); }
});

test("the lines sit where the ledger expects them", () => {
	const line = (id, kind, section) => {
		const [el] = byId(id);
		assert.equal(el.attrs["data-line"], kind, id);
		assert.ok(inside(el, byId(section)[0]), `${id} in #${section}`);
		return el;
	};
	line("soloBox", "ai", "newGame"); line("onlineBox", "online", "newGame"); line("friendBox", "friend", "newGame");
	line("puzzlesBox", "puzzles", "study"); line("analysisBox", "analysis", "study");
	assert.ok("hidden" in line("reviewBox", "review", "study").attrs, "review waits for a finished game");
	assert.ok("data-exp" in line("cardsBox", "cards", "experimental").attrs);
	assert.ok("hidden" in line("sentInvite", "sent", "games").attrs);
	const solo = byId("soloSet")[0];
	for (const id of ["aiLevel", "aiColor", "aiFen"]) { assert.ok(inside(byId(id)[0], solo), id); }
	assert.ok(inside(byId("optNewSolo")[0], byId("soloBox")[0]) && classes(byId("optNewSolo")[0].parent).includes("lnAct"));
	assert.ok(classes(byId("optNewCards")[0].parent).includes("lnAct"));
	assert.ok(classes(byId("reviewLast")[0].parent).includes("lnAct"));
	for (const id of ["muliplayerForm", "friendPicks"]) { assert.ok(inside(byId(id)[0], byId("friendSet")[0]), id); }
	for (const id of ["challengeLinkField", "challengeLink", "copyChallenge", "cancelInvite"]) { assert.ok(inside(byId(id)[0], byId("sentSet")[0]), id); }
	assert.ok(inside(byId("sentInviteText")[0], byId("sentInvite")[0].children.find((c) => classes(c).includes("lnHead"))));
	for (const id of ["onlineBox", "friendBox"]) {
		const act = byId(id)[0].children.find((c) => classes(c).includes("lnAct"));
		assert.ok("data-open" in act.children[0].attrs, `${id} main button opens its line`);
	}
});

test("the page is a bar page with the ledger's sections, figures and panels", () => {
	assert.ok(classes(byId("body")[0]).includes("barPage"));
	assert.doesNotMatch(html, /class="hero"/);
	for (const id of ["games", "newGame", "study", "experimental", "ledger", "preview", "pvTitle", "pvCaption", "pvCanvas", "pvOpening", "pvAction",
		"figTurn", "figInvites", "figRating", "figPuzzles", "figFriends",
		"puzzlePanel", "pzRating", "pzAttempts", "friends", "friendLists", "friendsAll", "results", "resultsList", "resultsAll", "topThree", "topThreeList"]) {
		assert.equal(byId(id).length, 1, id);
	}
	assert.ok("data-hide-empty" in byId("games")[0].attrs && "data-hide-empty" in byId("results")[0].attrs && "data-hide-empty" in byId("friendLists")[0].attrs);
	assert.ok(!inside(byId("addFriendForm")[0], byId("friendLists")[0]) && inside(byId("addFriendForm")[0], byId("friends")[0]), "Add a friend always shows");
	assert.ok("hidden" in byId("topThree")[0].attrs && "hidden" in byId("pzAttempts")[0].attrs && "hidden" in byId("finishedList")[0].attrs);
	for (const gone of ["heroBoard", "loadingDiv", "noInvites", "noFinished", "noFriends", "signedInAs", "welcome", "playerRating", "playerPuzzleRating", "invites"]) {
		assert.equal(byId(gone).length, 0, gone);
	}
	assert.doesNotMatch(html, /No\. 0\d|boardPicture|continueGame|boxText/);
});

// WRITTEN WHILE THE LINE MAY BE CLOSED (A FORFEIT WARNING, NO WEBGL, A SEARCH THE SERVER ENDS, AN INVITE REPLY), SO NEVER INSIDE THE HIDDEN SETTINGS
test("notes and the running search sit on the line itself, after its settings", () => {
	for (const [line, set, id] of [["soloBox", "soloSet", "soloNote"], ["cardsBox", "cardsSet", "cardsNote"], ["onlineBox", "onlineSet", "onlineNote"],
		["friendBox", "friendSet", "multiNote"], ["onlineBox", "onlineSet", "onlineSearching"]]) {
		const [el] = byId(id);
		const kids = byId(line)[0].children;
		assert.equal(el.parent, byId(line)[0], `${id} is a child of #${line}`);
		assert.ok(kids.indexOf(el) > kids.indexOf(byId(set)[0]), `${id} comes after #${set}`);
		if (id === "onlineSearching") { continue; }
		assert.equal(el.tag, "p", id);
		assert.ok(classes(el).includes("spec") && classes(el).includes("note") && el.attrs.role === "status", `${id} is p.spec.note[role=status]`);
	}
	const searching = byId("onlineSearching")[0];
	assert.ok("hidden" in searching.attrs, "the search starts hidden");
	for (const id of ["onlineStatus", "onlineCancel"]) { assert.equal(byId(id)[0].parent, searching, id); }
});

test("the preview is not a live region, and the page has one heading for screen readers on top", () => {
	assert.ok(!("aria-live" in byId("preview")[0].attrs), "the preview changes on every hover and focus");
	const main = els.find((el) => el.tag === "main");
	const first = main.children[0];
	assert.equal(first.tag, "h1");
	assert.ok(classes(first).includes("srOnly"));
	assert.equal(els.filter((el) => el.tag === "h1").length, 1);
	assert.match(html, /<h1 class="srOnly">Home<\/h1>/);
});

test("every field has a name a screen reader can read", () => {
	for (const el of els.filter((e) => ["input", "select", "textarea"].includes(e.tag))) {
		assert.ok(el.attrs["aria-label"] || els.some((l) => l.tag === "label" && l.attrs.for === el.attrs.id), `${el.attrs.id} has an aria-label or a label`);
	}
});

test("button text: the invite form sends, the friends toggle names itself", () => {
	const text = (id) => html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))[1];
	assert.equal(text("enterMultiSubmit"), "Send invite");
	assert.equal(byId("friendBox")[0].children.find((c) => classes(c).includes("lnAct")).children[0].attrs["data-open"], "");
	assert.match(html, /data-open>Invite<\/button>/);
	assert.ok(!("aria-label" in byId("friendsAll")[0].attrs), "its visible All N / Fewer names it");
});

test("the Chess Cards detail is no longer than the other lines' details", () => {
	const metas = [...html.matchAll(/<span class="lnMeta spec"[^>]*>([^<]+)<\/span>/g)].map((m) => m[1]);
	const cards = html.match(/id="cardsBox"[\s\S]*?<span class="lnMeta spec">([^<]+)</)[1];
	const longest = Math.max(...metas.filter((m) => m !== cards).map((m) => m.length));
	assert.ok(cards.length <= longest, `"${cards}" (${cards.length}) fits like the others (${longest})`);
});
