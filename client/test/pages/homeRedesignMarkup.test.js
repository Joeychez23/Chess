// HOME'S MARKUP AFTER THE REDESIGN: THE BOX ORDER (= THE PHONE ORDER), THE BOX NUMBERS, THE IDS THE SCRIPTS LOOK UP, PLAY A FRIEND'S "MORE SETTINGS"
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const template = require("lodash/template");
const { siteBar, siteMenuFoot } = require("../../src/js/pages/utils/siteBar.js");
const SRC = path.join(__dirname, "../../src/js/pages/home");
// THE PAGE AS WEBPACK BUILDS IT (THE SITE BAR IS GENERATED: siteBar.js)
const html = template(fs.readFileSync(path.join(SRC, "home.html"), "utf8"))({ process, siteBar, siteMenuFoot, signedIn: true, current: "home" });

// A SMALL TREE FROM THE PAGE'S OWN WELL-FORMED MARKUP: COMMENTS, <style> & <head> DROPPED, VOID TAGS CLOSE THEMSELVES
const VOID = new Set(["meta", "link", "input", "br", "img", "hr", "rect", "path", "circle"]);
function parse(source) {
	let text = source;
	let previous;
	do { // UNTIL NO COMMENT IS LEFT: ONE PASS CAN JOIN THE ENDS OF TWO INTO A NEW <!-- (CodeQL js/incomplete-multi-character-sanitization)
		previous = text;
		text = text.replace(/<!--[\s\S]*?-->/g, "");
	} while (text !== previous);
	text = text.replace(/<head>[\s\S]*?<\/head>/, "");
	const root = { tag: "#root", attrs: {}, children: [], parent: null, text: "" };
	let node = root;
	let last = 0;
	for (const match of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g)) {
		const [whole, close, tag, rest] = match;
		node.text += text.slice(last, match.index);
		last = match.index + whole.length;
		const name = tag.toLowerCase();
		if (close) {
			while (node !== root && node.tag !== name) { node = node.parent; }
			if (node !== root) { node = node.parent; }
			continue;
		}
		const attrs = {};
		for (const [, key, , value] of rest.matchAll(/([\w:-]+)(="([^"]*)")?/g)) { attrs[key] = value ?? ""; }
		const el = { tag: name, attrs, children: [], parent: node, text: "" };
		node.children.push(el);
		if (!VOID.has(name) && !rest.trim().endsWith("/")) { node = el; }
	}
	return root;
}
const all = (node, out = []) => { for (const c of node.children) { out.push(c); all(c, out); } return out; };
const textOf = (el) => el.text + el.children.map(textOf).join("");
const classes = (el) => (el.attrs.class || "").split(/\s+/);
const tree = parse(html);
const els = all(tree);
const byId = (id) => els.filter((el) => el.attrs.id === id);
const one = (id) => { const found = byId(id); assert.equal(found.length, 1, id); return found[0]; };
const inside = (el, ancestor) => { for (let p = el.parent; p; p = p.parent) { if (p === ancestor) { return true; } } return false; };
const main = els.find((el) => el.tag === "main");

const BOXES = { games: null, invites: "No. 06", soloBox: "No. 01", onlineBox: "No. 02", friendBox: "No. 03", finished: "No. 05", friends: "No. 07", puzzlesBox: "No. 08" };

test("the hero picture is gone", () => {
	assert.equal(byId("heroBoard").length, 0);
	assert.ok(!els.some((el) => classes(el).includes("heroImage")));
});

test("the boxes come in the phone order: open games and invites, the ways to play, recent games, then friends and puzzles", () => {
	const order = els.filter((el) => classes(el).includes("box")).map((el) => el.attrs.id);
	assert.deepEqual(order, Object.keys(BOXES));
});

test("each box carries its number", () => {
	for (const [id, number] of Object.entries(BOXES).filter(([, number]) => number)) { // OPEN GAMES' HEAD HOLDS A LIVE COUNT INSTEAD
		const spec = all(one(id)).find((el) => el.tag === "span" && classes(el).includes("spec") && el.parent && classes(el.parent).includes("boxHead"));
		assert.equal(textOf(spec).trim(), number, id);
	}
});

test("the grid holds the rail's top, the main column and the rail's bottom, in that order", () => {
	const grid = els.find((el) => classes(el).includes("homeGrid"));
	assert.ok(grid && inside(grid, main));
	assert.deepEqual(grid.children.map((el) => classes(el)[0]), ["homeRailTop", "homeMain", "homeRailBottom"]);
	const [top, middle, bottom] = grid.children;
	for (const id of ["games", "invites"]) { assert.ok(inside(one(id), top), id); }
	for (const id of ["soloBox", "onlineBox", "friendBox", "finished"]) { assert.ok(inside(one(id), middle), id); }
	for (const id of ["friends", "puzzlesBox"]) { assert.ok(inside(one(id), bottom), id); }
	const playRow = els.find((el) => el.tag === "section" && classes(el).includes("playRow"));
	for (const id of ["soloBox", "onlineBox", "friendBox"]) { assert.ok(inside(one(id), playRow), id); }
});

test("the head holds the welcome and the facts, with no picture", () => {
	const head = els.find((el) => el.tag === "div" && classes(el).includes("homeHead"));
	assert.ok(!els.some((el) => el.tag === "header" && inside(el, main)), "the site bar is the only header");
	assert.ok(head && inside(head, main));
	const facts = all(head).find((el) => classes(el).includes("homeFacts"));
	assert.ok(inside(one("welcome"), head));
	for (const id of ["playerRating", "signedInAs"]) { assert.ok(inside(one(id), facts), id); }
	assert.ok(!all(head).some((el) => el.tag === "img" || el.tag === "figure"));
});

test("every id the Home scripts look up is on the page exactly once", () => {
	const files = ["index.js", "invites.js", "friends.js", "online.js", "notifyPrompt.js"];
	const ids = new Set(files.flatMap((file) => [...fs.readFileSync(path.join(SRC, file), "utf8").matchAll(/getElementById\("([^"]+)"\)/g)].map((m) => m[1])));
	ids.delete("heroBoard"); // THE HERO PICTURE GOES; index.js STOPS LOOKING IT UP
	assert.ok(ids.size > 30);
	for (const id of ids) { assert.equal(byId(id).length, 1, id); }
	const pageIds = els.map((el) => el.attrs.id).filter(Boolean);
	assert.deepEqual(pageIds.filter((id, i) => pageIds.indexOf(id) !== i), [], "no id twice");
});

test("Play the AI puts its board beside its settings, the board hidden until there is a game", () => {
	const body = all(one("soloBox")).find((el) => classes(el).includes("aiBody"));
	assert.deepEqual(body.children.map((el) => el.tag + "." + classes(el)[0]), ["figure.boardPicture", "div.aiSettings"]);
	const [figure, settings] = body.children;
	assert.ok("hidden" in figure.attrs);
	assert.ok(figure.children.some((el) => el.tag === "canvas") && figure.children.some((el) => el.tag === "figcaption"));
	for (const id of ["aiLevel", "aiColor", "aiFen", "optNewSolo"]) { assert.ok(inside(one(id), settings), id); }
	assert.ok(all(settings).some((el) => classes(el).includes("continueGame")));
});

test("Play online's five clocks keep their data-time in order, inside the clock grid, with the search after it", () => {
	const grid = all(one("onlineBox")).find((el) => classes(el).includes("clockGrid"));
	const buttons = els.filter((el) => classes(el).includes("onlineTime"));
	assert.deepEqual(buttons.map((el) => el.attrs["data-time"]), ["60+0", "180+2", "300+0", "600+0", "900+10"]);
	for (const button of buttons) { assert.equal(button.parent, grid); }
	assert.deepEqual(buttons.map((el) => el.text.trim() + "|" + textOf(el.children[0])), ["1+0|Bullet", "3+2|Blitz", "5+0|Blitz", "10+0|Rapid", "15+10|Rapid"]);
	const kids = one("onlineBox").children;
	assert.ok(kids.indexOf(one("onlineSearching")) > kids.indexOf(grid));
	assert.match(textOf(one("onlineBox")), /Paired with a player near your rating\./);
});

test("Play a friend keeps username, color and clock in view and the rest under a closed More settings", () => {
	const form = one("muliplayerForm");
	assert.ok(["friendForm", "field"].every((c) => classes(form).includes(c)));
	const details = all(form).filter((el) => el.tag === "details");
	assert.equal(details.length, 1);
	assert.ok(classes(details[0]).includes("moreSettings"));
	assert.ok(!("open" in details[0].attrs));
	assert.equal(textOf(details[0].children.find((el) => el.tag === "summary")).trim(), "More settings");
	for (const id of ["friendTakebacks", "friendSpectators", "friendDays", "friendFen"]) { assert.ok(inside(one(id), details[0]), id); }
	for (const id of ["enterMultiEmail", "playerResults", "playerSearchNote", "friendColor", "friendTime", "multiNote"]) {
		assert.ok(inside(one(id), form) && !inside(one(id), details[0]), id);
	}
	const actions = all(form).find((el) => classes(el).includes("friendActions"));
	// ROW 1 IS USERNAME, COLOR & CLOCK; THE PLAYERS FOUND & THEIR NOTE SPAN THE ROW UNDER IT
	const order = form.children.map((el) => el.attrs.id).filter((id) => ["enterMultiEmail", "friendColor", "friendTime", "playerResults", "playerSearchNote"].includes(id));
	assert.deepEqual(order, ["enterMultiEmail", "friendColor", "friendTime", "playerResults", "playerSearchNote"]);
	for (const id of ["enterMultiSubmit", "createChallenge"]) { assert.ok(inside(one(id), actions), id); }
	assert.match(textOf(one("friendBox")), /Search for their username, or make a challenge link to send them\. Once they accept, each move shows up on both boards\./);
});

test("Recent games ends with a hidden foot: the count and All recent games", () => {
	const foot = one("recentFoot");
	assert.ok(classes(foot).includes("boxFoot") && "hidden" in foot.attrs && inside(foot, one("finished")));
	const kids = one("finished").children;
	assert.ok(kids.indexOf(foot) > kids.indexOf(one("finishedList")));
	assert.equal(one("recentCount").tag, "span");
	const toggle = one("recentToggle");
	assert.ok(toggle.tag === "button" && toggle.attrs.type === "button" && classes(toggle).includes("btnLine"));
	assert.equal(textOf(toggle).trim(), "All recent games");
});

test("Open games' head holds a hidden live count instead of a number", () => {
	const count = one("gamesCount");
	assert.ok(inside(count, one("games")) && classes(count.parent).includes("boxHead"));
	assert.ok(classes(count).includes("spec") && classes(count).includes("gamesCount"));
	assert.ok("hidden" in count.attrs);
	assert.equal(textOf(count).trim(), "");
});

test("the headings read Open games and Recent games", () => {
	const heading = (id) => textOf(all(one(id)).find((el) => el.tag === "h2")).trim();
	assert.equal(heading("games"), "Open games");
	assert.equal(heading("finished"), "Recent games");
});

test("friends are a rail list, requests stay invite lists", () => {
	assert.ok(classes(one("friendList")).includes("railList"));
	for (const id of ["friendRequests", "sentRequests"]) { assert.ok(classes(one(id)).includes("inviteList"), id); }
});

test("Puzzles has its drawn mark, its line, and a stacked form: Difficulty and Length side by side, Theme, Start gauntlet, Unlimited", () => {
	const box = one("puzzlesBox");
	const svg = all(box).find((el) => el.tag === "svg");
	assert.ok(classes(svg).includes("puzzleMark") && svg.attrs["aria-hidden"] === "true" && inside(svg, all(box).find((el) => classes(el).includes("puzzleIntro"))));
	assert.match(textOf(box), /Run a gauntlet and keep the card, or play on with no record\./);
	assert.doesNotMatch(textOf(box), /rating|rated/i);
	for (const id of ["puzzlesRating", "playerPuzzleRating"]) { assert.equal(byId(id).length, 0, id); }
	const form = one("puzzleStart");
	assert.ok(form.tag === "form" && ["field", "fieldStack", "boxBottom"].every((c) => classes(form).includes(c)));
	const pair = all(form).find((el) => classes(el).includes("puzzlePair"));
	for (const id of ["puzzleRange", "puzzleLength"]) { assert.ok(inside(one(id), pair) && one(id).tag === "select", id); }
	const theme = one("puzzleTheme");
	assert.ok(inside(theme, form) && !inside(theme, pair));
	const label = (id) => one(id).attrs["aria-label"];
	assert.deepEqual(["puzzleRange", "puzzleLength", "puzzleTheme"].map(label), ["Difficulty", "Length", "Theme"]);
	assert.deepEqual(all(form).filter((el) => classes(el).includes("puzzlePickName")).map((el) => textOf(el).trim()), ["Difficulty", "Length", "Theme"]);
	const options = theme.children.filter((el) => el.tag === "option");
	assert.equal(options.length, 1);
	assert.ok(options[0].attrs.value === "" && textOf(options[0]).trim() === "Any theme");
	const start = all(form).find((el) => el.tag === "button");
	assert.ok(start.attrs.type === "submit" && textOf(start).trim() === "Start gauntlet");
	const unlimited = one("puzzleUnlimited");
	assert.ok(unlimited.tag === "a" && inside(unlimited, form) && classes(unlimited).includes("btnLine") && textOf(unlimited).trim() === "Unlimited");
	assert.ok(unlimited.attrs.href.startsWith("/puzzles?mode=unlimited"));
	const order = all(form).map((el) => el.attrs.id).filter((id) => ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"].includes(id));
	assert.deepEqual(order, ["puzzleRange", "puzzleLength", "puzzleTheme", "puzzleUnlimited"]);
	assert.ok(all(form).indexOf(start) < all(form).indexOf(unlimited));
	assert.ok(inside(one("puzzleNote"), box));
});

test("every status note is still a role=status", () => {
	for (const id of ["soloNote", "onlineNote", "playerSearchNote", "multiNote", "inviteNote", "friendNote", "puzzleNote"]) { assert.equal(one(id).attrs.role, "status", id); }
});
